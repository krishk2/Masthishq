"""Speech to text for the voice assistant (see app/services/stt_service.py)."""
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.services.auth_service import Scope, get_scope
from app.services.memory_service import memory_service
from app.services.stt_service import stt_service

router = APIRouter()

MAX_AUDIO_BYTES = 15 * 1024 * 1024  # ~4 minutes of 16 kHz WAV; a spoken request is seconds
ALLOWED_AUDIO_SUFFIXES = {".wav", ".webm", ".ogg", ".oga", ".mp3", ".m4a", ".mp4", ".flac", ".aac"}


def _enrolled_names(circle_id: str) -> list:
    """Names of the people and things this circle enrolled, as spelling hints."""
    if not getattr(memory_service, "client", None):  # don't start the models just for a hint
        return []
    try:
        listing = memory_service.list_memories(circle_id) or {}
    except Exception:
        return []
    names = []
    for col in ("faces", "patients", "objects"):
        for item in listing.get(col, []):
            for key in ("name", "preferred_name"):
                if item.get(key):
                    names.append(str(item[key]))
    return names[:60]


@router.get("/voice/status")
async def voice_status(scope: Scope = Depends(get_scope)):
    """Whether cloud speech to text is available (the browser falls back to on-device models if not)."""
    return {"cloud_stt": stt_service.available}


@router.post("/voice/transcribe")
async def transcribe(
    audio: UploadFile = File(...),
    language: Optional[str] = Form(None),
    scope: Scope = Depends(get_scope),
):
    """Turn a short recording into text. `language` (e.g. "en", "hi", "te") is optional: Whisper detects it."""
    if not stt_service.available:
        raise HTTPException(status_code=503, detail="Cloud speech to text is not configured.")
    name = audio.filename or "speech.wav"
    suffix = name[name.rfind("."):].lower() if "." in name else ""
    if suffix not in ALLOWED_AUDIO_SUFFIXES:
        raise HTTPException(status_code=400, detail="Unsupported audio type.")
    data = await audio.read(MAX_AUDIO_BYTES + 1)
    if not data:
        raise HTTPException(status_code=400, detail="The recording is empty.")
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="The recording is too long.")
    lang = (language or "").strip().lower()[:5] or None

    names = await run_in_threadpool(_enrolled_names, scope.circle_id)
    prompt = stt_service.build_prompt(names)
    try:
        return await run_in_threadpool(stt_service.transcribe, data, name, lang, prompt)
    except Exception as e:
        print(f"STT error: {e}", flush=True)
        raise HTTPException(status_code=502, detail="Speech to text failed. Please try again.")
