"""
"Try it with a sample family": a private, ready-filled care circle for each
visitor, so the app can be explored without adding one's own family first.

Each visitor gets their own circle (nobody sees anyone else's), with a patient
(Asha) and a caregiver (Priya) account, people, belongings, reminders (one pops
up two minutes after starting) and tasks. Everything is deleted SAMPLE_HOURS
later by purge_expired_samples(), which the app runs every half hour.

The people in the sample are invented. They have drawn initials, not photos:
face recognition is tried by adding yourself.
"""
import asyncio
import base64
import secrets
import threading
import time
import uuid
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

import numpy as np

from app.db.qdrant import CIRCLE_KEY, circle_filter, get_qdrant_client
from app.models.care_circle import CareCircle
from app.models.memory_quiz import MemoryQuiz
from app.models.task import Task
from app.models.user import User
from app.services.auth_service import create_circle, get_password_hash

SAMPLE_HOURS = 24
PER_ADDRESS_PER_HOUR = 5
MAX_ACTIVE_SAMPLES = 300
EMAIL_DOMAIN = "example.com"  # reserved for examples: no real person owns these addresses

ROOT = Path(__file__).resolve().parent.parent.parent
QDRANT_COLLECTIONS = ("faces", "patients", "objects", "sessions", "text_knowledge", "reminders", "push_subscriptions")
MEDIA_DIRS = (Path("photo/enrolled"), Path("audio/enrolled"))
REMINDER_UPLOAD_PREFIX = "/static/uploads/reminders/"
REMINDER_UPLOAD_DIR = Path("static/uploads/reminders")


class SampleLimitError(Exception):
    """Too many sample families: from this address, or in total."""


# --- the family -------------------------------------------------------------

PATIENT = {"full_name": "Asha Rao", "preferred_name": "Asha"}
CAREGIVER = {"full_name": "Priya Rao", "preferred_name": "Priya"}

PEOPLE = [
    {"name": "Priya", "relation": "Daughter", "age": 46, "color": "#f59e0b",
     "notes": "Priya is your daughter. She lives ten minutes away in Jayanagar and visits every evening "
              "after work. On Sundays she brings jalebi from the corner sweet shop."},
    {"name": "Arjun", "relation": "Grandson", "age": 17, "color": "#38bdf8",
     "notes": "Arjun is Priya's son, your grandson. He is studying for his twelfth-standard exams, loves "
              "cricket, and plays chess with you on Saturday afternoons. He usually wins."},
    {"name": "Dr. Mehta", "relation": "Doctor", "age": 58, "color": "#34d399",
     "notes": "Dr. Mehta is your family doctor at Sunrise Clinic on 4th Main Road. Your next check-up is on "
              "the first Monday of the month at 11 in the morning."},
    {"name": "Lakshmi", "relation": "Neighbour", "age": 71, "color": "#f472b6",
     "notes": "Lakshmi lives next door and has been your friend for thirty years. She waters the tulsi plant "
              "when you are away and comes over for tea most afternoons."},
]

OBJECTS = [
    {"name": "Reading glasses", "photo": "glasses.webp",
     "notes": "Usually kept on the bedside table, next to the clock. The case is brown."},
    {"name": "Photo album", "photo": "photo-album.webp",
     "notes": "Kept on the bottom shelf of the living-room cupboard. It has the photos from Priya's wedding."},
]

PROFILE_FACTS = [
    "My name is Asha. I am 78 years old.",
    "I live in Bengaluru, in a house with a small garden and a tulsi plant.",
    "I was a school teacher for 32 years and I taught mathematics.",
    "I like filter coffee in the morning and old Kannada film songs.",
]

TASKS = [
    {"description": "Refill the blood pressure tablets: two strips left", "urgency": "high", "category": "health"},
    {"description": "Call Sunrise Clinic to confirm Monday's check-up", "urgency": "medium", "category": "health"},
    {"description": "Order a cake for Arjun's birthday on Saturday", "urgency": "low", "category": "social"},
]


def _avatar(name: str, color: str) -> str:
    """A drawn initials portrait as a data URL (the sample has no real photos)."""
    initials = "".join(part[0] for part in name.replace(".", "").split()[:2]).upper()
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">'
           f'<rect width="300" height="300" fill="#1f1b2e"/>'
           f'<circle cx="150" cy="150" r="120" fill="{color}" opacity="0.9"/>'
           f'<text x="150" y="150" dy="0.35em" text-anchor="middle" font-family="Georgia, serif" '
           f'font-size="104" fill="#1f1b2e">{initials}</text></svg>')
    return "data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode()


