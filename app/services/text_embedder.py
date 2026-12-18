"""
Sentence embeddings for memory search, reminders and the intent router.

The model is set by TEXT_EMBED_MODEL. The default, multilingual-e5-small, puts
English, Hindi and Telugu in one vector space, so a Telugu question finds a fact
a caregiver typed in English. e5 models expect "query: " before a question and
"passage: " before a stored text.

Every stored text vector carries its model name in the payload (embed_model).
When the model changes, migrate_collection() re-encodes the stored texts, so old
and new vectors are never compared.
"""

import json
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional

from app.core.config import settings

EMBED_MODEL_KEY = "embed_model"
BACKUP_DIR = Path("data/text_vector_backups")


@dataclass(frozen=True)
class ModelSpec:
    dim: int
    query_prefix: str = ""
    passage_prefix: str = ""
    # Search results below `floor`, or more than `margin` below the best result,
    # are dropped. e5 scores sit close together (unrelated text still scores
    # ~0.8), so for e5 the margin does the work and the floor only drops noise.
    floor: float = 0.35
    margin: float = 1.0


MODELS: Dict[str, ModelSpec] = {
    "all-MiniLM-L6-v2": ModelSpec(dim=384, floor=0.35),
    "intfloat/multilingual-e5-small": ModelSpec(384, "query: ", "passage: ", floor=0.70, margin=0.08),
    "intfloat/multilingual-e5-base": ModelSpec(768, "query: ", "passage: ", floor=0.70, margin=0.08),
}


class TextEmbedder:
    def __init__(self, name: Optional[str] = None):
        self.name = name or settings.TEXT_EMBED_MODEL
        if self.name not in MODELS:
            raise ValueError(f"Unknown TEXT_EMBED_MODEL {self.name!r}; choose one of {sorted(MODELS)}")
        self.spec = MODELS[self.name]
        self.model = None
        self._lock = threading.Lock()

    @property
    def dim(self) -> int:
        return self.spec.dim

    def load(self):
        with self._lock:
            if self.model is None:
                print(f"DEBUG: Loading text embedding model {self.name}...", flush=True)
                from sentence_transformers import SentenceTransformer
                self.model = SentenceTransformer(self.name)
        return self.model

    def _encode(self, texts: List[str], prefix: str) -> List[List[float]]:
        model = self.load()
        vectors = model.encode([prefix + (t or "") for t in texts], normalize_embeddings=True)
        return [v.tolist() for v in vectors]

    def passages(self, texts: List[str]) -> List[List[float]]:
        """Vectors for texts that are stored and searched."""
        return self._encode(texts, self.spec.passage_prefix) if texts else []

    def passage(self, text: str) -> List[float]:
        return self.passages([text])[0]

    def queries(self, texts: List[str]) -> List[List[float]]:
        """Vectors for questions (and for comparing questions with each other)."""
        return self._encode(texts, self.spec.query_prefix) if texts else []

    def query(self, text: str) -> List[float]:
        return self.queries([text])[0]

    def keep(self, scored: List[dict], key: str = "score") -> List[dict]:
        """Results close enough to the best one, best first."""
        scored = sorted(scored, key=lambda r: r[key], reverse=True)
        if not scored:
            return []
        cutoff = max(self.spec.floor, scored[0][key] - self.spec.margin)
        return [r for r in scored if r[key] >= cutoff]


text_embedder = TextEmbedder()


# --- Moving stored vectors to the current model ---------------------------------

def _collection_dim(client, collection: str) -> Optional[int]:
    try:
        vectors = client.get_collection(collection).config.params.vectors
    except Exception:
        return None
    return getattr(vectors, "size", None)


def _scroll_all(client, collection: str):
    offset = None
    while True:
        points, offset = client.scroll(collection_name=collection, limit=256, offset=offset,
                                       with_payload=True, with_vectors=False)
        yield from points
        if offset is None:
            return


def migrate_collection(client, collection: str, embedder: TextEmbedder = None, batch: int = 64) -> int:
    """
    Re-encode the stored texts of one collection whose vectors came from another
    model. Returns how many points were updated.

    With the same vector size only the vectors and embed_model change, so a
    reminder edited meanwhile keeps its edit. With a new size the collection is
    saved to data/text_vector_backups/ as JSON, recreated and refilled.
    """
    embedder = embedder or text_embedder
    if client is None:
        return 0
    points = list(_scroll_all(client, collection))
    stale = [p for p in points if (p.payload or {}).get(EMBED_MODEL_KEY) != embedder.name]
    dim = _collection_dim(client, collection)
    if not stale and dim in (None, embedder.dim):
        return 0

    from qdrant_client.models import Distance, PointStruct, PointVectors, VectorParams

    if dim is not None and dim != embedder.dim:
        BACKUP_DIR.mkdir(parents=True, exist_ok=True)
        backup = BACKUP_DIR / f"{collection}-{time.strftime('%Y%m%d-%H%M%S')}.json"
        backup.write_text(json.dumps([{"id": str(p.id), "payload": p.payload} for p in points],
                                     ensure_ascii=False), encoding="utf-8")
        print(f"Text vectors: {collection} is {dim}-d, {embedder.name} is {embedder.dim}-d; "
              f"payloads saved to {backup.resolve()}", flush=True)
        client.recreate_collection(collection_name=collection,
                                   vectors_config=VectorParams(size=embedder.dim, distance=Distance.COSINE))
        for i in range(0, len(points), batch):
            chunk = points[i:i + batch]
            vectors = embedder.passages([(p.payload or {}).get("text", "") for p in chunk])
            client.upsert(collection_name=collection, points=[
                PointStruct(id=p.id, vector=v, payload={**(p.payload or {}), EMBED_MODEL_KEY: embedder.name})
                for p, v in zip(chunk, vectors)
            ])
        return len(points)

    for i in range(0, len(stale), batch):
        chunk = stale[i:i + batch]
        vectors = embedder.passages([(p.payload or {}).get("text", "") for p in chunk])
        client.update_vectors(collection_name=collection,
                              points=[PointVectors(id=p.id, vector=v) for p, v in zip(chunk, vectors)])
        client.set_payload(collection_name=collection, payload={EMBED_MODEL_KEY: embedder.name},
                           points=[p.id for p in chunk])
    return len(stale)


__all__ = ["TextEmbedder", "text_embedder", "migrate_collection", "MODELS", "EMBED_MODEL_KEY"]
