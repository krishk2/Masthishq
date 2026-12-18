import uuid
import time
import json
import base64
import os
import threading
from datetime import datetime
from pathlib import Path
from typing import Optional, List, Dict, Any

from app.core.config import settings
from app.db.qdrant import get_qdrant_client, init_qdrant_collections, circle_filter, require_circle, CIRCLE_KEY
from app.services.reminder_time import (
    DEFAULT_TIMEZONE, REPEAT_DAILY, REPEAT_NONE, REPEAT_VALUES, UTC, ReminderTimeError, Schedule,
    get_zone, next_daily, normalize_repeat, normalize_timezone, parse_due_time, parse_iso_utc,
    to_iso_utc, utc_now,
)

SUBSCRIPTION_FILE = Path("data/push_subscriptions.json")
VAPID_CACHE_FILE = Path("data/.vapid_keys.json")
REMINDER_STATUSES = ("pending", "notified", "cancelled")

class ReminderService:
    def __init__(self):
        self.encoder = None
        self.client = None
        self.collection_name = "reminders"
        self._check_lock = threading.Lock()
        self._scheduler = None
        self._ensure_storage_dir()
        self.ensure_vapid_keys()

    def _ensure_storage_dir(self):
        SUBSCRIPTION_FILE.parent.mkdir(parents=True, exist_ok=True)
        if not SUBSCRIPTION_FILE.exists():
            SUBSCRIPTION_FILE.write_text("[]", encoding="utf-8")

    def ensure_vapid_keys(self):
        """
        Ensure VAPID keys exist in settings.
        If missing, generates standard P-256 keypair and saves to .env & local cache.
        """
        # 1. Already configured in settings
        if settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY:
            return

        # 2. Check local cache file
        if VAPID_CACHE_FILE.exists():
            try:
                cached = json.loads(VAPID_CACHE_FILE.read_text(encoding="utf-8"))
                if cached.get("public_key") and cached.get("private_key"):
                    settings.VAPID_PUBLIC_KEY = cached["public_key"]
                    settings.VAPID_PRIVATE_KEY = cached["private_key"]
                    print("✅ Loaded VAPID keys from cache file.", flush=True)
                    return
            except Exception as e:
                print(f"Warning: Failed to read cached VAPID keys: {e}", flush=True)

        # 3. Generate new EC P-256 keypair
        print("⚡ Auto-generating permanent VAPID keypair for Push Notifications...", flush=True)
        try:
            from cryptography.hazmat.primitives.asymmetric import ec

            private_key = ec.generate_private_key(ec.SECP256R1())
            public_key = private_key.public_key()

            priv_num = private_key.private_numbers().private_value
            priv_bytes = priv_num.to_bytes(32, byteorder='big')
            priv_b64 = base64.urlsafe_b64encode(priv_bytes).rstrip(b'=').decode('utf-8')

            pub_nums = public_key.public_numbers()
            x = pub_nums.x.to_bytes(32, byteorder='big')
            y = pub_nums.y.to_bytes(32, byteorder='big')
            pub_bytes = b'\x04' + x + y
            pub_b64 = base64.urlsafe_b64encode(pub_bytes).rstrip(b'=').decode('utf-8')

            settings.VAPID_PUBLIC_KEY = pub_b64
            settings.VAPID_PRIVATE_KEY = priv_b64

            # Save to cache
            VAPID_CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
            VAPID_CACHE_FILE.write_text(
                json.dumps({"public_key": pub_b64, "private_key": priv_b64}, indent=2),
                encoding="utf-8"
            )

            # Append / update .env if possible
            env_file = Path(".env")
            if env_file.exists():
                content = env_file.read_text(encoding="utf-8")
                if "VAPID_PUBLIC_KEY=" in content:
                    lines = content.splitlines()
                    new_lines = []
                    for line in lines:
                        if line.startswith("VAPID_PUBLIC_KEY="):
                            new_lines.append(f"VAPID_PUBLIC_KEY={pub_b64}")
                        elif line.startswith("VAPID_PRIVATE_KEY="):
                            new_lines.append(f"VAPID_PRIVATE_KEY={priv_b64}")
                        else:
                            new_lines.append(line)
                    env_file.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
                else:
                    with open(env_file, "a", encoding="utf-8") as f:
                        f.write(f"\nVAPID_PUBLIC_KEY={pub_b64}\nVAPID_PRIVATE_KEY={priv_b64}\n")

            print(f"✅ VAPID Keypair generated & saved! Public: {pub_b64[:12]}...", flush=True)
        except Exception as e:
            print(f"❌ Failed to auto-generate VAPID keys: {e}", flush=True)

    check_vapid_keys = ensure_vapid_keys

    def get_public_key(self) -> Optional[str]:
        """Return the VAPID Public Key."""
        self.ensure_vapid_keys()
        return settings.VAPID_PUBLIC_KEY

    def load_model(self):
        """Initialize database client connection."""
        if self.client is None:
            self.client = get_qdrant_client()
            if self.client:
                self._ensure_collection()

    def _get_encoder(self):
        """The shared text embedder (one model in RAM); loading it also re-encodes old vectors."""
        if self.encoder is None:
            try:
                from app.services.semantic_memory import semantic_memory
                semantic_memory.load_model()
                self.encoder = semantic_memory.embedder
            except Exception as e:
                print(f"DEBUG: text embedder load note: {e}. Using dummy embedding fallback.", flush=True)
                self.encoder = "fallback"
        return self.encoder

    def _encode_text(self, text: str) -> List[float]:
        """Vector of a stored reminder text, with a safe fallback."""
        return self._embed(text, query=False)

    def _encode_query(self, text: str) -> List[float]:
        """Vector of a question about reminders."""
        return self._embed(text, query=True)

    def _embed(self, text: str, query: bool) -> List[float]:
        from app.services.text_embedder import text_embedder
        encoder = self._get_encoder()
        if encoder != "fallback":
            try:
                return encoder.query(text) if query else encoder.passage(text)
            except Exception:
                pass
        return [0.0] * text_embedder.dim

    def _ensure_collection(self):
        if self.client:
            init_qdrant_collections(self.client)

    @staticmethod
    def _embed_model_name() -> str:
        from app.services.text_embedder import text_embedder
        return text_embedder.name

    # --- Subscription Management ---

    def add_subscription(self, subscription_info: dict, circle_id: str, user_id: str) -> dict:
        """Save a device's push subscription for one user and care circle (local file + Qdrant)."""
        require_circle(circle_id)
        if not subscription_info or not subscription_info.get("endpoint"):
            return {"status": "error", "message": "Invalid subscription object"}

        endpoint = subscription_info.get("endpoint")
        sub_id = str(uuid.uuid5(uuid.NAMESPACE_URL, endpoint))
        # Keep only what webpush needs, plus the owner. Re-subscribing a device
        # (e.g. after a different user signs in on it) moves it to the new owner.
        subscription_info = {
            "endpoint": endpoint,
            "keys": subscription_info.get("keys") or {},
            CIRCLE_KEY: circle_id,
            "user_id": user_id,
        }

        # 1. Save to local persistent file store
        try:
            subs = self._read_local_subscriptions()
            existing = [s for s in subs if s.get("endpoint") != endpoint]
            existing.append(subscription_info)
            self._write_local_subscriptions(existing)
            print(f"✅ Saved push subscription to local store: {endpoint[:35]}...", flush=True)
        except Exception as e:
            print(f"Warning: Failed saving subscription to local file: {e}", flush=True)

        # 2. Save to Qdrant if available
        if self.client is None:
            self.load_model()
        if self.client:
            try:
                from qdrant_client.models import PointStruct
                self.client.upsert(
                    collection_name="push_subscriptions",
                    points=[PointStruct(
                        id=sub_id,
                        vector=[0.0],
                        payload=subscription_info
                    )]
                )
            except Exception as e:
                print(f"Warning: Failed saving subscription to Qdrant: {e}", flush=True)

        return {"status": "subscribed", "endpoint": endpoint}

    def _read_local_subscriptions(self) -> List[dict]:
        try:
            if SUBSCRIPTION_FILE.exists():
                data = json.loads(SUBSCRIPTION_FILE.read_text(encoding="utf-8"))
                if isinstance(data, list):
                    return data
        except Exception as e:
            print(f"Error reading local subscriptions: {e}", flush=True)
        return []

    def _write_local_subscriptions(self, subs: List[dict]):
        try:
            SUBSCRIPTION_FILE.write_text(json.dumps(subs, indent=2), encoding="utf-8")
        except Exception as e:
            print(f"Error writing local subscriptions: {e}", flush=True)

    def get_subscriptions(self, circle_id: str) -> List[dict]:
        """Push subscriptions registered by members of one care circle."""
        require_circle(circle_id)
        all_subs: Dict[str, dict] = {}

        # 1. Read local file
        for s in self._read_local_subscriptions():
            if s and s.get("endpoint"):
                all_subs[s["endpoint"]] = s

        # 2. Read Qdrant
        if self.client is None:
            self.load_model()
        if self.client:
            try:
                res = self.client.scroll(
                    collection_name="push_subscriptions",
                    scroll_filter=circle_filter(circle_id),
                    limit=200,
                    with_payload=True
                )
                for p in res[0]:
                    if p.payload and p.payload.get("endpoint"):
                        all_subs[p.payload["endpoint"]] = p.payload
            except Exception as e:
                print(f"DEBUG: Qdrant subscription fetch note: {e}", flush=True)

        # Subscriptions saved before care circles existed have no owner: never use them.
        return [s for s in all_subs.values() if s.get(CIRCLE_KEY) == circle_id]

    def remove_subscription(self, endpoint: str):
        """Remove invalid or expired push subscription."""
        subs = [s for s in self._read_local_subscriptions() if s.get("endpoint") != endpoint]
        self._write_local_subscriptions(subs)

        if self.client:
            try:
                sub_id = str(uuid.uuid5(uuid.NAMESPACE_URL, endpoint))
                self.client.delete(collection_name="push_subscriptions", points_selector=[sub_id])
            except Exception:
                pass

    # --- Push Notifications ---

    def send_push_notification(self, title: str, body: str, circle_id: str, image_url: str = None) -> dict:
        """Send a Web Push notification to the devices of one care circle."""
        self.ensure_vapid_keys()

        if not settings.VAPID_PRIVATE_KEY:
            print("❌ Cannot send push: VAPID_PRIVATE_KEY is missing.", flush=True)
            return {"status": "error", "message": "VAPID keys not configured", "sent": 0}

        subscriptions = self.get_subscriptions(circle_id)
        if not subscriptions:
            print("ℹ️ No push subscribers registered yet.", flush=True)
            return {"status": "no_subscribers", "sent": 0}

        from pywebpush import webpush, WebPushException

        payload = json.dumps({
            "title": title,
            "body": body,
            "icon": "/vite.svg",
            "image": image_url
        })

        claims_email = settings.VAPID_CLAIMS_EMAIL
        if not claims_email.startswith("mailto:") and not claims_email.startswith("https:"):
            claims_email = f"mailto:{claims_email}"

        sent_count = 0
        failed_count = 0

        for sub in subscriptions:
            endpoint = sub.get("endpoint")
            try:
                webpush(
                    subscription_info={"endpoint": endpoint, "keys": sub.get("keys") or {}},
                    data=payload,
                    vapid_private_key=settings.VAPID_PRIVATE_KEY,
                    vapid_claims={"sub": claims_email}
                )
                sent_count += 1
                print(f"🚀 Push sent successfully to: {endpoint[:35]}...", flush=True)
            except WebPushException as ex:
                failed_count += 1
                print(f"⚠️ Push delivery failed for {endpoint[:35]}... : {ex}", flush=True)
                # If subscription has expired or is gone, remove it
                if hasattr(ex, "response") and ex.response is not None:
                    if ex.response.status_code in [404, 410]:
                        print(f"Removing dead subscription {endpoint[:35]}...", flush=True)
                        self.remove_subscription(endpoint)
            except Exception as e:
                failed_count += 1
                print(f"Push delivery error: {e}", flush=True)

        return {"status": "success", "sent": sent_count, "failed": failed_count, "total": len(subscriptions)}

    def send_test_notification(self, circle_id: str) -> dict:
        """Send an immediate test notification to one care circle."""
        return self.send_push_notification(
            title="Masthishq Reminder 🔔",
            body="Notifications are working successfully on this device!",
            circle_id=circle_id
        )

    # --- Reminder Management ---
    #
    # Payload of a reminder point (Qdrant "reminders" collection):
    #   id, text, due_time (original text), due_at (ISO-8601 UTC or None),
    #   due_ts (epoch seconds or None), timezone (IANA), repeat ("none"|"daily"),
    #   local_time ("HH:MM" in timezone), image_url, status, created_by,
    #   created_at (epoch seconds), circle_id.
    # Reminders stored before due_at existed have no "due_at" key at all; the
    # scheduler schedules them from due_time on first sight (see _resolve_due).

    @staticmethod
    def _schedule_fields(schedule: Optional[Schedule], tz_name: str, repeat: str) -> dict:
        if schedule is None:
            return {"due_at": None, "due_ts": None, "timezone": tz_name, "repeat": repeat, "local_time": None}
        return {
            "due_at": to_iso_utc(schedule.due_at),
            "due_ts": schedule.due_at.timestamp(),
            "timezone": schedule.timezone,
            "repeat": schedule.repeat,
            "local_time": schedule.local_time,
        }

    @staticmethod
    def to_api(payload: dict, point_id=None) -> dict:
        """A stored reminder as the public Reminder object."""
        p = payload or {}
        created = parse_iso_utc(p.get("created_at"))
        status = p.get("status") or "pending"
        if status not in REMINDER_STATUSES:
            status = "pending"
        repeat = p.get("repeat") if p.get("repeat") in REPEAT_VALUES else REPEAT_NONE
        return {
            "id": str(point_id or p.get("id")),
            "text": p.get("text") or "",
            "due_time": p.get("due_time"),
            "due_at": to_iso_utc(parse_iso_utc(p.get("due_at"))),
            "timezone": p.get("timezone") or DEFAULT_TIMEZONE,
            "repeat": repeat,
            "image_url": p.get("image_url"),
            "voice_url": p.get("voice_url"),
            "from_name": p.get("from_name"),
            "status": status,
            "created_by": p.get("created_by"),
            "created_at": to_iso_utc(created) if created else None,
            "last_notified_at": _ts_to_iso(p.get("last_notified_at")),
            "acknowledged": _is_acknowledged(p),
        }

    def add_reminder(self, text: str, due_time: str = None, circle_id: str = None, user_id: str = None,
                     timezone: str = None, repeat: str = None, image_url: str = None,
                     strict: bool = False, now: datetime = None, voice_url: str = None,
                     from_name: str = None) -> dict:
        """
        Store a reminder for a care circle and return it as a Reminder object.

        strict=True (caregiver API): an unparseable or past time raises ReminderTimeError.
        strict=False (voice): a missing or unparseable time is kept as text with
        due_at=None, and the reminder fires on the next scheduler check (the
        behaviour voice reminders always had).
        """
        require_circle(circle_id)
        text = (text or "").strip()
        from_name = (from_name or "").strip() or None
        if not text and voice_url:
            # A voice-note reminder needs no text; this is what notifications and search show.
            text = f"Voice message from {from_name}" if from_name else "Voice message from your family"
        if not text:
            raise ReminderTimeError("Please say what the reminder is for.")
        due_time = (due_time or "").strip() or None
        if strict:
            tz_name = normalize_timezone(timezone)
            schedule = parse_due_time(due_time, tz_name, now=now, repeat=repeat, strict=True)
            repeat = schedule.repeat
        else:
            try:
                tz_name = normalize_timezone(timezone)
            except ReminderTimeError:
                tz_name = DEFAULT_TIMEZONE
            try:
                repeat = normalize_repeat(repeat)
            except ReminderTimeError:
                repeat = REPEAT_NONE
            try:
                schedule = parse_due_time(due_time, tz_name, now=now, repeat=repeat, strict=False) if due_time else None
            except ReminderTimeError:
                schedule = None
            if schedule:
                repeat = schedule.repeat
            elif repeat == REPEAT_DAILY:
                repeat = REPEAT_NONE  # a daily reminder needs a time of day

        self.load_model()
        reminder_id = str(uuid.uuid4())
        payload = {
            "id": reminder_id,
            "text": text,
            "due_time": due_time,
            **self._schedule_fields(schedule, tz_name, repeat),
            "image_url": image_url,
            "voice_url": voice_url,
            "from_name": from_name,
            "created_at": (now or utc_now()).timestamp(),
            "status": "pending",
            "created_by": user_id,
            "embed_model": self._embed_model_name(),
            CIRCLE_KEY: circle_id,
        }

        if self.client:
            from qdrant_client.models import PointStruct
            self.client.upsert(
                collection_name=self.collection_name,
                points=[PointStruct(id=reminder_id, vector=self._encode_text(text), payload=payload)]
            )
            print(f"✅ Stored reminder {reminder_id} due {payload['due_at'] or 'on next check'}", flush=True)
        else:
            print("⚠️ Qdrant unavailable, reminder not stored.", flush=True)

        return self.to_api(payload, reminder_id)

    def add_reminder_with_image(self, text: str, image_url: str = None, due_time: str = None,
                                circle_id: str = None, user_id: str = None, timezone: str = None,
                                repeat: str = None, now: datetime = None, voice_url: str = None,
                                from_name: str = None) -> dict:
        """
        Caregiver reminder with an optional photo and/or voice note. The time must
        parse (ReminderTimeError otherwise); text may be empty when there is a voice note.
        """
        return self.add_reminder(text, due_time, circle_id, user_id, timezone=timezone, repeat=repeat,
                                 image_url=image_url, strict=True, now=now, voice_url=voice_url,
                                 from_name=from_name)

    @staticmethod
    def _valid_id(reminder_id) -> Optional[str]:
        try:
            return str(uuid.UUID(str(reminder_id)))
        except (ValueError, TypeError, AttributeError):
            return None

    def _scroll_all(self, scroll_filter, with_vectors: bool = False, page: int = 256):
        """Every point matching a filter, across pages."""
        points, offset = [], None
        while True:
            batch, offset = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=scroll_filter,
                limit=page,
                offset=offset,
                with_payload=True,
                with_vectors=with_vectors,
            )
            points.extend(batch)
            if offset is None or not batch:
                return points

    def get_reminder(self, circle_id: str, reminder_id: str) -> Optional[dict]:
        """One reminder's stored payload, only if it belongs to the care circle."""
        require_circle(circle_id)
        rid = self._valid_id(reminder_id)
        if not rid:
            return None
        self.load_model()
        if not self.client:
            return None
        from qdrant_client.models import HasIdCondition
        res, _ = self.client.scroll(
            collection_name=self.collection_name,
            scroll_filter=circle_filter(circle_id, HasIdCondition(has_id=[rid])),
            limit=1,
            with_payload=True,
        )
        if not res:
            return None
        return {**(res[0].payload or {}), "id": str(res[0].id)}

    def _set_payload(self, circle_id: str, reminder_id: str, fields: dict):
        """Update payload fields of one reminder; the write itself is scoped to the circle."""
        from qdrant_client.models import HasIdCondition
        self.client.set_payload(
            collection_name=self.collection_name,
            payload=fields,
            points=circle_filter(circle_id, HasIdCondition(has_id=[reminder_id])),
        )

    def list_reminders(self, circle_id: str, status: Optional[str] = None) -> List[dict]:
        """
        A care circle's reminders as Reminder objects, sorted by due_at (no time last).
        status: "pending" | "notified" | "cancelled" | "all"; None means all but cancelled.
        """
        require_circle(circle_id)
        self.load_model()
        if not self.client:
            return []
        from qdrant_client.models import FieldCondition, MatchValue
        conditions = []
        if status and status != "all":
            conditions.append(FieldCondition(key="status", match=MatchValue(value=status)))
        items = [self.to_api(p.payload or {}, p.id) for p in self._scroll_all(circle_filter(circle_id, *conditions))]
        if not status:
            items = [r for r in items if r["status"] != "cancelled"]
        items.sort(key=lambda r: (r["due_at"] is None, r["due_at"] or "", r["created_at"] or ""))
        return items

    _UNSET = object()

    def update_reminder(self, circle_id: str, reminder_id: str, text: str = None, due_time: str = None,
                        repeat: str = None, timezone: str = None, image_url=_UNSET,
                        now: datetime = None, voice_url=_UNSET) -> Optional[dict]:
        """
        Edit a reminder of this care circle. Returns the updated Reminder, or None
        if it does not exist in the circle. Raises ReminderTimeError for a bad time.

        Any change to due_time / repeat / timezone reschedules the reminder; a
        notified reminder whose time changes goes back to pending.
        """
        current = self.get_reminder(circle_id, reminder_id)
        if current is None:
            return None
        rid = current["id"]
        now = now or utc_now()
        fields: dict = {}

        if text is not None:
            text = text.strip()
            if not text:
                raise ReminderTimeError("The reminder text cannot be empty.")
            fields["text"] = text
            fields["embed_model"] = self._embed_model_name()

        if image_url is not self._UNSET:
            fields["image_url"] = image_url

        if voice_url is not self._UNSET:
            fields["voice_url"] = voice_url

        if due_time is not None or repeat is not None or timezone is not None:
            tz_name = normalize_timezone(timezone or current.get("timezone"))
            new_repeat = normalize_repeat(repeat if repeat is not None else current.get("repeat"))
            if due_time is not None:
                fields["due_time"] = due_time.strip()
                schedule = parse_due_time(due_time, tz_name, now=now, repeat=new_repeat, strict=True)
            else:
                schedule = self._reanchor(current, tz_name, new_repeat, now)
            fields.update(self._schedule_fields(schedule, tz_name, schedule.repeat))
            if current.get("status") == "notified":
                fields["status"] = "pending"

        if fields:
            fields["updated_at"] = now.timestamp()
            self._set_payload(circle_id, rid, fields)
            if "text" in fields:
                from qdrant_client.models import PointVectors
                self.client.update_vectors(
                    collection_name=self.collection_name,
                    points=[PointVectors(id=rid, vector=self._encode_text(fields["text"]))],
                )
        return self.to_api({**current, **fields}, rid)

    @staticmethod
    def _reanchor(current: dict, tz_name: str, repeat: str, now: datetime) -> Schedule:
        """
        New timezone and/or repeat without a new due_time: keep the same
        wall-clock date and time, read in the (new) timezone.
        """
        due = parse_iso_utc(current.get("due_at"))
        if due is None:
            # Voice/legacy reminder without a scheduled time: the stored text is all we have.
            return parse_due_time(current.get("due_time"), tz_name, now=now, repeat=repeat, strict=True)
        old_local = due.astimezone(get_zone(current.get("timezone")))
        naive = old_local.replace(tzinfo=None).isoformat(timespec="minutes")
        return parse_due_time(naive, tz_name, now=now, repeat=repeat, strict=True)

    def cancel_reminder(self, circle_id: str, reminder_id: str) -> bool:
        """Soft-cancel a reminder of this care circle. False if it is not in the circle."""
        current = self.get_reminder(circle_id, reminder_id)
        if current is None:
            return False
        if current.get("status") != "cancelled":
            self._set_payload(circle_id, current["id"], {"status": "cancelled", "cancelled_at": utc_now().timestamp()})
        return True

    def get_reminders(self, query: str = None, top_k: int = 10, circle_id: str = None) -> List[dict]:
        """Fetch one care circle's pending reminders, each including its ID."""
        require_circle(circle_id)
        self.load_model()
        if not self.client:
            return []

        from qdrant_client.models import FieldCondition, MatchValue
        pending_here = circle_filter(circle_id, FieldCondition(key="status", match=MatchValue(value="pending")))

        if not query:
            try:
                res = self.client.scroll(
                    collection_name=self.collection_name,
                    scroll_filter=pending_here,
                    limit=top_k,
                    with_payload=True
                )
                results = []
                for p in res[0]:
                    item = dict(p.payload or {})
                    item["id"] = p.id
                    results.append(item)
                return results
            except Exception as e:
                print(f"DEBUG: get_reminders scroll note: {e}", flush=True)
                return []

        embedding = self._encode_query(query)
        try:
            search_result = self.client.query_points(
                collection_name=self.collection_name,
                query=embedding,
                limit=top_k,
                query_filter=pending_here
            )
            from app.services.text_embedder import text_embedder
            hits = text_embedder.keep([{"score": hit.score, "hit": hit} for hit in search_result.points])
            results = []
            for h in hits:
                item = dict(h["hit"].payload or {})
                item["id"] = h["hit"].id
                results.append(item)
            return results
        except Exception as e:
            print(f"DEBUG: get_reminders search note: {e}", flush=True)
            return []

    # --- In-app delivery -------------------------------------------------------
    #
    # Push notifications only reach devices that turned them on. The patient's app
    # also asks for "active" reminders: ones that fired recently and that nobody
    # has marked as heard since. Daily reminders become active again each day,
    # because each firing sets a newer last_notified_at.

    ACTIVE_WINDOW_HOURS = 12

    def active_reminders(self, circle_id: str, now: datetime = None) -> List[dict]:
        """Reminders of this circle that fired in the last ACTIVE_WINDOW_HOURS and are not yet acknowledged."""
        require_circle(circle_id)
        self.load_model()
        if not self.client:
            return []
        since = (now or utc_now()).timestamp() - self.ACTIVE_WINDOW_HOURS * 3600
        out = []
        for p in self._scroll_all(circle_filter(circle_id)):
            payload = p.payload or {}
            fired = payload.get("last_notified_at")
            if payload.get("status") == "cancelled" or not fired or fired < since:
                continue
            if _is_acknowledged(payload):
                continue
            out.append(self.to_api(payload, p.id))
        out.sort(key=lambda r: r["last_notified_at"] or "")
        return out

    def acknowledge(self, circle_id: str, reminder_id: str, now: datetime = None) -> Optional[dict]:
        """Mark the latest firing of a reminder as heard. None if it is not in the circle."""
        current = self.get_reminder(circle_id, reminder_id)
        if current is None:
            return None
        # Acknowledging always covers the latest firing, even with a skewed clock.
        acked = max((now or utc_now()).timestamp(), float(current.get("last_notified_at") or 0))
        fields = {"acknowledged_at": acked}
        self._set_payload(circle_id, current["id"], fields)
        return self.to_api({**current, **fields}, current["id"])

    # --- Background Scheduler ---

    CHECK_INTERVAL_SECONDS = 20  # a reminder fires at most ~20 s after its time

    def start_scheduler(self):
        """Start the background reminder checker (once per process)."""
        if getattr(self, "_scheduler", None) is not None:
            return
        self.load_model()
        from apscheduler.schedulers.background import BackgroundScheduler
        scheduler = BackgroundScheduler(timezone="UTC")
        scheduler.add_job(self.check_due_reminders, 'interval', seconds=self.CHECK_INTERVAL_SECONDS,
                          max_instances=1, coalesce=True)
        scheduler.start()
        self._scheduler = scheduler
        print(f"⏰ Reminder Scheduler Started (every {self.CHECK_INTERVAL_SECONDS}s).", flush=True)

    def _pending_reminders_all_circles(self) -> List[dict]:
        """Scheduler only: pending reminders across every circle (each keeps its circle_id)."""
        self.load_model()
        if not self.client:
            return []
        from qdrant_client.models import Filter, FieldCondition, MatchValue
        try:
            points = self._scroll_all(Filter(must=[FieldCondition(key="status", match=MatchValue(value="pending"))]))
        except Exception as e:
            print(f"DEBUG: pending reminder scan note: {e}", flush=True)
            return []
        return [{**(p.payload or {}), "id": str(p.id)} for p in points]

    def _pending_reminders_in_circle(self, circle_id: str) -> List[dict]:
        from qdrant_client.models import FieldCondition, MatchValue
        self.load_model()
        if not self.client:
            return []
        points = self._scroll_all(circle_filter(circle_id, FieldCondition(key="status", match=MatchValue(value="pending"))))
        return [{**(p.payload or {}), "id": str(p.id)} for p in points]

    def _resolve_due(self, r: dict, now: datetime) -> Optional[datetime]:
        """
        When a pending reminder is due. None means "now" (voice reminder without a
        time). Reminders stored before due_at existed are scheduled from their
        due_time text on first sight (default timezone), or fire now if it does
        not parse, as they always did.
        """
        if "due_at" in r:
            return parse_iso_utc(r.get("due_at"))
        try:
            schedule = parse_due_time(r.get("due_time"), r.get("timezone") or DEFAULT_TIMEZONE,
                                      now=now, repeat=r.get("repeat"), strict=False)
        except ReminderTimeError:
            schedule = None
        fields = self._schedule_fields(schedule, (schedule.timezone if schedule else DEFAULT_TIMEZONE),
                                       schedule.repeat if schedule else REPEAT_NONE)
        try:
            self._set_payload(r[CIRCLE_KEY], r["id"], fields)
        except Exception as e:
            print(f"Warning: could not schedule legacy reminder {r['id']}: {e}", flush=True)
        r.update(fields)
        return schedule.due_at if schedule else None

    def check_due_reminders(self, circle_id: str = None, now: datetime = None) -> List[str]:
        """
        Push every pending reminder whose time has come (due_at <= now) to its own
        care circle's devices. Daily reminders move on to the same local time the
        next day and stay pending; one-off reminders become "notified".
        With circle_id, only that circle's reminders are checked (manual trigger).
        Returns the ids of the reminders that fired.
        """
        fired: List[str] = []
        with self._check_lock:
            now = (now or utc_now()).astimezone(UTC)
            try:
                if circle_id:
                    reminders = self._pending_reminders_in_circle(circle_id)
                else:
                    reminders = self._pending_reminders_all_circles()

                for r in reminders:
                    rid = r.get("id")
                    owner = r.get(CIRCLE_KEY)
                    if not rid or not owner:
                        # Legacy reminder with no care circle: never broadcast it.
                        continue
                    if r.get("status", "pending") != "pending":
                        continue
                    due = self._resolve_due(r, now)
                    if due is not None and due > now:
                        continue

                    text = r.get("text") or "Reminder"
                    sender = r.get("from_name")
                    print(f"🔔 Sending Push Notification for Reminder {rid}", flush=True)
                    try:
                        self.send_push_notification(
                            title=f"Reminder from {sender}" if sender else "Reminder",
                            body=text,
                            circle_id=owner,
                            image_url=r.get("image_url")
                        )
                    except Exception as e:
                        print(f"Push error for reminder {rid}: {e}", flush=True)
                    fired.append(rid)

                    if r.get("repeat") == REPEAT_DAILY and due is not None:
                        nxt = next_daily(due, r.get("timezone"), r.get("local_time"), now)
                        update = {"due_at": to_iso_utc(nxt), "due_ts": nxt.timestamp(),
                                  "last_notified_at": now.timestamp()}
                    else:
                        update = {"status": "notified", "last_notified_at": now.timestamp()}
                    try:
                        self._set_payload(owner, rid, update)
                    except Exception as e:
                        print(f"Warning: Failed to update reminder status: {e}", flush=True)

            except Exception as e:
                print(f"Scheduler Error: {e}", flush=True)
        return fired


