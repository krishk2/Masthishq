"""
Reminder timing (parsing, scheduler) and the caregiver reminder API.

Runs fully offline like tests/test_multiuser.py: an in-memory MongoDB
(mongomock-motor) and a temporary embedded Qdrant. Push delivery is replaced by
a recorder, and the clock is injected (`now=`), so nothing depends on the
machine or the time of day.

    pip install mongomock-motor pytest
    pytest tests/test_reminders.py
"""
import os
import shutil
import sys
import tempfile
import uuid
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

_QDRANT_DIR = tempfile.mkdtemp(prefix="masthishq-test-qdrant-")
# Same settings as tests/test_multiuser.py (whichever module is imported first
# configures the shared app settings).
for _key, _value in {
    "QDRANT_MODE": "local",
    "QDRANT_PATH": _QDRANT_DIR,
    "MONGO_URI": "",
    "SECRET_KEY": "test-secret-key-not-for-production",
    "GOOGLE_CLIENT_ID": "test-client.apps.googleusercontent.com",
    "DEMO_ACCOUNTS": "false",
}.items():
    os.environ.setdefault(_key, _value)
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from contextlib import asynccontextmanager

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

import app.db.mongodb as mongodb
from app.routers import api_router
from app.services.reminder_service import reminder_service
from app.services.reminder_time import (
    ReminderTimeError, next_daily, parse_due_time, to_iso_utc, parse_iso_utc,
)

UTC = timezone.utc
# Saturday 12 Dec 2026, 10:00 in India (04:30 UTC).
NOW = datetime(2026, 12, 12, 4, 30, tzinfo=UTC)
IST = "Asia/Kolkata"
PASSWORD = "correct-horse-1"


def iso(text, tz=IST, now=NOW, **kw):
    return to_iso_utc(parse_due_time(text, tz, now=now, **kw).due_at)


# --- parsing -----------------------------------------------------------------

@pytest.mark.parametrize("text, expected", [
    ("8 pm", "2026-12-12T14:30:00Z"),
    ("8pm", "2026-12-12T14:30:00Z"),
    ("8:30pm", "2026-12-12T15:00:00Z"),
    ("8.30 p.m.", "2026-12-12T15:00:00Z"),
    ("20:30", "2026-12-12T15:00:00Z"),
    ("at 8", "2026-12-12T14:30:00Z"),            # 8 am has passed, so 8 pm
    ("noon", "2026-12-12T06:30:00Z"),
    ("tonight", "2026-12-12T15:30:00Z"),
    ("tomorrow 9am", "2026-12-13T03:30:00Z"),
    ("tomorrow at 9:15 am", "2026-12-13T03:45:00Z"),
    ("tomorrow morning", "2026-12-13T03:30:00Z"),
    ("today at 3", "2026-12-12T09:30:00Z"),
    ("in 2 hours", "2026-12-12T06:30:00Z"),
    ("in 30 minutes", "2026-12-12T05:00:00Z"),
    ("in half an hour", "2026-12-12T05:00:00Z"),
    ("monday 10am", "2026-12-14T04:30:00Z"),
    ("saturday 9am", "2026-12-19T03:30:00Z"),     # today's 9 am is gone -> next week
    ("dec 25 9am", "2026-12-25T03:30:00Z"),
    ("25th december at 6 pm", "2026-12-25T12:30:00Z"),
    ("jan 5 9am", "2027-01-05T03:30:00Z"),
    ("2026-12-12T20:00:00+05:30", "2026-12-12T14:30:00Z"),
    ("2026-12-12T14:30:00Z", "2026-12-12T14:30:00Z"),
    ("2026-12-12T20:00", "2026-12-12T14:30:00Z"),  # no offset: family's local time
    ("2026-12-25 18:00", "2026-12-25T12:30:00Z"),
])
def test_parse_one_off(text, expected):
    s = parse_due_time(text, IST, now=NOW)
    assert to_iso_utc(s.due_at) == expected, text
    assert s.repeat == "none" and s.timezone == IST


def test_past_time_today_means_tomorrow():
    assert iso("9 am") == "2026-12-13T03:30:00Z"
    assert iso("9:59 am") == "2026-12-13T04:29:00Z"
    assert iso("10:01 am") == "2026-12-12T04:31:00Z"


@pytest.mark.parametrize("text", ["every day at 8 am", "daily 8am", "8 am daily", "everyday 8:00 am",
                                  "8 am every day"])
