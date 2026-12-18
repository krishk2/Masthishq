import time
from typing import Optional
from pathlib import Path
from app.core.config import settings

_qdrant_client: Optional[object] = None

def get_qdrant_client(retries: int = 2, retry_delay: int = 1):
    """
    Get or initialize the singleton QdrantClient instance.
    If server mode is configured but unreachable, automatically falls back to local embedded storage.
    """
    global _qdrant_client
    if _qdrant_client is not None:
        return _qdrant_client

    from qdrant_client import QdrantClient

    if settings.QDRANT_MODE == "local":
        print(f"DEBUG: Initializing Local Qdrant at '{settings.QDRANT_PATH}'...", flush=True)
        try:
            Path(settings.QDRANT_PATH).mkdir(parents=True, exist_ok=True)
            _qdrant_client = QdrantClient(path=settings.QDRANT_PATH)
            init_qdrant_collections(_qdrant_client)
            print("DEBUG: Local Qdrant initialized successfully.", flush=True)
            return _qdrant_client
        except Exception as e:
            print(f"ERROR: Local Qdrant initialization failed: {e}", flush=True)
            return None

    # Server mode with retries
    print("DEBUG: Connecting to Qdrant Server...", flush=True)
    server_connected = False
    for attempt in range(retries):
        try:
            client = QdrantClient(
                url=settings.get_qdrant_url(),
                api_key=settings.QDRANT_API_KEY,
                check_compatibility=False
            )
            client.get_collections()
            print("DEBUG: Qdrant Server connected successfully.", flush=True)
            _qdrant_client = client
            init_qdrant_collections(_qdrant_client)
            server_connected = True
            return _qdrant_client
        except Exception as e:
            print(f"DEBUG: Qdrant Server Attempt {attempt + 1} failed: {e}", flush=True)
            if attempt < retries - 1:
                time.sleep(retry_delay)

    if not server_connected:
        print("⚠️ Qdrant server unreachable. Falling back to local embedded Qdrant storage...", flush=True)
        try:
            Path(settings.QDRANT_PATH).mkdir(parents=True, exist_ok=True)
            _qdrant_client = QdrantClient(path=settings.QDRANT_PATH)
            init_qdrant_collections(_qdrant_client)
            print("✅ Embedded Qdrant initialized successfully.", flush=True)
            return _qdrant_client
        except Exception as fallback_err:
            print(f"ERROR: Embedded Qdrant fallback failed: {fallback_err}", flush=True)
            return None

    return None

def init_qdrant_collections(client):
    """
    Ensure all required Qdrant collections exist with appropriate vector dimensions and distance metrics.
    """
    if client is None:
        return

    from qdrant_client.models import VectorParams, Distance
    from app.services.text_embedder import text_embedder

    collections_config = {
        "faces": VectorParams(size=512, distance=Distance.COSINE),
        "patients": VectorParams(size=512, distance=Distance.COSINE),
        "objects": VectorParams(size=1280, distance=Distance.COSINE),
        "sessions": VectorParams(size=1, distance=Distance.COSINE),
        "text_knowledge": VectorParams(size=text_embedder.dim, distance=Distance.COSINE),
        "reminders": VectorParams(size=text_embedder.dim, distance=Distance.COSINE),
        "push_subscriptions": VectorParams(size=1, distance=Distance.COSINE)
    }

    for col_name, vec_config in collections_config.items():
        try:
            client.get_collection(col_name)
        except Exception:
            try:
                client.recreate_collection(
                    collection_name=col_name,
                    vectors_config=vec_config
                )
                print(f"DEBUG: Initialized Qdrant collection '{col_name}'", flush=True)
            except Exception as e:
                print(f"DEBUG: Could not initialize collection '{col_name}': {e}", flush=True)

        # Every read is filtered by circle_id (and a few by other fields), so
        # index them on Qdrant server; embedded/local mode ignores indexes.
        if settings.QDRANT_MODE != "local":
            for field in [CIRCLE_KEY, *EXTRA_KEYWORD_INDEXES.get(col_name, [])]:
                try:
                    client.create_payload_index(
                        collection_name=col_name,
                        field_name=field,
                        field_schema="keyword"
                    )
                except Exception as e:
                    print(f"DEBUG: index note for '{col_name}.{field}': {e}", flush=True)


CIRCLE_KEY = "circle_id"

# Other payload fields used in filters, per collection.
EXTRA_KEYWORD_INDEXES = {
    "text_knowledge": ["name", "type", "user_id"],
    "reminders": ["status"],
}


def require_circle(circle_id: Optional[str]) -> str:
    """Refuse to touch stored data without a care circle, so no query can run unscoped."""
    if not circle_id or not isinstance(circle_id, str):
        raise ValueError("circle_id is required for every data access")
    return circle_id


def circle_filter(circle_id: str, *conditions):
    """Qdrant filter restricting results to one care circle, plus any extra conditions."""
    from qdrant_client.models import Filter, FieldCondition, MatchValue
    return Filter(must=[
        FieldCondition(key=CIRCLE_KEY, match=MatchValue(value=require_circle(circle_id))),
        *conditions,
    ])

def close_qdrant():
    """Close Qdrant client connection if applicable."""
    global _qdrant_client
    if _qdrant_client is not None:
        try:
            if hasattr(_qdrant_client, "close"):
                _qdrant_client.close()
        except Exception as e:
            print(f"Error closing Qdrant client: {e}", flush=True)
        finally:
            _qdrant_client = None
