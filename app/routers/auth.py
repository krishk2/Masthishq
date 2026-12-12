import uuid
from datetime import timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.concurrency import run_in_threadpool
from app.models.user import User
from app.schemas.auth import UserCreate, UserUpdate, Token
from app.services.auth_service import (
    auth_service,
    get_current_user,
    ACCESS_TOKEN_EXPIRE_MINUTES
)
from app.services.semantic_memory import semantic_memory
from app.db.mongodb import get_mongodb_client

router = APIRouter(tags=["Authentication"])

@router.post("/auth/register", response_model=User)
async def register(user_in: UserCreate):
    """Register a new user account."""
    if not get_mongodb_client():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service is unavailable. Please ensure MongoDB is configured."
        )
    existing_user = await User.find_one({"email": user_in.email})
    if existing_user:
        raise HTTPException(status_code=400, detail="Email already registered")
    
    hashed_pw = auth_service.get_password_hash(user_in.password)
    preferred = user_in.preferred_name or (user_in.full_name.split()[0] if user_in.full_name else None)
    
    user = User(
        email=user_in.email,
        password_hash=hashed_pw,
        full_name=user_in.full_name,
        role=user_in.role,
        preferred_name=preferred,
        emergency_contact=user_in.emergency_contact,
        emergency_phone=user_in.emergency_phone,
        notes=user_in.notes,
        onboarding_completed=False
    )
    await user.insert()
    return user

@router.post("/auth/login", response_model=Token)
async def login(request: Request):
    """Authenticate credentials and generate JWT token (supports both Form and JSON)."""
    if not get_mongodb_client():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service is unavailable. Please ensure MongoDB is configured."
        )

    username = None
    password = None

    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        try:
            body = await request.json()
            username = body.get("username") or body.get("email")
            password = body.get("password")
        except Exception:
            pass

    if not username or not password:
        try:
            form = await request.form()
            username = form.get("username") or form.get("email")
            password = form.get("password")
        except Exception:
            pass

    if not username or not password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Username (or email) and password are required."
        )

    user = await auth_service.authenticate_user(username, password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password. Please verify your credentials or register an account.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = auth_service.create_access_token(
        data={"sub": user.email, "role": user.role},
        expires_delta=access_token_expires
    )
    
    preferred = getattr(user, "preferred_name", None) or (user.full_name.split()[0] if user.full_name else "User")
    onboarding_done = bool(getattr(user, "onboarding_completed", False))

    return {
        "access_token": access_token, 
        "token_type": "bearer",
        "role": user.role,
        "name": user.full_name,
        "onboarding_completed": onboarding_done,
        "preferred_name": preferred
    }

@router.get("/auth/me", response_model=User)
async def read_users_me(current_user: User = Depends(get_current_user)):
    """Get profile of currently logged-in user."""
    return current_user

@router.put("/auth/profile", response_model=User)
async def update_profile(profile_in: UserUpdate, current_user: User = Depends(get_current_user)):
    """Update profile and onboarding status for current user."""
    if profile_in.full_name is not None:
        current_user.full_name = profile_in.full_name
    if profile_in.preferred_name is not None:
        current_user.preferred_name = profile_in.preferred_name
    if profile_in.emergency_contact is not None:
        current_user.emergency_contact = profile_in.emergency_contact
    if profile_in.emergency_phone is not None:
        current_user.emergency_phone = profile_in.emergency_phone
    if profile_in.notes is not None:
        current_user.notes = profile_in.notes
    if profile_in.onboarding_completed is not None:
        current_user.onboarding_completed = profile_in.onboarding_completed
    
    await current_user.save()

    # Index anchor facts into Qdrant semantic memory
    try:
        p_name = current_user.preferred_name or current_user.full_name
        facts = []
        if p_name:
            facts.append(f"My name is {p_name}.")
        if current_user.emergency_contact:
            facts.append(f"My emergency or trusted caregiver contact is {current_user.emergency_contact}.")
        if current_user.emergency_phone:
            facts.append(f"My caregiver emergency phone number is {current_user.emergency_phone}.")
        if current_user.notes:
            facts.append(f"Personal memory anchors and daily context: {current_user.notes}")

        if facts:
            def sync_semantic_facts():
                from qdrant_client.models import PointStruct
                semantic_memory.load_model()
                if semantic_memory.client and semantic_memory.encoder:
                    points = []
                    for fact in facts:
                        emb = semantic_memory.encoder.encode(fact).tolist()
                        points.append(PointStruct(
                            id=str(uuid.uuid4()),
                            vector=emb,
                            payload={"text": fact, "name": p_name, "type": "patient_profile"}
                        ))
                    semantic_memory.client.upsert(
                        collection_name=semantic_memory.collection_name,
                        points=points
                    )
            await run_in_threadpool(sync_semantic_facts)
    except Exception as e:
        print(f"Warning: could not index facts in semantic memory: {e}", flush=True)

    return current_user