def test_parse_daily(text):
    s = parse_due_time(text, IST, now=NOW)
    assert s.repeat == "daily" and s.local_time == "08:00"
    assert to_iso_utc(s.due_at) == "2026-12-13T02:30:00Z"  # 8 am today is gone


def test_daily_from_repeat_field_and_every_morning():
    s = parse_due_time("8 pm", IST, now=NOW, repeat="daily")
    assert s.repeat == "daily" and to_iso_utc(s.due_at) == "2026-12-12T14:30:00Z"
    s = parse_due_time("every morning", IST, now=NOW)
    assert s.repeat == "daily" and s.local_time == "09:00"


def test_timezones():
    # 04:30 UTC is 23:30 on Friday in New York: "8 pm" is Saturday 8 pm EST.
    assert iso("8 pm", "America/New_York") == "2026-12-13T01:00:00Z"
    assert iso("8 pm", "Europe/London") == "2026-12-12T20:00:00Z"
    assert iso("tomorrow 9am", "Asia/Tokyo") == "2026-12-13T00:00:00Z"
    with pytest.raises(ReminderTimeError):
        parse_due_time("8 pm", "Mars/Olympus_Mons", now=NOW)


@pytest.mark.parametrize("text", ["", "   ", "whenever", "25 pm", "tomorrow banana", "8 pm 9 pm",
                                  "13:75", "feb 30 9am", "daily"])
def test_unparseable(text):
    with pytest.raises(ReminderTimeError):
        parse_due_time(text, IST, now=NOW)


def test_past_absolute_time():
    with pytest.raises(ReminderTimeError):
        parse_due_time("2025-01-01T10:00:00Z", IST, now=NOW)
    with pytest.raises(ReminderTimeError):
        parse_due_time("today 9am", IST, now=NOW)
    # Lenient (voice) keeps it; it simply fires on the next check.
    assert iso("today 9am", strict=False) == "2026-12-12T03:30:00Z"
    # A daily reminder never starts in the past.
    assert iso("2025-01-01T08:00:00+05:30", repeat="daily") == "2026-12-13T02:30:00Z"


def test_next_daily_is_dst_safe():
    # US DST starts Sunday 8 March 2026: 8 am EST (13:00Z) -> 8 am EDT (12:00Z).
    due = datetime(2026, 3, 7, 13, 0, tzinfo=UTC)
    assert to_iso_utc(next_daily(due, "America/New_York", "08:00", now=due)) == "2026-03-08T12:00:00Z"
    # Missed days (server down) skip to the next future occurrence, once.
    later = datetime(2026, 3, 20, 15, 0, tzinfo=UTC)
    assert to_iso_utc(next_daily(due, "America/New_York", "08:00", now=later)) == "2026-03-21T12:00:00Z"


# --- scheduler ---------------------------------------------------------------

@pytest.fixture
def pushes(monkeypatch):
    sent = []
    monkeypatch.setattr(reminder_service, "send_push_notification",
                        lambda title, body, circle_id, image_url=None: sent.append((circle_id, body)) or {"sent": 1})
    return sent


def _fired(circle, now):
    return set(reminder_service.check_due_reminders(circle, now=now))


def test_scheduler_fires_only_due_reminders(pushes):
    circle, other = f"circle-{uuid.uuid4().hex}", f"circle-{uuid.uuid4().hex}"
    add = reminder_service.add_reminder_with_image
    pill = add("Take the blue pill", None, "8 pm", circle, "u1", IST, now=NOW)
    walk = add("Evening walk", None, "in 2 hours", circle, "u1", IST, now=NOW)
    daily = add("Drink water", None, "every day at 11 am", circle, "u1", IST, now=NOW)
    elsewhere = add("Not yours", None, "8 pm", other, "u2", IST, now=NOW)
    assert daily["repeat"] == "daily" and daily["due_at"] == "2026-12-12T05:30:00Z"

    # Nothing is due yet: nothing fires (the old code fired everything here).
    assert _fired(circle, NOW) == set() and pushes == []
    assert _fired(circle, NOW + timedelta(minutes=59)) == set()

    # 11:00 IST: only the daily reminder. It stays pending, moved to tomorrow 11:00.
    t = NOW + timedelta(hours=1)
    assert _fired(circle, t) == {daily["id"]}
    d = reminder_service.get_reminder(circle, daily["id"])
    assert d["status"] == "pending" and d["due_at"] == "2026-12-13T05:30:00Z"
    assert _fired(circle, t + timedelta(seconds=30)) == set(), "fires once per day"

    # 12:30 IST: the walk; one-off reminders become notified.
    assert _fired(circle, NOW + timedelta(hours=2)) == {walk["id"]}
    assert reminder_service.get_reminder(circle, walk["id"])["status"] == "notified"

    # A cancelled reminder never fires.
    assert reminder_service.cancel_reminder(circle, pill["id"])
    assert _fired(circle, NOW + timedelta(hours=12)) == set()

    # Scheduler run across all circles: the other circle's reminder fires to its own circle only.
    fired_all = set(reminder_service.check_due_reminders(now=NOW + timedelta(hours=12)))
    assert elsewhere["id"] in fired_all and daily["id"] not in fired_all
    assert (other, "Not yours") in pushes and (circle, "Not yours") not in pushes

    # Next day 11:00 IST: the daily one again.
    assert _fired(circle, datetime(2026, 12, 13, 5, 30, tzinfo=UTC)) == {daily["id"]}
    assert reminder_service.get_reminder(circle, daily["id"])["due_at"] == "2026-12-14T05:30:00Z"
    assert [b for c, b in pushes if c == circle] == ["Drink water", "Evening walk", "Drink water"]


