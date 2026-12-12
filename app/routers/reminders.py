import shutil
import uuid
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, UploadFile, HTTPException
from fastapi.concurrency import run_in_threadpool
from app.services.reminder_service import reminder_service
from app.services.auth_service import Scope, get_scope

router = APIRouter(tags=["Reminders & Notifications"])

UPLOAD_DIR = Path("static/uploads/reminders")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".gif"}

@router.get("/reminders/vapid-key")
async def get_vapid_key():
    """Get the VAPID Public Key for Web Push Subscription (public by design)."""
    key = reminder_service.get_public_key()
    if not key:
        raise HTTPException(status_code=500, detail="VAPID Keys not configured.")
    return {"public_key": key}

@router.post("/reminders/subscribe")
async def subscribe(subscription: dict, scope: Scope = Depends(get_scope)):
    """Save this device's Web Push subscription for the signed-in user's care circle."""
    result = await run_in_threadpool(
        reminder_service.add_subscription, subscription, scope.circle_id, scope.user_id
    )
    return result

@router.post("/reminders/unsubscribe")
async def unsubscribe(body: dict, scope: Scope = Depends(get_scope)):
    """Stop notifications on this device (called on sign-out). Only the device's owner can remove it."""
    endpoint = (body or {}).get("endpoint")
    if not endpoint:
        raise HTTPException(status_code=422, detail="endpoint is required")
    subs = await run_in_threadpool(reminder_service.get_subscriptions, scope.circle_id)
    if any(s.get("endpoint") == endpoint and s.get("user_id") == scope.user_id for s in subs):
        await run_in_threadpool(reminder_service.remove_subscription, endpoint)
        return {"status": "unsubscribed"}
    return {"status": "not_found"}

@router.post("/reminders/test")
async def test_notification(scope: Scope = Depends(get_scope)):
    """Send a test push notification to the devices in the caller's care circle."""
    result = await run_in_threadpool(reminder_service.send_test_notification, scope.circle_id)
    return result

@router.post("/reminders/trigger")
async def trigger_due_reminders(scope: Scope = Depends(get_scope)):
    """Check the caller's pending reminders now and deliver notifications."""
    await run_in_threadpool(reminder_service.check_due_reminders, scope.circle_id)
    return {"status": "checked"}

@router.get("/reminders/subscribers")
async def get_subscribers_info(scope: Scope = Depends(get_scope)):
    """Number of devices in the caller's care circle registered for notifications."""
    subs = await run_in_threadpool(reminder_service.get_subscriptions, scope.circle_id)
    return {"count": len(subs)}

@router.post("/reminders/add")
async def add_reminder_with_image(
    text: str = Form(...),
    due_time: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
    scope: Scope = Depends(get_scope)
):
    """Add a scheduled reminder with an optional image to the caller's care circle."""
    image_url = None
    if image:
        ext = Path(image.filename or "").suffix.lower()
        if ext not in ALLOWED_IMAGE_SUFFIXES:
            raise HTTPException(status_code=400, detail="Reminder images must be JPG, PNG, WEBP or GIF.")
        # Random file name: reminder images are served from /static and must not be guessable.
        filename = f"{uuid.uuid4().hex}{ext}"
        filepath = UPLOAD_DIR / filename

        try:
            with open(filepath, "wb") as buffer:
                shutil.copyfileobj(image.file, buffer)
            image_url = f"/static/uploads/reminders/{filename}"
        except Exception as e:
            print(f"Image Upload Error: {e}", flush=True)

    result = await run_in_threadpool(
        reminder_service.add_reminder_with_image,
        text,
        image_url,
        due_time,
        scope.circle_id,
        scope.user_id
    )
    return result
