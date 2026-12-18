"""
"Try it with a sample family" (/auth/sample): a private, ready-filled circle per
visitor, rate-limited, deleted when it expires. Offline, like tests/test_reminders.py.
The sentence encoder is replaced by a constant vector so no model is loaded.

    pytest tests/test_sample_family.py
"""
import os
import sys
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(__file__))
from test_reminders import test_app  # noqa: E402  (same offline app setup)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app.services.sample_family as sample  # noqa: E402
from app.db.qdrant import circle_filter, get_qdrant_client  # noqa: E402
from app.services.reminder_service import reminder_service  # noqa: E402
from app.services.semantic_memory import semantic_memory  # noqa: E402

API = "/api/v1"


@pytest.fixture(autouse=True)
def no_text_model(monkeypatch):
    learned = []
    monkeypatch.setattr(semantic_memory, "learn_person", lambda data, circle_id: learned.append((circle_id, data["name"])))
    monkeypatch.setattr(semantic_memory, "replace_profile_facts", lambda facts, name, user_id, circle_id: None)
    monkeypatch.setattr(reminder_service, "_encode_text", lambda text: [0.1] * 384)
    sample._recent.clear()
    return learned


def _start(c, address="203.0.113.7"):
    return c.post(f"{API}/auth/sample", json={"timezone": "Asia/Kolkata"}, headers={"X-Forwarded-For": address})


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def _circle_of(c, token):
    """The care circle a signed-in account works in."""
    from app.models.user import User
    email = c.get(f"{API}/auth/me", headers=_auth(token)).json()["email"]

    async def lookup():
        return (await User.find_one({"email": email})).circle_id
    return c.portal.call(lookup)


def test_sample_family_is_private_filled_and_expires(no_text_model):
    with TestClient(test_app) as c:
        r = _start(c)
        assert r.status_code == 200, r.text
        family = r.json()
        patient, caregiver = _auth(family["patient"]["access_token"]), _auth(family["caregiver"]["access_token"])
        assert family["patient"]["role"] == "patient" and family["patient"]["onboarding_completed"]
        assert family["caregiver"]["role"] == "caregiver"
        assert family["patient"]["preferred_name"] == "Asha" and family["caregiver"]["preferred_name"] == "Priya"

        # Both accounts work in the same circle.
        circle_p = _circle_of(c, family["patient"]["access_token"])
        assert circle_p == _circle_of(c, family["caregiver"]["access_token"])
        members = c.get(f"{API}/auth/circle", headers=caregiver).json()["members"]
        assert len(members) == 2

        # Filled in: people and belongings, reminders (one due in about two minutes), tasks.
        memories = c.get(f"{API}/memory/list", headers=patient).json()
        names = {m.get("name") for col in ("faces", "objects") for m in memories[col]}
        assert {"Priya", "Arjun", "Dr. Mehta", "Lakshmi", "Reading glasses", "Photo album"} <= names
        assert {name for _, name in no_text_model} >= {"Priya", "Reading glasses"}

        reminders = c.get(f"{API}/reminders", headers=caregiver).json()["reminders"]
        assert len(reminders) == 3
        soon = [r for r in reminders if r["text"] == "Drink a glass of water"][0]
        due = datetime.fromisoformat(soon["due_at"].replace("Z", "+00:00"))
        assert timedelta(seconds=60) < due - datetime.now(due.tzinfo) <= timedelta(minutes=2, seconds=5)
        assert {r["repeat"] for r in reminders} == {"none", "daily"}

        tasks = c.get(f"{API}/caregiver/tasks", headers=caregiver).json()
        assert len(tasks) == 3

        # A second visitor gets a separate family and sees nothing of the first.
        other = _start(c, "198.51.100.2").json()
        other_circle = _circle_of(c, other["patient"]["access_token"])
        assert other_circle != circle_p
        assert len(c.get(f"{API}/reminders", headers=_auth(other["caregiver"]["access_token"])).json()["reminders"]) == 3

        # Expiry: everything of the first family goes, the second stays.
        from app.models.care_circle import CareCircle

        async def expire_first():
            circle = await CareCircle.find_one({"circle_id": circle_p})
            circle.sample_expires_at = datetime.now() - timedelta(minutes=1)
            await circle.save()
            return await sample.purge_expired_samples()

        assert c.portal.call(expire_first) == 1
        assert c.get(f"{API}/auth/me", headers=patient).status_code == 401
        assert c.get(f"{API}/auth/me", headers=caregiver).status_code == 401
        client = get_qdrant_client()
        for collection in ("faces", "objects", "reminders"):
            assert client.count(collection, count_filter=circle_filter(circle_p)).count == 0
        assert client.count("faces", count_filter=circle_filter(other_circle)).count == 4
        assert c.get(f"{API}/auth/me", headers=_auth(other["patient"]["access_token"])).status_code == 200

        # Tidy up the second family too.
        c.portal.call(sample.purge_circle, other_circle)


def test_sample_family_rate_limit():
    with TestClient(test_app) as c:
        circles = []
        for _ in range(sample.PER_ADDRESS_PER_HOUR):
            r = _start(c, "192.0.2.50")
            assert r.status_code == 200, r.text
            circles.append(_circle_of(c, r.json()["patient"]["access_token"]))
        r = _start(c, "192.0.2.50")
        assert r.status_code == 429 and "hour" in r.json()["detail"]
        assert _start(c, "192.0.2.51").status_code == 200  # a different visitor is not affected
        for circle_id in circles:
            c.portal.call(sample.purge_circle, circle_id)


def test_purge_never_deletes_real_accounts():
    """A real account that somehow works in a purged circle is moved home, not deleted."""
    with TestClient(test_app) as c:
        family = _start(c, "192.0.2.77").json()
        circle_id = _circle_of(c, family["patient"]["access_token"])

        from app.models.user import User

        async def add_real_member():
            real = User(email="real-person@example.org", full_name="Real Person", role="caregiver",
                        circle_id=circle_id, home_circle_id="real-home-circle")
            await real.insert()
            await sample.purge_circle(circle_id)
            after = await User.find_one({"email": "real-person@example.org"})
            await after.delete()
            return after.circle_id

        assert c.portal.call(add_real_member) == "real-home-circle"
