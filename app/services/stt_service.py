"""
Speech to text with Whisper large-v3 on Groq.

Why the cloud for this: the in-browser models (Moonshine, whisper-tiny.en) are
small and English-only, and often mishear older or accented voices. Whisper
large-v3 is far more accurate, understands Indian English, Hindi, Telugu and
~100 other languages, and Groq returns a sentence in well under a second.
The browser models remain the offline fallback.
"""
from __future__ import annotations

import io
import os
from typing import Iterable, Optional

from app.core.config import settings

# Whisper sometimes "hears" these in silence or noise (they are common in its
# training subtitles). Dropped only when Whisper itself thinks there was no speech.
_HALLUCINATIONS = {
    "thank you", "thank you.", "thanks for watching", "thanks for watching!",
    "thank you for watching", "thank you for watching.", "you", "bye", "bye.",
    ".", "subtitles by the amara.org community",
}
MAX_PROMPT_CHARS = 600  # Whisper reads at most ~224 tokens of prompt


class SpeechToText:
    def __init__(self, client=None):
        self._client = client
        self.model = settings.GROQ_STT_MODEL
        self.fallback_model = "whisper-large-v3"

    @property
    def client(self):
        if self._client is None:
            api_key = settings.GROQ_API_KEY or os.getenv("GROQ_API_KEY")
            if api_key:
                from groq import Groq
                self._client = Groq(api_key=api_key)
        return self._client

    @property
    def available(self) -> bool:
        return self.client is not None

    @staticmethod
    def build_prompt(names: Iterable[str] = ()) -> str:
        """Names the family enrolled, so Whisper spells them the way the family does."""
        unique = []
        for name in names:
            name = (name or "").strip()
            if name and name.lower() not in {n.lower() for n in unique}:
                unique.append(name)
        prompt = "Masthishq, a memory assistant."
        if unique:
            prompt += " Names: " + ", ".join(unique) + "."
        return prompt[:MAX_PROMPT_CHARS]

    def _request(self, model: str, audio: bytes, filename: str, language: Optional[str], prompt: Optional[str]):
        kwargs = {
            "file": (filename, io.BytesIO(audio)),
            "model": model,
            "response_format": "verbose_json",
            "temperature": 0.0,
        }
        if language:
            kwargs["language"] = language
        if prompt:
            kwargs["prompt"] = prompt
        return self.client.audio.transcriptions.create(**kwargs)

    def transcribe(self, audio: bytes, filename: str = "speech.wav",
                   language: Optional[str] = None, prompt: Optional[str] = None) -> dict:
        if not self.available:
            raise RuntimeError("Speech to text is not configured (GROQ_API_KEY is missing).")
        model = self.model
        try:
            result = self._request(model, audio, filename, language, prompt)
        except Exception as e:  # a retired or unknown model name: use the stable one
            if model == self.fallback_model or "model" not in str(e).lower():
                raise
            print(f"STT note: {model} unavailable ({e}); using {self.fallback_model}.", flush=True)
            model = self.fallback_model
            result = self._request(model, audio, filename, language, prompt)

        text = (_get(result, "text") or "").strip()
        segments = _get(result, "segments") or []
        no_speech = [float(_get(s, "no_speech_prob") or 0) for s in segments]
        if text.lower() in _HALLUCINATIONS and (not no_speech or min(no_speech) > 0.5):
            text = ""
        return {
            "text": text,
            "language": _get(result, "language"),
            "duration": _get(result, "duration"),
            "model": model,
        }


def _get(obj, key):
    if isinstance(obj, dict):
        return obj.get(key)
    value = getattr(obj, key, None)
    if value is None and hasattr(obj, "model_extra"):  # fields Groq's SDK doesn't declare
        value = (obj.model_extra or {}).get(key)
    return value


stt_service = SpeechToText()

__all__ = ["SpeechToText", "stt_service"]
