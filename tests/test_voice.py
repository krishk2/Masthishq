"""
Speech to text endpoint (/voice/transcribe), with a fake Groq client: no network.

    pytest tests/test_voice.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from test_reminders import test_app, _user  # noqa: E402  (same offline app setup)

from fastapi.testclient import TestClient  # noqa: E402

from app.services.stt_service import SpeechToText, stt_service  # noqa: E402

API = "/api/v1/voice"


class FakeTranscriptions:
    def __init__(self, reply, fail_models=()):
        self.reply, self.fail_models, self.calls = reply, set(fail_models), []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if kwargs["model"] in self.fail_models:
            raise RuntimeError(f"The model `{kwargs['model']}` does not exist")
        return self.reply


class FakeGroq:
    def __init__(self, reply, fail_models=()):
        self.audio = type("Audio", (), {})()
        self.audio.transcriptions = FakeTranscriptions(reply, fail_models)


def test_transcribe_endpoint(monkeypatch):
    fake = FakeGroq({"text": " Where are my glasses? ", "language": "english", "duration": 1.4,
                     "segments": [{"no_speech_prob": 0.01}]})
    monkeypatch.setattr(stt_service, "_client", fake)
    with TestClient(test_app) as c:
        headers, _ = _user(c, "patient")
        wav = b"RIFF" + b"\0" * 400

        assert c.post(f"{API}/transcribe", files={"audio": ("a.wav", wav, "audio/wav")}).status_code == 401
        assert c.get(f"{API}/status", headers=headers).json() == {"cloud_stt": True}

        r = c.post(f"{API}/transcribe", headers=headers, files={"audio": ("a.wav", wav, "audio/wav")},
                   data={"language": "hi"})
        assert r.status_code == 200, r.text
        assert r.json()["text"] == "Where are my glasses?"
        call = fake.audio.transcriptions.calls[-1]
        assert call["language"] == "hi" and call["model"] == "whisper-large-v3-turbo"
        assert call["prompt"].startswith("Masthishq")

        bad = c.post(f"{API}/transcribe", headers=headers, files={"audio": ("a.exe", wav, "application/x")})
        assert bad.status_code == 400
        empty = c.post(f"{API}/transcribe", headers=headers, files={"audio": ("a.wav", b"", "audio/wav")})
        assert empty.status_code == 400


def test_unavailable_without_key(monkeypatch):
    monkeypatch.setattr(stt_service, "_client", None)
    monkeypatch.setattr("app.services.stt_service.settings.GROQ_API_KEY", None)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with TestClient(test_app) as c:
        headers, _ = _user(c, "caregiver")
        assert c.get(f"{API}/status", headers=headers).json() == {"cloud_stt": False}
        r = c.post(f"{API}/transcribe", headers=headers, files={"audio": ("a.wav", b"RIFF", "audio/wav")})
        assert r.status_code == 503


def test_retired_model_falls_back_and_silence_is_dropped():
    fake = FakeGroq({"text": "Thank you.", "segments": [{"no_speech_prob": 0.9}]},
                    fail_models={"whisper-large-v3-turbo"})
    stt = SpeechToText(client=fake)
    out = stt.transcribe(b"RIFF", "a.wav")
    assert out["model"] == "whisper-large-v3" and out["text"] == ""
    # The same words, actually spoken, are kept.
    fake.audio.transcriptions.reply = {"text": "Thank you.", "segments": [{"no_speech_prob": 0.02}]}
    assert stt.transcribe(b"RIFF", "a.wav")["text"] == "Thank you."


def test_prompt_lists_names_once():
    assert SpeechToText.build_prompt(["Priya", "priya", " Arjun ", ""]) == \
        "Masthishq, a memory assistant. Names: Priya, Arjun."
