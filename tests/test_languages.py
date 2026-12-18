"""
English, Hindi and Telugu: which language a reply is in, the voice that speaks it,
the account setting, and the chat and item-check endpoints passing it on.

    pytest tests/test_languages.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from test_reminders import test_app, _user, PNG  # noqa: E402  (same offline app setup)

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.languages import normalize_language, phrase, reply_language, script_language  # noqa: E402
from app.services.tts_service import voice_for  # noqa: E402


@pytest.mark.parametrize("text, expected", [
    ("Who is Priya?", None), ("प्रिया कौन है?", "hi"), ("ప్రియ ఎవరు?", "te"), ("Priya ఎవరు?", "te"), ("", None),
])
def test_script_language(text, expected):
    assert script_language(text) == expected


def test_reply_language_prefers_the_script_then_the_settings():
    assert reply_language("ప్రియ ఎవరు?", "hi", "en") == "te"      # what was just said wins
    assert reply_language("Who is Priya?", "hi", "en") == "hi"     # then the app's choice
    assert reply_language("Who is Priya?", None, "te") == "te"     # then the account
    assert reply_language("Who is Priya?", "fr", None) == "en"     # unknown: English
    assert normalize_language("te-IN") == "te" and normalize_language("Hindi") == "hi"


def test_voices():
    assert voice_for("Hello") == "en-IN-NeerjaNeural"
    assert voice_for("नमस्ते") == "hi-IN-SwaraNeural"
    assert voice_for("నమస్కారం") == "te-IN-ShrutiNeural"
    assert voice_for("Priya", "te") == "te-IN-ShrutiNeural"


def test_offline_replies_are_in_the_language():
    from app.services.llm_service import llm_service
    assert "Priya" in llm_service._fallback_response({"name": "Priya", "relation": "Daughter"}, "te")
    assert llm_service._fallback_response(None, "hi") == phrase("no_memory", "hi")
    assert llm_service._fallback_response({"notes": "Found Info: Keys are by the door."}, "en") == "Keys are by the door."


def test_account_language_and_chat(monkeypatch):
    from app.routers import chat as chat_router
    from app.services.llm_service import IntentClassifier, llm_service
    from app.services.tts_service import tts_service

    calls = {}
    monkeypatch.setattr(llm_service, "classify_intent",
                        lambda text, history: IntentClassifier(action="CHAT", query=text, reasoning="test"))

    def fake_reply(user_text, context=None, override_prompt=None, language="en"):
        calls["reply"] = language
        return {"en": "Hello.", "hi": "नमस्ते।", "te": "నమస్కారం."}[language]

    async def fake_tts(text, language=None):
        calls["voice"] = language
        return None

    monkeypatch.setattr(llm_service, "generate_response", fake_reply)
    monkeypatch.setattr(tts_service, "generate_audio_base64", fake_tts)
    monkeypatch.setattr(chat_router.conversation_service, "append_exchange", lambda *a, **k: None)

    with TestClient(test_app) as c:
        headers, _ = _user(c, "patient")
        assert c.get("/api/v1/auth/me", headers=headers).json()["language"] == "en"

        r = c.post("/api/v1/chat/query", headers=headers, json={"text": "ప్రియ ఎవరు?"})
        assert r.status_code == 200, r.text
        assert r.json()["language"] == "te" and calls == {"reply": "te", "voice": "te"}

        assert c.put("/api/v1/auth/language", headers=headers, json={"language": "fr"}).status_code == 422
        r = c.put("/api/v1/auth/language", headers=headers, json={"language": "hi"})
        assert r.status_code == 200 and r.json()["language"] == "hi"

        r = c.post("/api/v1/chat/query", headers=headers, json={"text": "Who is Priya?"})
        assert r.json()["language"] == "hi" and r.json()["text"] == "नमस्ते।"

        r = c.post("/api/v1/chat/query", headers=headers, json={"text": "Who is Priya?", "language": "en"})
        assert r.json()["language"] == "en"


def test_item_check_speaks_the_language(monkeypatch):
    import app.services.item_check as item_check
    from app.services.reminder_service import reminder_service

    got = {}

    def fake_vision(frame, question, expected, known, language="en"):
        got["language"] = language
        return {"verdict": "match", "seen": "Amlodipine 5 mg", "label_text": "AMLODIPINE", "reason": "", "guidance": "none"}

    monkeypatch.setattr(item_check, "ask_vision", fake_vision)
    monkeypatch.setattr(reminder_service, "_encode_text", lambda text: [0.1] * 384)
    with TestClient(test_app) as c:
        headers, _ = _user(c, "caregiver")
        c.post("/api/v1/reminders/add", headers=headers,
               data={"text": "Take your BP tablet (Amlodipine 5 mg)", "due_time": "2 pm", "repeat": "daily",
                     "timezone": "Asia/Kolkata"})
        r = c.post("/api/v1/check/item", headers=headers, data={"question": "ఇది మధ్యాహ్నం మాత్రేనా?"},
                   files={"file": ("frame.jpg", PNG, "image/jpeg")})
        assert r.status_code == 200, r.text
        assert got["language"] == "te" and r.json()["say"].startswith("అవును")
        assert r.json()["expected"]["text"].startswith("Take your BP tablet")
