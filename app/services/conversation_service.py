from datetime import datetime
from typing import List, Optional

from app.services.memory_service import memory_service

# Messages kept per user for context and caregiver task suggestions.
MAX_HISTORY = 40

# Voice samples are large and stay with the enrolled person; the photo
# thumbnail is kept so follow-up questions can still show it.
_HEAVY_KEYS = {"audio_base64"}


class ConversationService:
    """
    One conversation session per signed-in user, stored in Qdrant and tagged
    with the user's care circle. Nothing is held in process memory, so users
    never see each other's context and restarts lose nothing.
    """

    def _load(self, user_id: str, circle_id: str) -> dict:
        return memory_service.get_session(user_id, circle_id) or {}

    def _save(self, user_id: str, circle_id: str, session: dict):
        try:
            memory_service.save_session(user_id, circle_id, {
                "context": session.get("context") or {},
                "identity": session.get("identity") or {},
                "history": (session.get("history") or [])[-MAX_HISTORY:],
            })
        except Exception as e:
            print(f"Session Sync Error: {e}", flush=True)

    def get_context(self, user_id: str, circle_id: str) -> dict:
        return self._load(user_id, circle_id).get("context") or {}

    def update_context(self, user_id: str, circle_id: str, person_data: dict):
        session = self._load(user_id, circle_id)
        session["context"] = {k: v for k, v in (person_data or {}).items() if k not in _HEAVY_KEYS}
        self._save(user_id, circle_id, session)

    def clear_context(self, user_id: str, circle_id: str):
        session = self._load(user_id, circle_id)
        session["context"] = {}
        self._save(user_id, circle_id, session)

    def get_user_identity(self, user_id: str, circle_id: str, default_name: str = "friend") -> dict:
        identity = self._load(user_id, circle_id).get("identity") or {}
        if not identity.get("name"):
            identity = {"name": default_name, "relation": "Self"}
        return identity

    def set_user_identity(self, user_id: str, circle_id: str, name: str):
        session = self._load(user_id, circle_id)
        session["identity"] = {"name": name, "relation": "Self"}
        self._save(user_id, circle_id, session)

    def append_exchange(self, user_id: str, circle_id: str, user_text: str, reply_text: Optional[str]):
        """Record one user message and the assistant's reply."""
        session = self._load(user_id, circle_id)
        history: List[dict] = session.get("history") or []
        now = datetime.now().isoformat()
        history.append({"role": "user", "content": user_text, "timestamp": now})
        if reply_text:
            history.append({"role": "assistant", "content": reply_text, "timestamp": now})
        session["history"] = history
        self._save(user_id, circle_id, session)

    def get_circle_history(self, circle_id: str, limit: int = 20) -> List[dict]:
        """Recent messages from every member of a care circle, oldest first."""
        messages: List[dict] = []
        for session in memory_service.get_circle_sessions(circle_id):
            messages.extend(session.get("history") or [])
        messages.sort(key=lambda m: m.get("timestamp", ""))
        return messages[-limit:]


conversation_service = ConversationService()