def _ts_to_iso(ts) -> Optional[str]:
    if not ts:
        return None
    try:
        return to_iso_utc(datetime.fromtimestamp(float(ts), tz=UTC))
    except (TypeError, ValueError, OverflowError):
        return None


def _is_acknowledged(payload: dict) -> bool:
    """The latest firing was marked as heard (acknowledged at or after it fired)."""
    fired, acked = payload.get("last_notified_at"), payload.get("acknowledged_at")
    return bool(fired and acked and acked >= fired)


async def family_timezone(circle_id: str, requested: Optional[str] = None) -> str:
    """
    The timezone to read a reminder's time in: the one sent with the request,
    else the care circle's default (CareCircle.timezone) if set, else Asia/Kolkata.
    Raises ReminderTimeError only for an invalid requested timezone.
    """
    if requested and requested.strip():
        return normalize_timezone(requested)
    try:
        from app.models.care_circle import CareCircle
        circle = await CareCircle.find_one({"circle_id": require_circle(circle_id)})
        if circle is not None and getattr(circle, "timezone", None):
            return normalize_timezone(circle.timezone)
    except Exception:
        pass
    return DEFAULT_TIMEZONE


reminder_service = ReminderService()

__all__ = ["ReminderService", "reminder_service", "family_timezone", "ReminderTimeError", "REMINDER_STATUSES"]
