from datetime import timedelta
from fastapi import APIRouter, Depends, HTTPException, status, Request
from fastapi.concurrency import run_in_threadpool
from app.models.user import User
from app.models.care_circle import CareCircle
from app.core.config import settings
from app.schemas.auth import (
    UserCreate, UserUpdate, LanguageUpdate, Token, UserPublic, CircleInfo, CircleMember, CircleJoin,
    GoogleLogin, AuthConfig, SampleStart
)
from app.services.google_auth import verify_google_id_token, GoogleTokenError
from app.services.auth_service import (
    auth_service,
    get_current_user,
    create_circle,
    rotate_care_code,
    ensure_user_circle,
    normalize_care_code,
    ACCESS_TOKEN_EXPIRE_MINUTES
)
from app.services.semantic_memory import semantic_memory
from app.db.mongodb import get_mongodb_client

router = APIRouter(tags=["Authentication"])

ALLOWED_ROLES = {"caregiver", "patient"}


def _require_db():
    if not get_mongodb_client():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database service is unavailable. Please ensure MongoDB is configured."
        )


@router.post("/auth/register", response_model=UserPublic)
async def register(user_in: UserCreate):
    """Register a new user account with its own private care circle."""
    _require_db()
    email = user_in.email.lower()
    if user_in.role not in ALLOWED_ROLES:
        raise HTTPException(status_code=422, detail="Role must be 'caregiver' or 'patient'.")
    if len(user_in.password or "") < 8:
        raise HTTPException(status_code=422, detail="Password must be at least 8 characters.")
    if await User.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")

    hashed_pw = auth_service.get_password_hash(user_in.password)
    preferred = user_in.preferred_name or (user_in.full_name.split()[0] if user_in.full_name else None)

    user = User(
        email=email,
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

    circle = await create_circle(created_by=str(user.id))
    user.circle_id = circle.circle_id
    user.home_circle_id = circle.circle_id
    await user.save()
    return UserPublic.from_user(user)


@router.post("/auth/login", response_model=Token)
async def login(request: Request):
    """Authenticate credentials and generate JWT token (supports both Form and JSON)."""
    _require_db()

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

    user = await auth_service.authenticate_user(username.strip().lower(), password)
    if not user:
        # Accounts registered before emails were lower-cased
        user = await auth_service.authenticate_user(username.strip(), password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password. Please verify your credentials or register an account.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    await ensure_user_circle(user)
    return _token_response(user)


def _token_response(user: User, is_new: bool = False) -> Token:
    access_token = auth_service.create_access_token(
        data={"sub": user.email, "role": user.role},
        expires_delta=timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    preferred = user.preferred_name or (user.full_name.split()[0] if user.full_name else "User")
    return Token(
        access_token=access_token,
        token_type="bearer",
        role=user.role,
        name=user.full_name,
        onboarding_completed=bool(user.onboarding_completed),
        preferred_name=preferred,
        language=getattr(user, "language", None) or "en",
        is_new=is_new,
    )


def _client_address(request: Request) -> str:
    """The visitor's address (behind the Hugging Face proxy: first X-Forwarded-For entry)."""
    forwarded = request.headers.get("x-forwarded-for", "")
    return forwarded.split(",")[0].strip() or (request.client.host if request.client else "unknown")


@router.post("/auth/sample")
async def start_sample_family(request: Request, body: SampleStart = None):
    """
    A private sample family for trying the app without adding one's own: a new care
    circle with a patient (Asha) and a caregiver (Priya), ready-filled, deleted after
    24 hours. Returns a sign-in for each, so the visitor can switch views.
    """
    _require_db()
    from app.services.sample_family import SampleLimitError, create_sample_family
    try:
        family = await create_sample_family(_client_address(request), (body.timezone if body else None))
    except SampleLimitError as e:
        raise HTTPException(status_code=429, detail=str(e))
    except Exception as e:
        print(f"Sample family could not be created: {e}", flush=True)
        raise HTTPException(status_code=503, detail="The sample family couldn't be prepared right now. Please try again in a minute.")
    return {
        "patient": _token_response(family["patient"]),
        "caregiver": _token_response(family["caregiver"]),
        "expires_at": family["expires_at"].astimezone().isoformat(),
    }


@router.get("/auth/config", response_model=AuthConfig)
async def auth_config():
    """Public sign-in options for the login page (e.g. whether Google sign-in is set up)."""
    return AuthConfig(google_client_id=settings.GOOGLE_CLIENT_ID)


@router.post("/auth/google", response_model=Token)
async def google_login(body: GoogleLogin):
    """
    Sign in (or sign up) with a Google ID token from Google Identity Services.
    An existing account with the same verified email is linked to the Google account.
    """
    _require_db()
    if not settings.GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=404, detail="Google sign-in is not enabled on this server.")
    try:
        identity = await run_in_threadpool(verify_google_id_token, body.credential, settings.GOOGLE_CLIENT_ID)
    except GoogleTokenError as e:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=str(e))

    user = await User.find_one({"google_sub": identity.sub})
    if not user:
        user = await User.find_one({"email": identity.email})
        if user:
            if user.google_sub and user.google_sub != identity.sub:
                raise HTTPException(status_code=409, detail="This email is linked to a different Google account.")
            # Google has verified the address, so it is the same person: link the accounts.
            user.google_sub = identity.sub
            await user.save()

    if user:
        await ensure_user_circle(user)
        return _token_response(user)

    role = body.role or "patient"
    if role not in ALLOWED_ROLES:
        raise HTTPException(status_code=422, detail="Role must be 'caregiver' or 'patient'.")
    full_name = identity.name or identity.email.split("@")[0]
    user = User(
        email=identity.email,
        google_sub=identity.sub,
        password_hash=None,
        full_name=full_name,
        role=role,
        preferred_name=identity.given_name or full_name.split()[0],
        onboarding_completed=False,
    )
    await user.insert()
    circle = await create_circle(created_by=str(user.id))
    user.circle_id = circle.circle_id
    user.home_circle_id = circle.circle_id
    await user.save()
    return _token_response(user, is_new=True)


@router.get("/auth/me", response_model=UserPublic)
async def read_users_me(current_user: User = Depends(get_current_user)):
    """Get profile of currently logged-in user."""
    return UserPublic.from_user(current_user)


@router.put("/auth/language", response_model=UserPublic)
async def update_language(body: LanguageUpdate, current_user: User = Depends(get_current_user)):
    """Set the language of replies, voice and screens: en, hi or te."""
    current_user.language = body.language
    await current_user.save()
    return UserPublic.from_user(current_user)


@router.put("/auth/profile", response_model=UserPublic)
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
    if profile_in.language is not None:
        current_user.language = profile_in.language

    await current_user.save()

    # Index anchor facts into this circle's semantic memory (replacing the previous ones)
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

        if facts and current_user.role == "patient":
            await run_in_threadpool(
                semantic_memory.replace_profile_facts,
                facts, p_name, str(current_user.id), current_user.circle_id
            )
    except Exception as e:
        print(f"Warning: could not index facts in semantic memory: {e}", flush=True)

    return UserPublic.from_user(current_user)


# --- Care circle ---------------------------------------------------------

async def _circle_info(user: User) -> CircleInfo:
    circle = await CareCircle.find_one({"circle_id": user.circle_id})
    if not circle:
        raise HTTPException(status_code=404, detail="Care circle not found.")
    members = await User.find({"circle_id": user.circle_id}).to_list()
    return CircleInfo(
        care_code=circle.care_code,
        members=[
            CircleMember(
                name=m.preferred_name or m.full_name,
                role=m.role,
                is_you=(m.id == user.id),
            )
            for m in members
        ],
        is_home_circle=(user.circle_id == user.home_circle_id),
    )


@router.get("/auth/circle", response_model=CircleInfo)
async def get_circle(current_user: User = Depends(get_current_user)):
    """The caller's care circle: its care code and members."""
    return await _circle_info(current_user)


@router.post("/auth/circle/join", response_model=CircleInfo)
async def join_circle(body: CircleJoin, current_user: User = Depends(get_current_user)):
    """
    Join another care circle with its care code, e.g. a caregiver joining the
    patient's circle. The user's own circle is kept and can be returned to.
    """
    code = normalize_care_code(body.care_code)
    circle = await CareCircle.find_one({"care_code": code})
    if not circle:
        raise HTTPException(status_code=404, detail="No care circle matches that code. Check it and try again.")
    if circle.circle_id == current_user.circle_id:
        raise HTTPException(status_code=400, detail="You are already in this care circle.")
    current_user.circle_id = circle.circle_id
    await current_user.save()
    return await _circle_info(current_user)


@router.post("/auth/circle/leave", response_model=CircleInfo)
async def leave_circle(current_user: User = Depends(get_current_user)):
    """Leave a shared circle and return to the user's own private circle."""
    if current_user.circle_id == current_user.home_circle_id:
        raise HTTPException(status_code=400, detail="This is your own care circle; there is nothing to leave.")
    current_user.circle_id = current_user.home_circle_id
    await current_user.save()
    return await _circle_info(current_user)


@router.post("/auth/circle/rotate-code", response_model=CircleInfo)
async def rotate_code(current_user: User = Depends(get_current_user)):
    """Issue a new care code (the old one stops working). Only the circle's creator can do this."""
    circle = await CareCircle.find_one({"circle_id": current_user.circle_id})
    if not circle:
        raise HTTPException(status_code=404, detail="Care circle not found.")
    if circle.created_by != str(current_user.id):
        raise HTTPException(status_code=403, detail="Only the person who created this circle can change its code.")
    await rotate_care_code(circle)
    return await _circle_info(current_user)
