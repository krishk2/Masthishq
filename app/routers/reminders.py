import shutil
import uuid
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, File, Form, UploadFile, HTTPException
from fastapi.concurrency import run_in_threadpool
from app.services.reminder_service import reminder_service

router = APIRouter(tags=["Reminders & Notifications"])

UPLOAD_DIR = Path("static/uploads/reminders")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

@router.get("/reminders/vapid-key")
async def get_vapid_key():
    """Get the VAPID Public Key for Web Push Subscription."""
    key = reminder_service.get_public_key()
    if not key:
        raise HTTPException(status_code=500, detail="VAPID Keys not configured.")
    return {"public_key": key}

@router.post("/reminders/subscribe")
async def subscribe(subscription: dict):
    """Save a Web Push Subscription."""
    result = await run_in_threadpool(reminder_service.add_subscription, subscription)
    return result

@router.post("/reminders/test")
async def test_notification():
    """Trigger an immediate test push notification to all subscribers."""
    result = await run_in_threadpool(reminder_service.send_test_notification)
    return result

@router.post("/reminders/trigger")
async def trigger_due_reminders():
    """Manually trigger check of pending reminders and deliver notifications."""
    await run_in_threadpool(reminder_service.check_due_reminders)
    return {"status": "checked"}

@router.get("/reminders/subscribers")
async def get_subscribers_info():
    """Return count of registered push notification subscribers."""
    subs = await run_in_threadpool(reminder_service.get_subscriptions)
    return {"count": len(subs)}

@router.post("/reminders/add")
async def add_reminder_with_image(
    text: str = Form(...),
    due_time: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None)
):
    """Add a scheduled reminder with an optional image."""
    image_url = None
    if image:
        ext = Path(image.filename).suffix
        filename = f"{uuid.uuid4()}{ext}"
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
        due_time
    )
    return result
