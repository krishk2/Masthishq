"""
"Is this my afternoon tablet?" (/check/item): which reminder a question is about,
what is said for each verdict, and the endpoint, with a fake vision model.

    pytest tests/test_item_check.py
"""
import os
import sys
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(__file__))
from test_reminders import test_app, _user, PNG  # noqa: E402  (same offline app setup)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import app.services.item_check as item_check  # noqa: E402
from app.services.item_check import compose_answer, pick_expected  # noqa: E402

REMINDERS = [
    {"id": "1", "text": "Take your BP tablet (Amlodipine 5 mg)", "due_at": "2026-12-17T08:30:00Z", "timezone": "Asia/Kolkata", "from_name": "Priya", "status": "pending"},
    {"id": "2", "text": "Take Metformin 500 mg after dinner", "due_at": "2026-12-17T15:00:00Z", "timezone": "Asia/Kolkata", "from_name": "Priya", "status": "pending"},
    {"id": "3", "text": "Tea with Lakshmi", "due_at": "2026-12-17T10:30:00Z", "timezone": "Asia/Kolkata", "status": "pending"},
    {"id": "4", "text": "Take the old cough syrup", "due_at": "2026-12-17T08:30:00Z", "timezone": "Asia/Kolkata", "status": "cancelled"},
]
NOW = datetime(2026, 12, 17, 8, 0, tzinfo=timezone.utc)  # 1:30 PM in India


@pytest.mark.parametrize("question, expected_id", [
    ("Is this my afternoon tablet?", "1"),          # 2 PM
    ("is this the evening medicine", "2"),          # 8:30 PM, says "mg", not "tablet"
    ("is this my evening pills", "2"),
    ("should I take this now?", "1"),               # closest to 1:30 PM
    ("is it the right medicine", "1"),
    ("Is this for tea with Lakshmi?", "3"),
    ("is this my glasses?", None),                  # nothing about glasses: no guess
    ("is this my cough syrup?", None),              # only a cancelled reminder names it
    ("is this the small white tablet for the afternoon", "1"),  # describing words are fine
    ("is this my amlodipine", "1"),
    ("is this my metformin?", "2"),
])
def test_which_reminder_a_question_is_about(question, expected_id):
    found = pick_expected(REMINDERS, question, now=NOW)
    assert (found or {}).get("id") == expected_id


@pytest.mark.parametrize("question, expected_id", [
    ("क्या यह दोपहर की गोली है?", "1"),
    ("क्या यह शाम की दवाई है?", "2"),
    ("क्या मैं इसे अभी लूँ?", "1"),
    ("ఇది మధ్యాహ్నం మాత్రేనా?", "1"),
    ("ఇది సాయంత్రం మందా?", "2"),
    ("ఇది నా కళ్ళద్దాలా?", None),                   # glasses: no reminder, no guess
])
def test_hindi_and_telugu_questions(question, expected_id):
    found = pick_expected(REMINDERS, question, now=NOW)
    assert (found or {}).get("id") == expected_id


@pytest.mark.parametrize("language, yes_word, retry_word", [("hi", "हाँ", "छपा"), ("te", "అవును", "ముద్రించిన")])
def test_answers_in_hindi_and_telugu(language, yes_word, retry_word):
    expected = REMINDERS[0]
    yes = compose_answer({"verdict": "match", "seen": "Amlodipine 5 mg", "guidance": "none"}, expected, language=language)
    assert yes["say"].startswith(yes_word) and "2:00 PM" in yes["say"] and "Amlodipine" in yes["say"]
    retake = compose_answer({"verdict": "unclear", "seen": "", "guidance": "show_label"}, expected, language=language)
    assert retake["retry"] == "show_label" and retry_word in retake["say"]
    final = compose_answer({"verdict": "unclear", "seen": "", "guidance": "show_label"}, expected, attempt=2, language=language)
    assert final["retry"] is None and "Priya" in final["say"]


def test_answers_are_careful():
    expected = REMINDERS[0]
    yes = compose_answer({"verdict": "match", "seen": "a box of Amlodipine 5 mg", "guidance": "none"}, expected)
    assert yes["verdict"] == "match" and yes["say"].startswith("Yes.") and "2:00 PM" in yes["say"] and yes["retry"] is None

    no = compose_answer({"verdict": "different", "seen": "a box of Metformin 500 mg", "guidance": "none"}, expected)
    assert no["verdict"] == "different" and no["say"].startswith("No,") and "Metformin" in no["say"] and "Priya" in no["say"]

    retake = compose_answer({"verdict": "unclear", "seen": "a white box", "guidance": "show_label"}, expected, attempt=1)
    assert retake["retry"] == "show_label" and "printed name" in retake["say"]
    # After one retake, no more retakes: say so and point to the family.
    final = compose_answer({"verdict": "unclear", "seen": "a white box", "guidance": "show_label"}, expected, attempt=2)
    assert final["retry"] is None and "check with Priya" in final["say"]

    # A "match" with nothing expected is never a yes.
    nothing = compose_answer({"verdict": "match", "seen": "reading glasses", "guidance": "none"}, None)
    assert nothing["verdict"] == "unclear" and "don't have a reminder" in nothing["say"]

    offline = compose_answer(None, expected)
    assert offline["verdict"] == "unclear" and "can't check it right now" in offline["say"] and "Amlodipine" in offline["say"]


def test_check_item_endpoint(monkeypatch):
    seen = {}

    def fake_vision(frame, question, expected, known, language="en"):
        seen.update(question=question, expected=expected and expected["text"], frame=len(frame))
        return {"verdict": "match", "seen": "a strip of Amlodipine 5 mg", "label_text": "AMLODIPINE 5 mg",
                "reason": "The printed name matches.", "guidance": "none"}

    monkeypatch.setattr(item_check, "ask_vision", fake_vision)
    from app.services.reminder_service import reminder_service
    monkeypatch.setattr(reminder_service, "_encode_text", lambda text: [0.1] * 384)
    with TestClient(test_app) as c:
        headers, _ = _user(c, "caregiver")
        r = c.post("/api/v1/reminders/add", headers=headers,
                   data={"text": "Take your BP tablet (Amlodipine 5 mg)", "due_time": "2 pm", "repeat": "daily", "timezone": "Asia/Kolkata"})
        assert r.status_code == 200, r.text

        assert c.post("/api/v1/check/item", data={"question": "x"}, files={"file": ("f.jpg", PNG, "image/jpeg")}).status_code == 401
        r = c.post("/api/v1/check/item", headers=headers, data={"question": "Is this my afternoon tablet?"},
                   files={"file": ("frame.jpg", PNG, "image/jpeg")})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["verdict"] == "match" and body["expected"]["text"].startswith("Take your BP tablet")
        assert body["expected"]["time"] == "2:00 PM" and body["label_text"] == "AMLODIPINE 5 mg"
        assert seen == {"question": "Is this my afternoon tablet?", "expected": body["expected"]["text"], "frame": len(PNG)}

        # Another family's reminders are not used.
        other, _ = _user(c, "patient")
        r = c.post("/api/v1/check/item", headers=other, data={"question": "Is this my afternoon tablet?"},
                   files={"file": ("frame.jpg", PNG, "image/jpeg")})
        assert r.json()["expected"] is None and r.json()["verdict"] == "unclear"