def test_voice_and_legacy_reminders(pushes):
    circle = f"circle-{uuid.uuid4().hex}"
    # Voice with a time: scheduled like any other.
    voice = reminder_service.add_reminder("Call Ravi", "8:00 PM", circle, "u1", timezone=IST, now=NOW)
    assert voice["due_at"] == "2026-12-12T14:30:00Z"
    # Voice without a usable time: kept, due_at null, fires on the next check (old behaviour).
    vague = reminder_service.add_reminder("Buy milk", "sometime", circle, "u1", timezone=IST, now=NOW)
    assert vague["due_at"] is None and vague["due_time"] == "sometime"

    # Reminders stored before this change have no due_at at all.
    from qdrant_client.models import PointStruct
    legacy_timed, legacy_untimed = str(uuid.uuid4()), str(uuid.uuid4())
    for rid, due_time in ((legacy_timed, "9 pm"), (legacy_untimed, None)):
        reminder_service.client.upsert("reminders", points=[PointStruct(id=rid, vector=[0.1] * 384, payload={
            "id": rid, "text": f"legacy {due_time}", "due_time": due_time, "created_at": NOW.timestamp() - 3600,
            "status": "pending", "created_by": "u1", "circle_id": circle})])
    listed = {r["id"]: r for r in reminder_service.list_reminders(circle)}
    assert listed[legacy_timed]["due_at"] is None and listed[legacy_timed]["repeat"] == "none"
    assert listed[legacy_timed]["created_at"] == "2026-12-12T03:30:00Z"

    assert _fired(circle, NOW) == {vague["id"], legacy_untimed}
    # The legacy "9 pm" reminder is now scheduled for 9 pm IST instead of firing at once.
    assert reminder_service.get_reminder(circle, legacy_timed)["due_at"] == "2026-12-12T15:30:00Z"
    assert _fired(circle, datetime(2026, 12, 12, 14, 30, tzinfo=UTC)) == {voice["id"]}
    assert _fired(circle, datetime(2026, 12, 12, 15, 30, tzinfo=UTC)) == {legacy_timed}


# --- API -----------------------------------------------------------------------

@asynccontextmanager
async def _lifespan(app):
    from beanie import init_beanie
    from mongomock_motor import AsyncMongoMockClient
    from app.models.user import User
    from app.models.task import Task
    from app.models.memory_quiz import MemoryQuiz
    from app.models.care_circle import CareCircle
    client = AsyncMongoMockClient()
    await init_beanie(database=client["masthishq_reminder_test"], document_models=[User, Task, MemoryQuiz, CareCircle])
    mongodb._mongo_client = client
    yield
    mongodb._mongo_client = None


test_app = FastAPI(lifespan=_lifespan)
test_app.include_router(api_router, prefix="/api/v1")
API = "/api/v1/reminders"