def _object_picture(filename: str) -> Optional[str]:
    for folder in (ROOT / "frontend" / "public" / "moments", ROOT / "frontend" / "dist" / "moments"):
        path = folder / filename
        if path.is_file():
            return "data:image/webp;base64," + base64.b64encode(path.read_bytes()).decode()
    return None


def _placeholder_vector(size: int) -> list:
    """A random direction: the sample people have no photo, so nothing should match them.
    (Two random 512-number directions have a similarity of about 0 +/- 0.04, far below
    the 0.55 needed for even a "maybe".)"""
    v = np.random.default_rng().standard_normal(size).astype(np.float32)
    return (v / np.linalg.norm(v)).tolist()


# --- rate limit ---------------------------------------------------------------

_recent = defaultdict(deque)
_recent_lock = threading.Lock()


def _check_address(address: str):
    now = time.monotonic()
    with _recent_lock:
        stamps = _recent[address]
        while stamps and now - stamps[0] > 3600:
            stamps.popleft()
        if len(stamps) >= PER_ADDRESS_PER_HOUR:
            raise SampleLimitError("You've started several sample families in the last hour. "
                                   "Please use one of them, or try again later.")
        stamps.append(now)


# --- create -------------------------------------------------------------------

def _seed_vectors(circle_id: str, patient_id: str, caregiver_id: str, tz_name: str):
    """Qdrant part of the sample (blocking: run in a thread)."""
    from qdrant_client.models import PointStruct
    from app.services.memory_service import memory_service
    from app.services.reminder_service import reminder_service
    from app.services.semantic_memory import semantic_memory

    now = datetime.now(timezone.utc).isoformat()
    for person in PEOPLE:
        memory_service.store_face_memory(
            person_id=person["name"].replace(" ", "_"),
            embedding=_placeholder_vector(512),
            metadata={"name": person["name"], "relation": person["relation"], "age": person["age"],
                      "type": "person", "notes": person["notes"], "image_base64": _avatar(person["name"], person["color"]),
                      "sample": True, "timestamp": now},
            circle_id=circle_id,
        )
        semantic_memory.learn_person({"name": person["name"], "relation": person["relation"], "notes": person["notes"]}, circle_id)

    for obj in OBJECTS:
        memory_service.store_object_memory(
            object_id=str(uuid.uuid4()),
            embedding=_placeholder_vector(1280),
            metadata={"name": obj["name"], "type": "object", "notes": obj["notes"],
                      "image_base64": _object_picture(obj["photo"]), "sample": True, "timestamp": now},
            circle_id=circle_id,
        )
        semantic_memory.learn_person({"name": obj["name"], "relation": "Personal Belonging", "notes": obj["notes"]}, circle_id)

    semantic_memory.replace_profile_facts(PROFILE_FACTS, PATIENT["preferred_name"], patient_id, circle_id)

    # One reminder pops up two minutes after starting, so the reminder screen is seen live.
    soon = (datetime.now(timezone.utc) + timedelta(minutes=2)).replace(microsecond=0).isoformat()
    reminder_service.add_reminder("Drink a glass of water", due_time=soon, circle_id=circle_id,
                                  user_id=caregiver_id, timezone=tz_name, from_name="Priya")
    reminder_service.add_reminder("Take your blood pressure tablet after dinner", due_time="8:30 pm",
                                  circle_id=circle_id, user_id=caregiver_id, timezone=tz_name,
                                  repeat="daily", from_name="Priya")
    reminder_service.add_reminder("Tea with Lakshmi", due_time="4 pm", circle_id=circle_id,
                                  user_id=caregiver_id, timezone=tz_name, repeat="daily", from_name="Priya")


