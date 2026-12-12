"""
End-to-end checks for accounts, sign-in and per-user data isolation.

Runs fully offline: an in-memory MongoDB (mongomock-motor) and a temporary
embedded Qdrant. Needs the test-only packages:

    pip install mongomock-motor pytest
    pytest tests/test_multiuser.py        # or: python tests/test_multiuser.py
"""
import os
import random
import shutil
import sys
import tempfile
import time
import uuid

_QDRANT_DIR = tempfile.mkdtemp(prefix="masthishq-test-qdrant-")
os.environ.update({
    "QDRANT_MODE": "local",
    "QDRANT_PATH": _QDRANT_DIR,
    "MONGO_URI": "",
    "SECRET_KEY": "test-secret-key-not-for-production",
    "GOOGLE_CLIENT_ID": "test-client.apps.googleusercontent.com",
    "DEMO_ACCOUNTS": "false",
})
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.db.mongodb as mongodb
from app.routers import api_router
from app.routers import auth as auth_router
from app.services import google_auth
from app.services.google_auth import GoogleIdentity
from app.services.memory_service import memory_service
from app.services.conversation_service import conversation_service

PASSWORD = "correct-horse-1"


@asynccontextmanager
async def _lifespan(app):
    from beanie import init_beanie
    from mongomock_motor import AsyncMongoMockClient
    from app.models.user import User
    from app.models.task import Task
    from app.models.memory_quiz import MemoryQuiz
    from app.models.care_circle import CareCircle
    client = AsyncMongoMockClient()
    await init_beanie(database=client["masthishq_test"], document_models=[User, Task, MemoryQuiz, CareCircle])
    mongodb._mongo_client = client
    yield
    mongodb._mongo_client = None


test_app = FastAPI(lifespan=_lifespan)
test_app.include_router(api_router, prefix="/api/v1")


def _register(c, role="patient", name=None):
    email = f"{role}-{uuid.uuid4().hex[:6]}@Example.org"
    r = c.post("/api/v1/auth/register", json={
        "email": email, "password": PASSWORD, "full_name": name or f"Test {role.title()}", "role": role,
    })
    assert r.status_code == 200, r.text
    return email


def _login(c, email, password=PASSWORD):
    return c.post("/api/v1/auth/login", data={"username": email, "password": password})


