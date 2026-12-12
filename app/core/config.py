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

    @field_validator("QDRANT_API_KEY", "GROQ_API_KEY", "QDRANT_URL", "GOOGLE_CLIENT_ID", "SECRET_KEY", mode="before")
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
