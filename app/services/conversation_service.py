from app.services.memory_service import memory_service
import uuid

class ConversationService:
    def __init__(self):
        # Default fallback context
        self.context = {} 
        self.user_identity = {"name": "User", "relation": "Self"} 
        
        # Deterministic Session ID for "Kiosk Mode" (Single User)
        # Using a fixed UUID string for "default"
        self.default_session_uuid = str(uuid.uuid5(uuid.NAMESPACE_DNS, "masthishq_default_session"))
        
        # Attempt minimal load on init (non-blocking if possible, but load_model might block)
        # For simplicity, we rely on chat_endpoint trigger
        self.loaded = False

    def _ensure_loaded(self):
        if not self.loaded:
            try:
                # Load persistent session
                data = memory_service.get_session(self.default_session_uuid)
                if data:
                    self.context = data.get("context", {})
                    self.user_identity = data.get("identity", {"name": "User", "relation": "Self"})
                    print(f"DEBUG: Restored Session from Qdrant: {self.user_identity} | {self.context}")
                self.loaded = True
            except Exception as e:
                print(f"Session Load Error: {e}")

    def _sync(self):
        """Save current state to Qdrant."""
        try:
            payload = {
                "context": self.context,
                "identity": self.user_identity
            }
            memory_service.save_session(self.default_session_uuid, payload)
        except Exception as e:
            print(f"Session Sync Error: {e}")

    def set_user_identity(self, name: str):
        self._ensure_loaded()
        self.user_identity = {"name": name, "relation": "Self"}
        self._sync()

    def get_user_identity(self):
        self._ensure_loaded()
        return self.user_identity

    def update_context(self, person_data: dict):
        self._ensure_loaded()
        self.context = person_data
        self._sync()

    def get_context(self):
        self._ensure_loaded()
        return self.context

    def clear_context(self):
        self.context = {}
        self._sync()

conversation_service = ConversationService()
