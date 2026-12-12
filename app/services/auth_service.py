import secrets
import uuid
from dataclasses import dataclass
from datetime import timedelta
from typing import Optional
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError
from app.core.config import settings
from app.models.user import User
from app.models.care_circle import CareCircle
from app.core.security import (
    SECRET_KEY,
    ALGORITHM,
    ACCESS_TOKEN_EXPIRE_MINUTES,
    verify_password,
    get_password_hash,
    create_access_token,
    decode_access_token
)

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/login")

# Care codes: 8 characters without look-alikes (0/O, 1/I/L), ~1e12 combinations.
CARE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CARE_CODE_LENGTH = 8


def normalize_care_code(code: str) -> str:
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())


async def _new_care_code() -> str:
    for _ in range(10):
        code = "".join(secrets.choice(CARE_CODE_ALPHABET) for _ in range(CARE_CODE_LENGTH))
        if not await CareCircle.find_one({"care_code": code}):
            return code
    raise HTTPException(status_code=500, detail="Could not allocate a care code, please retry.")


async def create_circle(created_by: str, circle_id: Optional[str] = None) -> CareCircle:
    circle = CareCircle(
        circle_id=circle_id or uuid.uuid4().hex,
        care_code=await _new_care_code(),
        created_by=created_by,
    )
    await circle.insert()
    return circle


async def rotate_care_code(circle: CareCircle) -> CareCircle:
    circle.care_code = await _new_care_code()
    await circle.save()
    return circle


async def ensure_user_circle(user: User) -> User:
    """
    Give every account a private care circle. Accounts created before circles
    existed get one the first time they sign in, keyed by their user id so
    the migration script can assign their old data to it.
    """
    changed = False
    if not user.home_circle_id:
        home_id = user.circle_id or str(user.id)
        if not await CareCircle.find_one({"circle_id": home_id}):
            await create_circle(created_by=str(user.id), circle_id=home_id)
        user.home_circle_id = home_id
        changed = True
    if not user.circle_id:
        user.circle_id = user.home_circle_id
        changed = True
    if changed:
        await user.save()
    return user


async def get_current_user(token: str = Depends(oauth2_scheme)) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = decode_access_token(token)
        email: str = payload.get("sub")
        if email is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception

    user = await User.find_one({"email": email})
    if user is None:
        raise credentials_exception
    return await ensure_user_circle(user)


DEMO_PASSWORD = "password123"
DEMO_PATIENT = ("patient@example.com", "Demo Patient", "patient")
DEMO_CAREGIVER = ("caregiver@example.com", "Demo Caregiver", "caregiver")


async def ensure_demo_accounts():
    """
    Make the demo logins on the sign-in page work: both accounts exist, use the
    demo password, and share the demo patient's care circle (so the caregiver
    sees what the patient enrolls). example.com is reserved for examples, so
    no real person owns these addresses. Only runs when DEMO_ACCOUNTS is on.
    """
    accounts = {}
    for email, name, role in (DEMO_PATIENT, DEMO_CAREGIVER):
        user = await User.find_one({"email": email})
        if not user:
            user = User(email=email, full_name=name, role=role,
                        preferred_name=name.split()[1], onboarding_completed=(role == "patient"))
            await user.insert()
        if not verify_password(DEMO_PASSWORD, user.password_hash):
            user.password_hash = get_password_hash(DEMO_PASSWORD)
        user.role = role
        await user.save()
        accounts[role] = await ensure_user_circle(user)

    patient, caregiver = accounts["patient"], accounts["caregiver"]
    if caregiver.circle_id != patient.circle_id:
        caregiver.circle_id = patient.circle_id
        await caregiver.save()
    print("Demo accounts ready (patient@example.com, caregiver@example.com).", flush=True)


@dataclass(frozen=True)
class Scope:
    """Who is calling and which care circle's data they may touch."""
    user: User
    user_id: str
    circle_id: str

    @property
    def display_name(self) -> str:
        return self.user.preferred_name or (self.user.full_name or "friend").split()[0]


async def get_scope(user: User = Depends(get_current_user)) -> Scope:
    return Scope(user=user, user_id=str(user.id), circle_id=user.circle_id)


class AuthService:
    def verify_password(self, plain_password: str, hashed_password: str) -> bool:
        return verify_password(plain_password, hashed_password)

    def get_password_hash(self, password: str) -> str:
        return get_password_hash(password)

    def create_access_token(self, data: dict, expires_delta: Optional[timedelta] = None) -> str:
        return create_access_token(data, expires_delta=expires_delta)

    async def authenticate_user(self, email: str, password: str):
        user = await User.find_one({"email": email})
        if not user:
            return False
        if not self.verify_password(password, user.password_hash):
            return False
        return user

auth_service = AuthService()

__all__ = [
    "AuthService",
    "auth_service",
    "get_current_user",
    "get_scope",
    "Scope",
    "ensure_user_circle",
    "create_circle",
    "rotate_care_code",
    "normalize_care_code",
    "ACCESS_TOKEN_EXPIRE_MINUTES",
    "SECRET_KEY",
    "ALGORITHM"
]
