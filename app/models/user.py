from typing import Optional
from beanie import Document
from pydantic import EmailStr, Field
from datetime import datetime

# Import DTO schemas for backwards compatibility
from app.schemas.auth import UserCreate, UserLogin, Token

class User(Document):
    email: EmailStr
    # None for accounts that only sign in with Google.
    password_hash: Optional[str] = None
    # Google account id ("sub" claim) once the user has signed in with Google.
    google_sub: Optional[str] = None
    full_name: str
    role: str = "caregiver" # "caregiver" or "patient"
    patient_id: Optional[str] = None # Legacy field, superseded by circle_id
    preferred_name: Optional[str] = None
    emergency_contact: Optional[str] = None
    emergency_phone: Optional[str] = None
    notes: Optional[str] = None
    onboarding_completed: bool = False
    # Care circle the user currently works in. All of the user's data
    # (faces, objects, memories, reminders, tasks, quizzes) is scoped to it.
    circle_id: Optional[str] = None
    # The user's own private circle, created at sign-up. Leaving a shared
    # circle returns the user here, so nothing they added before is lost.
    home_circle_id: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.now)

    class Settings:
        name = "users"

__all__ = ["User", "UserCreate", "UserLogin", "Token"]
