import re
import shutil
import uuid
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Depends, File, Form, UploadFile, HTTPException
from fastapi.concurrency import run_in_threadpool
from app.services.reminder_service import reminder_service, family_timezone
from app.services.reminder_time import ReminderTimeError, parse_due_time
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

# --- Caregiver reminders (list / add / edit / cancel) -------------------------
#
# Reminder object:
#   {id, text, due_time, due_at (ISO-8601 UTC), timezone, repeat, image_url,
#    status ("pending"|"notified"|"cancelled"), created_by, created_at}
# The /reminders/{reminder_id} routes are declared last and only for PATCH and
# DELETE, so they never shadow /reminders/vapid-key, /reminders/subscribers etc.

LIST_STATUSES = {"pending", "notified", "cancelled", "all"}


def _blank_to_none(value: Optional[str]) -> Optional[str]:
    """Multipart forms send untouched fields as empty strings: treat them as absent."""
    if value is None:
        return None
    value = value.strip()
    return value or None


def _has_file(image: Optional[UploadFile]) -> bool:
    return image is not None and bool(getattr(image, "filename", None))


def _save_image(image: UploadFile) -> str:
    ext = Path(image.filename or "").suffix.lower()
    if ext not in ALLOWED_IMAGE_SUFFIXES:
        raise HTTPException(status_code=400, detail="Reminder images must be JPG, PNG, WEBP or GIF.")
    # Random file name: reminder images are served from /static and must not be guessable.
    filename = f"{uuid.uuid4().hex}{ext}"
    filepath = UPLOAD_DIR / filename
    try:
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        with open(filepath, "wb") as buffer:
            shutil.copyfileobj(image.file, buffer)
    except Exception as e:
        print(f"Image Upload Error: {e}", flush=True)
        raise HTTPException(status_code=500, detail="Could not save the reminder image.")
    return f"/static/uploads/reminders/{filename}"


def _delete_image(image_url: Optional[str]):
    """Best-effort removal of a replaced reminder image (only files we created)."""
    prefix = "/static/uploads/reminders/"
    if not image_url or not image_url.startswith(prefix):
        return
    name = image_url[len(prefix):]
    if not re.fullmatch(r"[0-9a-f]{32}\.[a-z]{3,4}", name):
        return
    try:
        (UPLOAD_DIR / name).unlink(missing_ok=True)
    except OSError:
        pass


@router.get("/reminders")
async def list_reminders(status: Optional[str] = None, scope: Scope = Depends(get_scope)):
    """The caller's care-circle reminders, sorted by due time (reminders with no time last)."""
    status = _blank_to_none(status)
    if status is not None:
        status = status.lower()
        if status not in LIST_STATUSES:
            raise HTTPException(status_code=400, detail="status must be pending, notified, cancelled or all.")
    reminders = await run_in_threadpool(reminder_service.list_reminders, scope.circle_id, status)
    return {"reminders": reminders}


@router.post("/reminders/add")
async def add_reminder_with_image(
    text: str = Form(...),
    due_time: Optional[str] = Form(None),
    repeat: Optional[str] = Form("none"),
    timezone: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
    scope: Scope = Depends(get_scope)
):
    """
    Add a reminder (optionally with a photo) to the caller's care circle.
    due_time is free text ("8 pm", "tomorrow 9am", "every day at 8 am", ISO-8601...)
    read in `timezone`, else the circle's timezone, else Asia/Kolkata.
    """
    if not text.strip():
        raise HTTPException(status_code=400, detail="Please enter what the reminder is for.")
    try:
        tz_name = await family_timezone(scope.circle_id, _blank_to_none(timezone))
        # Validate the time before saving any image.
        parse_due_time(_blank_to_none(due_time), tz_name, repeat=_blank_to_none(repeat), strict=True)
    except ReminderTimeError as e:
        raise HTTPException(status_code=400, detail=str(e))

    image_url = _save_image(image) if _has_file(image) else None
    try:
        return await run_in_threadpool(
            reminder_service.add_reminder_with_image,
            text,
            image_url,
            _blank_to_none(due_time),
            scope.circle_id,
            scope.user_id,
            tz_name,
            _blank_to_none(repeat),
        )
    except ReminderTimeError as e:
        _delete_image(image_url)
        raise HTTPException(status_code=400, detail=str(e))


@router.patch("/reminders/{reminder_id}")
async def update_reminder(
    reminder_id: str,
    text: Optional[str] = Form(None),
    due_time: Optional[str] = Form(None),
    repeat: Optional[str] = Form(None),
    timezone: Optional[str] = Form(None),
    remove_image: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
    scope: Scope = Depends(get_scope)
):
    """
    Edit a reminder of the caller's care circle. All fields optional; empty
    fields are ignored. A new image replaces the old one; remove_image=true
    clears it. Changing the time of a notified reminder makes it pending again.
    """
    current = await run_in_threadpool(reminder_service.get_reminder, scope.circle_id, reminder_id)
    if current is None:
        raise HTTPException(status_code=404, detail="Reminder not found.")

    image_kwargs = {}
    new_image = None
    if _has_file(image):
        new_image = _save_image(image)
        image_kwargs["image_url"] = new_image
    elif (remove_image or "").strip().lower() in ("true", "1", "yes", "on"):
        image_kwargs["image_url"] = None

    try:
        updated = await run_in_threadpool(
            lambda: reminder_service.update_reminder(
                scope.circle_id, reminder_id,
                text=_blank_to_none(text),
                due_time=_blank_to_none(due_time),
                repeat=_blank_to_none(repeat),
                timezone=_blank_to_none(timezone),
                **image_kwargs,
            )
        )
    except ReminderTimeError as e:
        _delete_image(new_image)
        raise HTTPException(status_code=400, detail=str(e))
    if updated is None:
        _delete_image(new_image)
        raise HTTPException(status_code=404, detail="Reminder not found.")
    if "image_url" in image_kwargs and current.get("image_url") != image_kwargs["image_url"]:
        _delete_image(current.get("image_url"))
    return updated


@router.delete("/reminders/{reminder_id}")
async def cancel_reminder(reminder_id: str, scope: Scope = Depends(get_scope)):
    """Cancel a reminder of the caller's care circle (kept, but never fires)."""
    found = await run_in_threadpool(reminder_service.cancel_reminder, scope.circle_id, reminder_id)
    if not found:
        raise HTTPException(status_code=404, detail="Reminder not found.")
    return {"id": reminder_id, "status": "cancelled"}