def _auth(c, email):
    r = _login(c, email)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _circle(c, headers):
    r = c.get("/api/v1/auth/circle", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_accounts_sign_in_and_isolation():
    with TestClient(test_app) as c:
        # --- registration rules
        assert c.post("/api/v1/auth/register", json={"email": "a@b.org", "password": "short", "full_name": "A", "role": "patient"}).status_code == 422
        assert c.post("/api/v1/auth/register", json={"email": "a@b.org", "password": PASSWORD, "full_name": "A", "role": "admin"}).status_code == 422

        alice = _register(c, "patient", "Alice Rao")
        bob = _register(c, "patient", "Bob Das")
        carol = _register(c, "caregiver", "Carol Iyer")
        dup = c.post("/api/v1/auth/register", json={"email": alice.upper(), "password": PASSWORD, "full_name": "X", "role": "patient"})
        assert dup.status_code == 400, "same email in another case must count as taken"

        # --- login: mixed-case email works, wrong password and unknown user are 401 (not 500)
        assert _login(c, alice.upper()).status_code == 200
        assert _login(c, alice, "wrong-password").status_code == 401
        assert _login(c, "nobody@example.org").status_code == 401
        assert c.post("/api/v1/auth/login", json={"email": alice, "password": PASSWORD}).status_code == 200
        assert c.get("/api/v1/auth/me").status_code == 401
        assert c.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-token"}).status_code == 401
        assert "password_hash" not in c.get("/api/v1/auth/me", headers=_auth(c, alice)).json()

        ha, hb, hc = _auth(c, alice), _auth(c, bob), _auth(c, carol)
        ca, cb = _circle(c, ha), _circle(c, hb)
        assert ca["care_code"] != cb["care_code"]
        assert [m["is_you"] for m in ca["members"]] == [True]

        # --- every data endpoint requires sign-in
        for method, path in [("get", "/api/v1/memory/list"), ("get", "/api/v1/quiz/stats"),
                             ("get", "/api/v1/caregiver/tasks"), ("post", "/api/v1/reminders/test")]:
            assert getattr(c, method)(path).status_code == 401, path

        # --- Qdrant data is per circle
        alice_id = c.get("/api/v1/auth/me", headers=ha).json()["id"]
        bob_id = c.get("/api/v1/auth/me", headers=hb).json()["id"]
        circle_a = _circle_id(c, ha)
        circle_b = _circle_id(c, hb)
        face = [random.random() for _ in range(512)]
        memory_service.store_face_memory(str(uuid.uuid4()), face, {"name": "Ravi", "relation": "Son"}, circle_a)
        assert memory_service.search_face(face, circle_a), "owner finds the face"
        assert not memory_service.search_face(face, circle_b), "another circle must not"
        assert any(p.get("name") == "Ravi" for p in c.get("/api/v1/memory/list", headers=ha).json().get("faces", []))
        assert not c.get("/api/v1/memory/list", headers=hb).json().get("faces")

        # --- quiz results and tasks are per circle
        assert c.post("/api/v1/quiz/submit", headers=ha, json={"question": "Who?", "expected_answer": "Ravi", "patient_response": "Ravi"}).status_code == 200
        assert c.get("/api/v1/quiz/stats", headers=ha).json()["total_quizzes"] == 1
        assert c.get("/api/v1/quiz/stats", headers=hb).json()["total_quizzes"] == 0

        # --- conversation sessions are per user
        conversation_service.update_context(alice_id, circle_a, {"name": "Ravi"})
        conversation_service.append_exchange(alice_id, circle_a, "Who is Ravi?", "Ravi is your son.")
        assert conversation_service.get_context(bob_id, circle_b) == {}
        assert conversation_service.get_circle_history(circle_b) == []
        assert len(conversation_service.get_circle_history(circle_a)) == 2

        # --- a caregiver joins Alice's circle with her care code and sees her data
        assert c.post("/api/v1/auth/circle/join", headers=hc, json={"care_code": "WRONGCODE"}).status_code == 404
        joined = c.post("/api/v1/auth/circle/join", headers=hc, json={"care_code": ca["care_code"].lower()})
        assert joined.status_code == 200, joined.text
        assert len(joined.json()["members"]) == 2 and not joined.json()["is_home_circle"]
        assert any(p.get("name") == "Ravi" for p in c.get("/api/v1/memory/list", headers=hc).json().get("faces", []))
        assert c.get("/api/v1/quiz/stats", headers=hc).json()["total_quizzes"] == 1
        # ...but cannot rotate a code they do not own
        assert c.post("/api/v1/auth/circle/rotate-code", headers=hc).status_code == 403

        # --- Alice rotates the code: the old one stops working, Carol stays in
        new_code = c.post("/api/v1/auth/circle/rotate-code", headers=ha).json()["care_code"]
        assert new_code != ca["care_code"]
        assert c.post("/api/v1/auth/circle/join", headers=hb, json={"care_code": ca["care_code"]}).status_code == 404
        assert len(_circle(c, hc)["members"]) == 2

        # --- tasks: a caregiver's task is invisible and untouchable from another circle
        task_id = _insert_task(c, circle_a)
        assert any(t["_id"] == task_id for t in c.get("/api/v1/caregiver/tasks", headers=hc).json())
        assert c.get("/api/v1/caregiver/tasks", headers=hb).json() == []
        assert c.delete(f"/api/v1/caregiver/tasks/{task_id}", headers=hb).status_code == 404
        assert c.patch(f"/api/v1/caregiver/tasks/{task_id}?status=done", headers=hc).status_code == 200

        # --- Carol leaves: back to her own empty circle
        left = c.post("/api/v1/auth/circle/leave", headers=hc)
        assert left.status_code == 200 and left.json()["is_home_circle"]
        assert not c.get("/api/v1/memory/list", headers=hc).json().get("faces")
        assert c.post("/api/v1/auth/circle/leave", headers=hc).status_code == 400


def _circle_id(c, headers):
    """The caller's current circle id, from the stored user record."""
    email = c.get("/api/v1/auth/me", headers=headers).json()["email"]
    return c.portal.call(_find_circle, email)


async def _find_circle(email):
    from app.models.user import User
    return (await User.find_one({"email": email})).circle_id


def _insert_task(c, circle_id):
    return c.portal.call(_make_task, circle_id)


async def _make_task(circle_id):
    from app.models.task import Task
    t = Task(circle_id=circle_id, patient_id=circle_id, description="Call the pharmacy",
             source_message="I ran out of pills", urgency="high", category="health", status="pending")
    await t.insert()
    return str(t.id)


def test_google_sign_in():
    with TestClient(test_app) as c:
        assert c.get("/api/v1/auth/config").json()["google_client_id"] == os.environ["GOOGLE_CLIENT_ID"]

        identities = {}
        def fake_verify(token, client_id):
            if token not in identities:
                raise google_auth.GoogleTokenError("Invalid Google sign-in token")
            return identities[token]
        original = auth_router.verify_google_id_token
        auth_router.verify_google_id_token = fake_verify
        try:
            # New Google user -> new account with its own circle, flagged as new
            identities["tok-new-" + "x" * 20] = GoogleIdentity(sub="g-1", email="gina@example.org", name="Gina Paul", given_name="Gina")
            r = c.post("/api/v1/auth/google", json={"credential": "tok-new-" + "x" * 20, "role": "caregiver"})
            assert r.status_code == 200, r.text
            assert r.json()["is_new"] and r.json()["role"] == "caregiver" and r.json()["preferred_name"] == "Gina"
            h = {"Authorization": f"Bearer {r.json()['access_token']}"}
            assert c.get("/api/v1/auth/circle", headers=h).status_code == 200
            # Same Google account again -> same user, not new; password login impossible
            r2 = c.post("/api/v1/auth/google", json={"credential": "tok-new-" + "x" * 20})
            assert r2.status_code == 200 and not r2.json()["is_new"]
            assert _login(c, "gina@example.org", "anything-at-all").status_code == 401

            # Existing password account + same verified email -> linked, both methods work
            email = _register(c, "patient", "Hari Nair").lower()
            identities["tok-link-" + "x" * 20] = GoogleIdentity(sub="g-2", email=email, name="Hari Nair", given_name="Hari")
            r3 = c.post("/api/v1/auth/google", json={"credential": "tok-link-" + "x" * 20, "role": "caregiver"})
            assert r3.status_code == 200 and not r3.json()["is_new"] and r3.json()["role"] == "patient"
            assert _login(c, email).status_code == 200

            # A different Google account cannot take over a linked email
            identities["tok-other-" + "x" * 20] = GoogleIdentity(sub="g-3", email=email, name="Imposter", given_name="I")
            assert c.post("/api/v1/auth/google", json={"credential": "tok-other-" + "x" * 20}).status_code == 409

            assert c.post("/api/v1/auth/google", json={"credential": "bogus-token-" + "x" * 20}).status_code == 401
        finally:
            auth_router.verify_google_id_token = original


def test_google_token_verification():
    """The real verifier, against a locally generated RSA key standing in for Google's."""
    from cryptography.hazmat.primitives.asymmetric import rsa
    from cryptography.hazmat.primitives import serialization
    from jose import jwt, jwk

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    public = jwk.construct(key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo), "RS256").to_dict()
    public.update({"kid": "test-kid", "use": "sig", "alg": "RS256"})
    google_auth._keys, google_auth._keys_expire_at = {"keys": [public]}, time.time() + 3600

    client_id = "test-client.apps.googleusercontent.com"
    def token(**overrides):
        claims = {"iss": "https://accounts.google.com", "aud": client_id, "sub": "123", "email": "Pat@Example.org",
                  "email_verified": True, "name": "Pat Lee", "given_name": "Pat",
                  "iat": int(time.time()), "exp": int(time.time()) + 600}
        claims.update(overrides)
        return jwt.encode(claims, pem.decode(), algorithm="RS256", headers={"kid": "test-kid"})

    ident = google_auth.verify_google_id_token(token(), client_id)
    assert ident.sub == "123" and ident.email == "pat@example.org" and ident.given_name == "Pat"

    for bad in [dict(aud="someone-else"), dict(iss="https://evil.example"), dict(email_verified=False),
                dict(exp=int(time.time()) - 10)]:
        try:
            google_auth.verify_google_id_token(token(**bad), client_id)
        except google_auth.GoogleTokenError:
            continue
        raise AssertionError(f"accepted a bad token: {bad}")

    other = rsa.generate_private_key(public_exponent=65537, key_size=2048).private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
    forged = jwt.encode({"iss": "accounts.google.com", "aud": client_id, "sub": "1", "email": "x@y.org",
                         "email_verified": True, "exp": int(time.time()) + 600}, other.decode(), algorithm="RS256",
                        headers={"kid": "test-kid"})
    original_fetch = google_auth._google_keys
    google_auth._google_keys = lambda force=False: {"keys": [public]}
    try:
        google_auth.verify_google_id_token(forged, client_id)
        raise AssertionError("accepted a token signed by another key")
    except google_auth.GoogleTokenError:
        pass
    finally:
        google_auth._google_keys = original_fetch


if __name__ == "__main__":
    try:
        for fn in (test_google_token_verification, test_accounts_sign_in_and_isolation, test_google_sign_in):
            fn()
            print(f"PASS {fn.__name__}")
    finally:
        shutil.rmtree(_QDRANT_DIR, ignore_errors=True)
