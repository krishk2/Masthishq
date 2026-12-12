import uuid
import time
import json
import base64
import os
from datetime import datetime
from pathlib import Path
from typing import Optional, List, Dict, Any

from app.core.config import settings
from app.db.qdrant import get_qdrant_client, init_qdrant_collections

SUBSCRIPTION_FILE = Path("data/push_subscriptions.json")
VAPID_CACHE_FILE = Path("data/.vapid_keys.json")

class ReminderService:
    def __init__(self):
        self.encoder = None
        self.client = None
        self.collection_name = "reminders"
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
        """Reuse shared sentence transformer from semantic_memory to prevent duplicate models in RAM."""
        if self.encoder is None:
            try:
                from app.services.semantic_memory import semantic_memory
                if semantic_memory.encoder is None:
                    semantic_memory.load_model()
                self.encoder = semantic_memory.encoder
            except Exception as e:
                print(f"DEBUG: SentenceTransformer load note: {e}. Using dummy embedding fallback.", flush=True)
                self.encoder = "fallback"
        return self.encoder

    def _encode_text(self, text: str) -> List[float]:
        """Generate 384-dimensional embedding with safe fallback."""
        encoder = self._get_encoder()
        if encoder != "fallback":
            try:
                return encoder.encode(text).tolist()
            except Exception:
                pass
        return [0.0] * 384

    def _ensure_collection(self):
        if self.client:
            init_qdrant_collections(self.client)

    # --- Subscription Management ---

    def add_subscription(self, subscription_info: dict) -> dict:
        """Save push subscription to both local file store and Qdrant."""
        if not subscription_info or not subscription_info.get("endpoint"):
            return {"status": "error", "message": "Invalid subscription object"}

        endpoint = subscription_info.get("endpoint")
        sub_id = str(uuid.uuid5(uuid.NAMESPACE_URL, endpoint))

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

    def get_subscriptions(self) -> List[dict]:
        """Fetch all unique subscriptions from local store and Qdrant."""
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
                    limit=200,
                    with_payload=True
                )
                for p in res[0]:
                    if p.payload and p.payload.get("endpoint"):
                        all_subs[p.payload["endpoint"]] = p.payload
            except Exception as e:
                print(f"DEBUG: Qdrant subscription fetch note: {e}", flush=True)

        return list(all_subs.values())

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

    def send_push_notification(self, title: str, body: str, image_url: str = None) -> dict:
        """Send Web Push Notification to all active subscribers."""
        self.ensure_vapid_keys()

        if not settings.VAPID_PRIVATE_KEY:
            print("❌ Cannot send push: VAPID_PRIVATE_KEY is missing.", flush=True)
            return {"status": "error", "message": "VAPID keys not configured", "sent": 0}

        subscriptions = self.get_subscriptions()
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
                    subscription_info=sub,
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

    def send_test_notification(self) -> dict:
        """Send an immediate test notification."""
        return self.send_push_notification(
            title="Masthishq Reminder 🔔",
            body="Notifications are working successfully on this device!"
        )

    # --- Reminder Management ---

    def add_reminder(self, text: str, due_time: str = None) -> dict:
        """Store a new text reminder."""
        self.load_model()
        reminder_id = str(uuid.uuid4())
        embedding = self._encode_text(text)

        payload = {
            "id": reminder_id,
            "text": text,
            "due_time": due_time,
            "created_at": time.time(),
            "status": "pending"
        }

        if self.client:
            from qdrant_client.models import PointStruct
            self.client.upsert(
                collection_name=self.collection_name,
                points=[PointStruct(id=reminder_id, vector=embedding, payload=payload)]
            )
            print(f"✅ Stored reminder '{text}' (ID: {reminder_id})", flush=True)
        else:
            print(f"⚠️ Qdrant unavailable, reminder '{text}' created locally.", flush=True)

        return {"id": reminder_id, "text": text, "status": "stored", "due_time": due_time}

    def add_reminder_with_image(self, text: str, image_url: str = None, due_time: str = None) -> dict:
        """Store a reminder with an optional image."""
        self.load_model()
        reminder_id = str(uuid.uuid4())
        embedding = self._encode_text(text)

        payload = {
            "id": reminder_id,
            "text": text,
            "image_url": image_url,
            "due_time": due_time,
            "created_at": time.time(),
            "status": "pending"
        }

        if self.client:
            from qdrant_client.models import PointStruct
            self.client.upsert(
                collection_name=self.collection_name,
                points=[PointStruct(id=reminder_id, vector=embedding, payload=payload)]
            )
            print(f"✅ Stored reminder with image '{text}' (ID: {reminder_id})", flush=True)

        return {"id": reminder_id, "text": text, "image_url": image_url, "status": "stored", "due_time": due_time}

    def get_reminders(self, query: str = None, top_k: int = 10) -> List[dict]:
        """Fetch pending reminders, ensuring each result includes the reminder ID."""
        self.load_model()
        if not self.client:
            return []

        from qdrant_client.models import Filter, FieldCondition, MatchValue

        if not query:
            try:
                res = self.client.scroll(
                    collection_name=self.collection_name,
                    scroll_filter=Filter(
                        must=[FieldCondition(key="status", match=MatchValue(value="pending"))]
                    ),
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

        embedding = self._encode_text(query)
        try:
            search_result = self.client.query_points(
                collection_name=self.collection_name,
                query=embedding,
                limit=top_k,
                query_filter=Filter(
                    must=[FieldCondition(key="status", match=MatchValue(value="pending"))]
                )
            )
            results = []
            for hit in search_result.points:
                if hit.score > 0.4:
                    item = dict(hit.payload or {})
                    item["id"] = hit.id
                    results.append(item)
            return results
        except Exception as e:
            print(f"DEBUG: get_reminders search note: {e}", flush=True)
            return []

    # --- Background Scheduler ---

    def start_scheduler(self):
        """Start the background reminder checker."""
        self.load_model()
        from apscheduler.schedulers.background import BackgroundScheduler
        scheduler = BackgroundScheduler()
        # Run every 30 seconds for responsive notification checking
        scheduler.add_job(self.check_due_reminders, 'interval', seconds=30)
        scheduler.start()
        print("⏰ Reminder Scheduler Started (every 30s).", flush=True)

    def check_due_reminders(self):
        """Job to check pending reminders and trigger push notifications."""
        try:
            reminders = self.get_reminders(top_k=50)
            now = time.time()

            for r in reminders:
                rid = r.get("id")
                if not rid:
                    continue

                text = r.get("text", "Medicine Reminder")
                image_url = r.get("image_url")

                print(f"🔔 Sending Push Notification for Reminder: {text}", flush=True)
                self.send_push_notification(
                    title="Medicine Reminder",
                    body=text,
                    image_url=image_url
                )

                # Mark as notified in Qdrant
                if self.client:
                    try:
                        self.client.set_payload(
                            collection_name=self.collection_name,
                            payload={"status": "notified"},
                            points=[rid]
                        )
                    except Exception as e:
                        print(f"Warning: Failed to update reminder status: {e}", flush=True)

        except Exception as e:
            print(f"Scheduler Error: {e}", flush=True)

reminder_service = ReminderService()

__all__ = ["ReminderService", "reminder_service"]
