"""
Face enrolment and recognition API: no face -> a clear 400 (nothing stored),
and the three answers by similarity: "sure", "maybe", or unknown.
The face model is replaced by a fake that returns chosen embeddings, so this
runs offline without TensorFlow. Like tests/test_reminders.py.

    pytest tests/test_faces.py
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from test_reminders import test_app, _user, PNG  # noqa: E402  (same offline app setup)

import numpy as np  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.services.avatar_service import avatar_service  # noqa: E402
from app.services.face_service import EMBED_VERSION, face_service, match_band  # noqa: E402
from app.services.semantic_memory import semantic_memory  # noqa: E402

API = "/api/v1"


def _vector(similarity_to_first_axis: float) -> list:
    """A unit vector whose cosine similarity with axis 0 is exactly the given value."""
    v = np.zeros(512, np.float32)
    v[0] = similarity_to_first_axis
    v[1] = math.sqrt(max(0.0, 1 - similarity_to_first_axis ** 2))
    return v.tolist()


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    result = {"value": {"faces": 1, "embedding": _vector(1.0)}}
    monkeypatch.setattr(face_service, "analyze_photo", lambda path: result["value"])
    monkeypatch.setattr(avatar_service, "generate_avatar", lambda path: None)  # no outside calls
    monkeypatch.setattr(semantic_memory, "learn_person", lambda data, circle_id: None)
    return result


def _photo():
    return {"file": ("face.png", PNG, "image/png")}


def test_bands():
    assert match_band(settings.FACE_MATCH_SURE) == "sure"
    assert match_band(settings.FACE_MATCH_SURE - 0.01) == "maybe"
    assert match_band(settings.FACE_MATCH_MAYBE) == "maybe"
    assert match_band(settings.FACE_MATCH_MAYBE - 0.01) is None
    assert settings.FACE_MATCH_MAYBE < settings.FACE_MATCH_SURE


def test_enrol_without_a_face_is_refused_and_nothing_is_kept(fakes):
    with TestClient(test_app) as c:
        headers, _ = _user(c, "caregiver")
        enrolled = os.path.join("photo", "enrolled")
        before = sum(len(files) for _, _, files in os.walk(enrolled))

        fakes["value"] = {"faces": 0, "embedding": []}
        r = c.post(f"{API}/remember/person", headers=headers, data={"name": "Ravi", "relation": "Son"}, files=_photo())
        assert r.status_code == 400 and "couldn't find a face" in r.json()["detail"]

        fakes["value"] = {"faces": -1, "embedding": []}
        r = c.post(f"{API}/remember/person", headers=headers, data={"name": "Ravi"}, files=_photo())
        assert r.status_code == 400 and "couldn't be opened as a picture" in r.json()["detail"]

        # The caregiver's "patient" route has always answered with a 200 and a message.
        fakes["value"] = {"faces": 0, "embedding": []}
        r = c.post(f"{API}/remember/patient", headers=headers, data={"name": "Ravi"}, files=_photo())
        assert r.status_code == 200 and r.json()["status"] == "error" and "face" in r.json()["message"]

        assert sum(len(files) for _, _, files in os.walk(enrolled)) == before
        assert c.get(f"{API}/memory/list", headers=headers).json()["faces"] == []


def test_recognition_answers_sure_maybe_or_unknown(fakes):
    with TestClient(test_app) as c:
        headers, _ = _user(c, "patient")
        other, _ = _user(c, "patient")

        fakes["value"] = {"faces": 1, "embedding": _vector(1.0)}
        r = c.post(f"{API}/remember/person", headers=headers, data={"name": "Ravi", "relation": "Son"}, files=_photo())
        assert r.status_code == 200, r.text
        stored = c.get(f"{API}/memory/list", headers=headers).json()["faces"]
        assert len(stored) == 1 and stored[0]["embed_version"] == EMBED_VERSION and stored[0]["photo_file"].startswith("Ravi_")

        def recognise(similarity, who=headers):
            fakes["value"] = {"faces": 1, "embedding": _vector(similarity)}
            r = c.post(f"{API}/recognize/person", headers=who, files=_photo())
            assert r.status_code == 200, r.text
            return r.json()

        sure = recognise(0.9)
        assert sure["status"] == "identified" and sure["person"]["certainty"] == "sure" and sure["person"]["name"] == "Ravi"
        maybe = recognise((settings.FACE_MATCH_SURE + settings.FACE_MATCH_MAYBE) / 2)
        assert maybe["status"] == "identified" and maybe["person"]["certainty"] == "maybe"
        # The old threshold (0.4) would have named a stranger here.
        assert recognise(0.45) == {"status": "unknown", "person": None}
        # Another family's identical face is not theirs to see.
        assert recognise(1.0, who=other) == {"status": "unknown", "person": None}

        fakes["value"] = {"faces": 0, "embedding": []}
        r = c.post(f"{API}/recognize/person", headers=headers, files=_photo())
        assert r.json() == {"status": "no_face_detected", "person": None}

        # Tidy up the stored photo.
        for name in os.listdir(os.path.join("photo", "enrolled")):
            folder = os.path.join("photo", "enrolled", name)
            for f in os.listdir(folder) if os.path.isdir(folder) else []:
                if f == stored[0]["photo_file"]:
                    os.remove(os.path.join(folder, f))


def test_reembed_script_updates_old_faces_with_a_backup(fakes, monkeypatch, tmp_path):
    """scripts/reembed_faces.py: old-pipeline faces get new vectors, the old ones are backed up and restorable."""
    import base64
    import uuid
    from qdrant_client.models import PointStruct
    from app.db.qdrant import CIRCLE_KEY, get_qdrant_client
    import scripts.reembed_faces as reembed

    with TestClient(test_app):
        client = get_qdrant_client()
        circle, old_id, no_face_id = uuid.uuid4().hex, str(uuid.uuid4()), str(uuid.uuid4())
        face_service.load_detector()
        ok, jpeg = face_service.cv2.imencode(".jpg", np.full((40, 40, 3), 128, np.uint8))
        thumb = "data:image/jpeg;base64," + base64.b64encode(jpeg.tobytes()).decode()
        client.upsert("faces", points=[
            PointStruct(id=old_id, vector=_vector(0.3), payload={"name": "Ravi", "image_base64": thumb, CIRCLE_KEY: circle}),
            PointStruct(id=no_face_id, vector=_vector(0.2), payload={"name": "Nobody", CIRCLE_KEY: circle}),
        ])
        monkeypatch.setattr(reembed, "BACKUP_DIR", tmp_path)
        monkeypatch.setattr(face_service, "load_models", lambda: face_service.load_detector())
        monkeypatch.setattr(face_service, "analyze_image", lambda image: {"faces": 1, "embedding": _vector(1.0)})

        assert reembed.main(["--dry-run"]) is None
        assert client.retrieve("faces", [old_id], with_vectors=True)[0].vector[0] == pytest.approx(0.3)

        backup = reembed.main([])
        point = client.retrieve("faces", [old_id], with_vectors=True)[0]
        assert point.vector[0] == pytest.approx(1.0) and point.payload["embed_version"] == EMBED_VERSION
        untouched = client.retrieve("faces", [no_face_id], with_vectors=True)[0]
        assert "embed_version" not in untouched.payload  # no photo: listed as needing one, left as it was

        assert reembed.main([]) is None  # already current: nothing to do

        reembed.main(["--restore", str(backup)])
        point = client.retrieve("faces", [old_id], with_vectors=True)[0]
        assert point.vector[0] == pytest.approx(0.3) and point.payload["embed_version"] == 1
        client.delete("faces", points_selector=[old_id, no_face_id])
