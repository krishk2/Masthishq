from typing import Optional
from beanie import Document
from pydantic import EmailStr
from datetime import datetime

# Import DTO schemas for backwards compatibility
from app.schemas.auth import UserCreate, UserLogin, Token

class User(Document):
    email: EmailStr
    password_hash: str
    full_name: str
    role: str = "caregiver" # "caregiver" or "patient"
    patient_id: Optional[str] = None # Connect caregiver to patient
    preferred_name: Optional[str] = None
    emergency_contact: Optional[str] = None
    emergency_phone: Optional[str] = None
    notes: Optional[str] = None
    onboarding_completed: bool = False
    created_at: datetime = datetime.now()

    class Settings:
        name = "users"

__all__ = ["User", "UserCreate", "UserLogin", "Token"]