async def create_sample_family(address: str, tz_name: Optional[str] = None) -> dict:
    """New private sample circle with a patient and a caregiver account; returns both users."""
    from fastapi.concurrency import run_in_threadpool
    from app.services.reminder_time import normalize_timezone, ReminderTimeError

    if get_qdrant_client() is None:
        raise RuntimeError("The memory store is not reachable right now.")
    expires = datetime.now() + timedelta(hours=SAMPLE_HOURS)
    if await CareCircle.find({"sample_expires_at": {"$gt": datetime.now()}}).count() >= MAX_ACTIVE_SAMPLES:
        raise SampleLimitError("A lot of people are trying Masthishq right now. Please try again in a little while.")
    _check_address(address or "unknown")
    try:
        tz_name = normalize_timezone(tz_name)
    except ReminderTimeError:
        tz_name = None

    tag = secrets.token_hex(6)
    password_hash = get_password_hash(secrets.token_urlsafe(24))  # nobody signs in with a password
    patient = User(email=f"sample-{tag}-asha@{EMAIL_DOMAIN}", password_hash=password_hash, role="patient",
                   onboarding_completed=True, sample_expires_at=expires, **PATIENT)
    await patient.insert()
    circle = await create_circle(created_by=str(patient.id))
    circle.sample_expires_at = expires
    if tz_name:
        circle.timezone = tz_name
    await circle.save()
    patient.circle_id = patient.home_circle_id = circle.circle_id
    await patient.save()
    caregiver = User(email=f"sample-{tag}-priya@{EMAIL_DOMAIN}", password_hash=password_hash, role="caregiver",
                     onboarding_completed=True, sample_expires_at=expires,
                     circle_id=circle.circle_id, home_circle_id=circle.circle_id, **CAREGIVER)
    await caregiver.insert()

    try:
        for task in TASKS:
            await Task(circle_id=circle.circle_id, patient_id=str(patient.id), **task).insert()
        await run_in_threadpool(_seed_vectors, circle.circle_id, str(patient.id), str(caregiver.id), tz_name)
    except Exception:
        await purge_circle(circle.circle_id)
        raise

    return {"patient": patient, "caregiver": caregiver, "expires_at": expires, "circle_id": circle.circle_id}


# --- delete -------------------------------------------------------------------

def _purge_vectors_and_files(circle_id: str):
    """Qdrant points, enrolment media and reminder uploads of one circle (blocking)."""
    import shutil
    from qdrant_client.models import FilterSelector

    client = get_qdrant_client()
    if client is not None:
        # Reminder photos and voice notes live under /static; find them before the points go.
        try:
            points, _ = client.scroll(collection_name="reminders", scroll_filter=circle_filter(circle_id),
                                      limit=1000, with_payload=True, with_vectors=False)
            for point in points:
                for key in ("image_url", "voice_url"):
                    url = (point.payload or {}).get(key) or ""
                    if url.startswith(REMINDER_UPLOAD_PREFIX):
                        (REMINDER_UPLOAD_DIR / Path(url).name).unlink(missing_ok=True)
        except Exception as e:
            print(f"Sample cleanup: reminder files: {e}", flush=True)
        for collection in QDRANT_COLLECTIONS:
            try:
                client.delete(collection_name=collection, points_selector=FilterSelector(filter=circle_filter(circle_id)))
            except Exception as e:
                print(f"Sample cleanup: {collection}: {e}", flush=True)
    for base in MEDIA_DIRS:
        folder = base / circle_id
        if folder.is_dir() and folder.resolve().parent == base.resolve():
            shutil.rmtree(folder, ignore_errors=True)


async def purge_circle(circle_id: str):
    """Delete everything a care circle holds, and the sample accounts in it."""
    from fastapi.concurrency import run_in_threadpool
    if not circle_id:
        return
    await run_in_threadpool(_purge_vectors_and_files, circle_id)
    await Task.find({"circle_id": circle_id}).delete()
    await MemoryQuiz.find({"circle_id": circle_id}).delete()
    # Sample accounts go with their circle. Anyone else working in it (a real
    # account never should be, but just in case) goes back to their own circle.
    await User.find({"home_circle_id": circle_id, "sample_expires_at": {"$ne": None}}).delete()
    async for user in User.find({"circle_id": circle_id}):
        user.circle_id = user.home_circle_id if user.home_circle_id != circle_id else None
        await user.save()
    await CareCircle.find({"circle_id": circle_id}).delete()


async def purge_expired_samples() -> int:
    expired = await CareCircle.find({"sample_expires_at": {"$lt": datetime.now()}}).to_list()
    for circle in expired:
        try:
            await purge_circle(circle.circle_id)
        except Exception as e:
            print(f"Sample cleanup failed for one circle: {e}", flush=True)
    if expired:
        print(f"Removed {len(expired)} expired sample families.", flush=True)
    return len(expired)


async def run_sample_cleanup_forever(every_seconds: int = 1800):
    while True:
        try:
            await purge_expired_samples()
        except Exception as e:
            print(f"Sample cleanup error: {e}", flush=True)
        await asyncio.sleep(every_seconds)
