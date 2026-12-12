
import edge_tts
import base64
import os
import uuid

# Voice Configuration
VOICE = "en-IN-NeerjaNeural"

class TTSService:
    async def generate_audio_base64(self, text: str) -> str:
        """Returns Data URI for audio: data:audio/mp3;base64,..."""
        if not text:
            return None
            
        filename = f"speak_{uuid.uuid4()}.mp3"
        try:
            communicate = edge_tts.Communicate(text, VOICE)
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
