import secrets
from datetime import datetime, timedelta
from pathlib import Path
from typing import Optional, Any
from jose import jwt
from passlib.context import CryptContext
from app.core.config import settings


def _load_secret_key() -> str:
    """
    Use SECRET_KEY from the environment. Without it, fall back to a random key
    kept in data/.secret_key, never a hard-coded default that anyone could use
    to forge login tokens. On hosts with a temporary disk (e.g. Hugging Face
    Spaces) set SECRET_KEY, or users are signed out on every restart.
    """
    if settings.SECRET_KEY:
        return settings.SECRET_KEY
    key_file = Path("data/.secret_key")
    try:
        if key_file.exists():
            cached = key_file.read_text(encoding="utf-8").strip()
            if cached:
                return cached
        key = secrets.token_urlsafe(48)
        key_file.parent.mkdir(parents=True, exist_ok=True)
        key_file.write_text(key, encoding="utf-8")
        print("WARNING: SECRET_KEY is not set; generated one in data/.secret_key. "
              "Set SECRET_KEY in the environment for production.", flush=True)
        return key
    except OSError:
        print("WARNING: SECRET_KEY is not set and data/ is not writable; "
              "using a temporary key (users will be signed out on restart).", flush=True)
        return secrets.token_urlsafe(48)

SECRET_KEY = _load_secret_key()
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7 # 1 week

pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

def verify_password(plain_password: str, hashed_password: Optional[str]) -> bool:
    """
    Verify a plain password against an argon2 hash. Accounts without a password
    (Google sign-in) or with a hash in an unknown format never match, instead of
    turning a login attempt into a server error.
    """
    if not plain_password or not hashed_password:
        return False
    try:
        return pwd_context.verify(plain_password, hashed_password)
    except (ValueError, TypeError):
        return False

def get_password_hash(password: str) -> str:
    """Generate argon2 hash from plain password."""
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Generate encoded JWT access token with expiration."""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)

def decode_access_token(token: str) -> Optional[dict]:
    """Decode and validate a JWT access token."""
    return jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
