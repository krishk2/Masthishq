from datetime import datetime
from typing import List, Optional
from typing import Literal

from pydantic import BaseModel, EmailStr, Field

Language = Literal["en", "hi", "te"]

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    role: str = "caregiver"
    preferred_name: Optional[str] = None
    emergency_contact: Optional[str] = None
    emergency_phone: Optional[str] = None
    notes: Optional[str] = None

class UserUpdate(BaseModel):
    full_name: Optional[str] = None
    preferred_name: Optional[str] = None
    emergency_contact: Optional[str] = None
    emergency_phone: Optional[str] = None
    notes: Optional[str] = None
    onboarding_completed: Optional[bool] = None
    language: Optional[Language] = None


class LanguageUpdate(BaseModel):
    language: Language


class UserLogin(BaseModel):
    email: EmailStr
    password: str

class Token(BaseModel):
    access_token: str
    token_type: str
    role: str
    name: str
    onboarding_completed: bool = False
    preferred_name: Optional[str] = None
    language: str = "en"
    # True when this sign-in created the account (e.g. first Google sign-in).
    is_new: bool = False


class GoogleLogin(BaseModel):
    credential: str = Field(..., min_length=20, max_length=8192)
    # Only used when the Google account is new to Masthishq.
    role: Optional[str] = None


class AuthConfig(BaseModel):
    google_client_id: Optional[str] = None


class UserPublic(BaseModel):
    """What the API returns about a user: never the password hash."""
    id: str
    email: EmailStr
    full_name: str
    role: str
    preferred_name: Optional[str] = None
    emergency_contact: Optional[str] = None
    emergency_phone: Optional[str] = None
    notes: Optional[str] = None
    onboarding_completed: bool = False
    language: str = "en"
    created_at: Optional[datetime] = None

    @classmethod
    def from_user(cls, user) -> "UserPublic":
        return cls(
            id=str(user.id),
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            preferred_name=user.preferred_name,
            emergency_contact=user.emergency_contact,
            emergency_phone=user.emergency_phone,
            notes=user.notes,
            onboarding_completed=bool(user.onboarding_completed),
            language=getattr(user, "language", None) or "en",
            created_at=user.created_at,
        )


class CircleMember(BaseModel):
    name: str
    role: str
    is_you: bool = False


class CircleInfo(BaseModel):
    care_code: str
    members: List[CircleMember]
    is_home_circle: bool


class CircleJoin(BaseModel):
    care_code: str = Field(..., min_length=4, max_length=32)


class SampleStart(BaseModel):
    """Optional: the browser's timezone, so the sample reminders fall at sensible local times."""
    timezone: Optional[str] = Field(None, max_length=64)
