
import edge_tts
import base64
import os
import uuid
from typing import Optional

from app.core.languages import DEFAULT_LANGUAGE, LANGUAGES, normalize_language, script_language

# Default voice; Hindi and Telugu replies use the voice of their language.
VOICE = LANGUAGES[DEFAULT_LANGUAGE]["voice"]


def voice_for(text: str, language: Optional[str] = None) -> str:
    """The voice for the text's script, else for the given language."""
    code = script_language(text) or normalize_language(language) or DEFAULT_LANGUAGE
    return LANGUAGES[code]["voice"]


class TTSService:
    async def generate_audio_base64(self, text: str, language: Optional[str] = None) -> str:
        """Returns Data URI for audio: data:audio/mp3;base64,..."""
        if not text:
            return None
            
        filename = f"speak_{uuid.uuid4()}.mp3"
        try:
            communicate = edge_tts.Communicate(text, voice_for(text, language))
            await communicate.save(filename)
            
            with open(filename, "rb") as f:
                audio_bytes = f.read()
                
            base64_audio = base64.b64encode(audio_bytes).decode("utf-8")
            return f"data:audio/mp3;base64,{base64_audio}"
            
        except Exception as e:
            print(f"TTS Gen Error: {e}")
            return None
        finally:
            if os.path.exists(filename):
                os.remove(filename)

tts_service = TTSService()
