from pydantic_settings import BaseSettings
from typing import Optional

class Settings(BaseSettings):
    PROJECT_NAME: str = "Memory for the Forgotten"
    API_V1_STR: str = "/api/v1"
    
    QDRANT_HOST: str = "localhost"
    QDRANT_PORT: int = 6333
    QDRANT_URL: Optional[str] = None
    QDRANT_API_KEY: Optional[str] = None
    QDRANT_MODE: str = "server" # 'local' or 'server'
    QDRANT_PATH: str = "qdrant_storage"
    
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "openai/gpt-oss-20b"
    # Speech to text (app/services/stt_service.py); falls back to whisper-large-v3
    GROQ_STT_MODEL: str = "whisper-large-v3-turbo"

    # Google Gemini (aistudio.google.com): reads labels and compares items for
    # "is this my afternoon tablet?" (app/services/item_check.py).
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_VISION_MODEL: str = "gemini-flash-latest"

    # Face matching (cosine similarity of FaceNet embeddings, YuNet + alignment).
    # Measured on LFW (500 same-person pairs, ~1.2 million different-person pairs):
    #   0.65: recognises 86.6% of genuine pairs, names a stranger 0.010% per comparison
    #   0.55: recognises 96.6%, names a stranger 0.095% per comparison
    # The old threshold (0.40) named a stranger 1.2% per comparison, so about 12% of
    # the time with 10 people enrolled. At or above SURE the app says "This is X";
    # between MAYBE and SURE it says "I think this might be X, but I'm not completely sure".
    FACE_MATCH_SURE: float = 0.65
    FACE_MATCH_MAYBE: float = 0.55

    # Sentence embeddings for memory search and reminders (app/services/text_embedder.py).
    # multilingual-e5-small matches Hindi and Telugu questions to English facts; with
    # the keyword search it answered 41 of 41 test questions in the three languages.
    # Stored vectors are re-encoded automatically when this changes.
    TEXT_EMBED_MODEL: str = "intfloat/multilingual-e5-small"

    REDIS_HOST: str = "localhost"
    REDIS_PORT: int = 6379
    REDIS_PASSWORD: Optional[str] = None
    
    # Push Notifications
    VAPID_PRIVATE_KEY: Optional[str] = None
    VAPID_PUBLIC_KEY: Optional[str] = None
    VAPID_CLAIMS_EMAIL: str = "mailto:admin@masthishq.ai"

    # MongoDB Atlas (Auth & Sessions)
    MONGO_URI: Optional[str] = None
    SECRET_KEY: Optional[str] = None

    # "Sign in with Google": OAuth 2.0 Web client ID from Google Cloud Console
    # (APIs & Services > Credentials). Leave unset to hide the Google button.
    GOOGLE_CLIENT_ID: Optional[str] = None

    # Keep the public demo accounts shown on the login page working
    # (patient@example.com / caregiver@example.com, password "password123",
    # sharing one care circle). Turn off for a real deployment.
    DEMO_ACCOUNTS: bool = False

    # Validators to strip accidental whitespace/newlines
    from pydantic import field_validator

    @field_validator("QDRANT_API_KEY", "GROQ_API_KEY", "QDRANT_URL", "GOOGLE_CLIENT_ID", "SECRET_KEY", "GEMINI_API_KEY", mode="before")
    @classmethod
    def strip_whitespace(cls, v: Optional[str]) -> Optional[str]:
        if v and isinstance(v, str):
            return v.strip() or None
        return v

    def get_qdrant_url(self) -> str:
        if self.QDRANT_URL:
            return self.QDRANT_URL
        return f"http://{self.QDRANT_HOST}:{self.QDRANT_PORT}"

    class Config:
        env_file = ".env"

settings = Settings()