def _user(c, role):
    email = f"{role}-{uuid.uuid4().hex[:8]}@example.org"
    r = c.post("/api/v1/auth/register", json={"email": email, "password": PASSWORD,
                                               "full_name": f"Test {role}", "role": role})
    assert r.status_code == 200, r.text
    r = c.post("/api/v1/auth/login", data={"username": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, email


async def _set_circle_timezone(email, tz):
    from app.models.user import User
    from app.models.care_circle import CareCircle
    user = await User.find_one({"email": email})
    circle = await CareCircle.find_one({"circle_id": user.circle_id})
    circle.timezone = tz
    await circle.save()


PNG = (b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
       b"\x00\x00\x00\rIDATx\x9cc\xf8\x0f\x00\x00\x01\x01\x00\x05\x18\xd8N\x00\x00\x00\x00IEND\xaeB`\x82")

REMINDER_KEYS = {"id", "text", "due_time", "due_at", "timezone", "repeat", "image_url", "voice_url",
                 "from_name", "status", "created_by", "created_at", "last_notified_at", "acknowledged"}


def _image_path(url):
    return os.path.join("static", "uploads", "reminders", url.rsplit("/", 1)[-1])


def test_reminder_api_crud_and_isolation():
    created_images = []
    with TestClient(test_app) as c:
        ha, email_a = _user(c, "caregiver")
        hb, _ = _user(c, "patient")
        try:
            assert c.get(API).status_code == 401
            assert c.post(f"{API}/add", data={"text": "x", "due_time": "8 pm"}).status_code == 401

            # --- create
            r = c.post(f"{API}/add", headers=ha, data={"text": "Take the blue pill", "due_time": "8 pm",
                                                       "timezone": "Europe/London"})
            assert r.status_code == 200, r.text
            pill = r.json()
            assert set(pill) == REMINDER_KEYS
            assert pill["status"] == "pending" and pill["repeat"] == "none" and pill["timezone"] == "Europe/London"
            assert pill["due_time"] == "8 pm" and pill["due_at"].endswith(":00Z")
            assert parse_iso_utc(pill["due_at"]).astimezone(ZoneInfo("Europe/London")).hour == 20
            assert pill["image_url"] is None and pill["created_by"] and pill["created_at"].endswith("Z")

            r = c.post(f"{API}/add", headers=ha, data={"text": "Drink water", "due_time": "every day at 8 am"},
                       files={"image": ("water.png", PNG, "image/png")})
            assert r.status_code == 200, r.text
            water = r.json()
            created_images.append(water["image_url"])
            assert water["repeat"] == "daily" and water["timezone"] == "Asia/Kolkata"
            assert water["image_url"].startswith("/static/uploads/reminders/") and os.path.exists(_image_path(water["image_url"]))

            r = c.post(f"{API}/add", headers=ha, data={"text": "Lunch", "due_time": "12:30 pm", "repeat": "daily"})
            assert r.status_code == 200 and r.json()["repeat"] == "daily"
            lunch = r.json()

            # --- 400s
            for data, files in [({"text": "x", "due_time": "whenever"}, None),
                                ({"text": "x"}, None),
                                ({"text": "x", "due_time": "2020-01-01T10:00:00Z"}, None),
                                ({"text": "x", "due_time": "8 pm", "timezone": "Not/AZone"}, None),
                                ({"text": "x", "due_time": "8 pm", "repeat": "weekly"}, None),
                                ({"text": "   ", "due_time": "8 pm"}, None),
                                ({"text": "x", "due_time": "8 pm"}, {"image": ("notes.txt", b"hi", "text/plain")})]:
                r = c.post(f"{API}/add", headers=ha, data=data, files=files)
                assert r.status_code == 400, (data, r.text)
                assert isinstance(r.json()["detail"], str) and r.json()["detail"]

            # --- circle default timezone is used when the request has none
            c.portal.call(_set_circle_timezone, email_a, "America/New_York")
            r = c.post(f"{API}/add", headers=ha, data={"text": "Call Ravi", "due_time": "tomorrow 9am"})
            assert r.status_code == 200 and r.json()["timezone"] == "America/New_York"
            call = r.json()

            # --- list: sorted by due_at, statuses
            listed = c.get(API, headers=ha).json()["reminders"]
            ids = [x["id"] for x in listed]
            assert set(ids) == {pill["id"], water["id"], lunch["id"], call["id"]}
            dues = [x["due_at"] for x in listed]
            assert dues == sorted(dues)
            assert c.get(API, headers=ha, params={"status": "notified"}).json()["reminders"] == []
            assert len(c.get(API, headers=ha, params={"status": "all"}).json()["reminders"]) == 4
            assert c.get(API, headers=ha, params={"status": "bogus"}).status_code == 400

            # --- another circle sees nothing and cannot touch them
            assert c.get(API, headers=hb).json()["reminders"] == []
            assert c.patch(f"{API}/{pill['id']}", headers=hb, data={"text": "hacked"}).status_code == 404
            assert c.delete(f"{API}/{pill['id']}", headers=hb).status_code == 404
            assert c.get(API, headers=ha).json()["reminders"][0]["text"] != "hacked"
            for bad in [str(uuid.uuid4()), "not-a-uuid"]:
                assert c.patch(f"{API}/{bad}", headers=ha, data={"text": "y"}).status_code == 404
                assert c.delete(f"{API}/{bad}", headers=ha).status_code == 404

            # --- other /reminders/* routes are not shadowed
            assert c.get(f"{API}/subscribers", headers=ha).json() == {"count": 0}
            assert c.get(f"{API}/vapid-key").status_code in (200, 500)

            # --- edit text and time
            r = c.patch(f"{API}/{pill['id']}", headers=ha, data={"text": "Take the red pill", "due_time": "9:15 pm"})
            assert r.status_code == 200, r.text
            edited = r.json()
            assert edited["text"] == "Take the red pill" and edited["due_time"] == "9:15 pm"
            assert edited["timezone"] == "Europe/London" and edited["due_at"] != pill["due_at"]
            assert c.patch(f"{API}/{pill['id']}", headers=ha, data={"due_time": "nonsense"}).status_code == 400
            # empty fields are ignored
            r = c.patch(f"{API}/{pill['id']}", headers=ha, data={"text": "", "due_time": ""})
            assert r.status_code == 200 and r.json()["text"] == "Take the red pill" and r.json()["due_at"] == edited["due_at"]

            # --- notified + time change -> pending again
            reminder_service.check_due_reminders(_scope_circle(c, ha), now=parse_iso_utc(edited["due_at"]))
            notified = c.get(API, headers=ha, params={"status": "notified"}).json()["reminders"]
            assert pill["id"] in [x["id"] for x in notified]
            r = c.patch(f"{API}/{pill['id']}", headers=ha, data={"due_time": "in 3 hours"})
            assert r.status_code == 200 and r.json()["status"] == "pending"

            # --- repeat / timezone change alone keeps the wall-clock time
            r = c.patch(f"{API}/{lunch['id']}", headers=ha, data={"timezone": "Asia/Tokyo"})
            assert r.status_code == 200 and r.json()["timezone"] == "Asia/Tokyo"
            assert parse_iso_utc(r.json()["due_at"]).astimezone(ZoneInfo("Asia/Tokyo")).strftime("%H:%M") == "12:30"
            assert c.patch(f"{API}/{lunch['id']}", headers=ha, data={"repeat": "none"}).json()["repeat"] == "none"

            # --- replace and remove the image
            old_image = water["image_url"]
            r = c.patch(f"{API}/{water['id']}", headers=ha, files={"image": ("new.jpg", b"\xff\xd8\xff", "image/jpeg")})
            assert r.status_code == 200 and r.json()["image_url"] not in (None, old_image)
            created_images.append(r.json()["image_url"])
            assert not os.path.exists(_image_path(old_image)), "replaced image is deleted"
            r = c.patch(f"{API}/{water['id']}", headers=ha, data={"remove_image": "true"})
            assert r.status_code == 200 and r.json()["image_url"] is None
            assert c.patch(f"{API}/{water['id']}", headers=ha,
                           files={"image": ("bad.exe", b"MZ", "application/octet-stream")}).status_code == 400

            # --- cancel
            r = c.delete(f"{API}/{water['id']}", headers=ha)
            assert r.status_code == 200 and r.json() == {"id": water["id"], "status": "cancelled"}
            assert water["id"] not in [x["id"] for x in c.get(API, headers=ha).json()["reminders"]]
            cancelled = c.get(API, headers=ha, params={"status": "cancelled"}).json()["reminders"]
            assert [x["id"] for x in cancelled] == [water["id"]]
            assert water["id"] not in reminder_service.check_due_reminders(
                _scope_circle(c, ha), now=datetime(2030, 1, 1, tzinfo=UTC))
        finally:
            for url in created_images:
                if url:
                    try:
                        os.remove(_image_path(url))
                    except OSError:
                        pass


def test_voice_note_reminder_and_in_app_delivery(pushes):
    created = []
    with TestClient(test_app) as c:
        ha, _ = _user(c, "caregiver")
        hb, _ = _user(c, "patient")
        try:
            # Neither text nor voice note: refused. A voice note on its own is enough.
            assert c.post(f"{API}/add", headers=ha, data={"due_time": "in 1 hour"}).status_code == 400
            assert c.post(f"{API}/add", headers=ha, data={"due_time": "in 1 hour"},
                          files={"voice": ("note.exe", b"MZ", "application/octet-stream")}).status_code == 400
            assert c.post(f"{API}/add", headers=ha, data={"due_time": "in 1 hour"},
                          files={"voice": ("note.webm", b"", "audio/webm")}).status_code == 400
            r = c.post(f"{API}/add", headers=ha, data={"due_time": "in 1 hour"},
                       files={"voice": ("note.webm", b"\x1aE\xdf\xa3voice", "audio/webm")})
            assert r.status_code == 200, r.text
            note = r.json()
            created.append(note["voice_url"])
            assert set(note) == REMINDER_KEYS
            assert note["voice_url"].startswith("/static/uploads/reminders/") and note["voice_url"].endswith(".webm")
            assert os.path.exists(_image_path(note["voice_url"]))
            assert note["from_name"] and note["text"] == f"Voice message from {note['from_name']}"
            assert note["last_notified_at"] is None and note["acknowledged"] is False

            # Not fired yet: nothing to show in the patient's app.
            assert c.get(f"{API}/active", headers=ha).json() == {"reminders": []}

            # It fires: push says who it is from, and the app shows it until it is acknowledged.
            circle = _scope_circle(c, ha)
            due = parse_iso_utc(note["due_at"])
            assert reminder_service.check_due_reminders(circle, now=due) == [note["id"]]
            active = c.get(f"{API}/active", headers=ha).json()["reminders"]
            assert [x["id"] for x in active] == [note["id"]] and active[0]["last_notified_at"]
            assert c.get(f"{API}/active", headers=hb).json() == {"reminders": []}, "other circles see nothing"
            assert c.post(f"{API}/{note['id']}/ack", headers=hb).status_code == 404
            r = c.post(f"{API}/{note['id']}/ack", headers=ha)
            assert r.status_code == 200 and r.json()["acknowledged"] is True
            assert c.get(f"{API}/active", headers=ha).json() == {"reminders": []}

            # Replacing the voice note deletes the old file; remove_voice clears it.
            r = c.patch(f"{API}/{note['id']}", headers=ha,
                        files={"voice": ("again.m4a", b"\x00\x00\x00 ftypM4A", "audio/mp4")})
            assert r.status_code == 200 and r.json()["voice_url"].endswith(".m4a")
            created.append(r.json()["voice_url"])
            assert not os.path.exists(_image_path(note["voice_url"])), "replaced voice note is deleted"
            r = c.patch(f"{API}/{note['id']}", headers=ha, data={"remove_voice": "true"})
            assert r.status_code == 200 and r.json()["voice_url"] is None
        finally:
            for url in created:
                if url:
                    try:
                        os.remove(_image_path(url))
                    except OSError:
                        pass


def test_daily_reminder_shows_again_after_acknowledging(pushes):
    circle = f"circle-{uuid.uuid4().hex}"
    daily = reminder_service.add_reminder_with_image("Drink water", None, "every day at 11 am", circle, "u1", IST,
                                                     now=NOW, from_name="Priya")
    t = NOW + timedelta(hours=1)
    reminder_service.check_due_reminders(circle, now=t)
    assert [r["id"] for r in reminder_service.active_reminders(circle, now=t)] == [daily["id"]]
    assert reminder_service.active_reminders(circle, now=t)[0]["from_name"] == "Priya"
    reminder_service.acknowledge(circle, daily["id"], now=t + timedelta(minutes=1))
    assert reminder_service.active_reminders(circle, now=t + timedelta(minutes=2)) == []
    # Older than the window: no longer shown even if never acknowledged.
    next_day = datetime(2026, 12, 13, 5, 30, tzinfo=UTC)
    reminder_service.check_due_reminders(circle, now=next_day)
    assert [r["id"] for r in reminder_service.active_reminders(circle, now=next_day)] == [daily["id"]]
    assert reminder_service.active_reminders(circle, now=next_day + timedelta(hours=13)) == []


def _scope_circle(c, headers):
    email = c.get("/api/v1/auth/me", headers=headers).json()["email"]
    return c.portal.call(_find_circle, email)


async def _find_circle(email):
    from app.models.user import User
    return (await User.find_one({"email": email})).circle_id


def teardown_module(module):
    shutil.rmtree(_QDRANT_DIR, ignore_errors=True)
