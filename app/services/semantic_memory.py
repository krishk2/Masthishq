import threading
import uuid
from typing import Optional, List, Dict, Any, Iterable
from app.core.config import settings
from app.db.qdrant import get_qdrant_client, circle_filter, require_circle, CIRCLE_KEY
from app.services import text_match
from app.services.text_embedder import EMBED_MODEL_KEY, migrate_collection, text_embedder

# Collections whose vectors are sentence embeddings of their payload "text".
TEXT_COLLECTIONS = ("text_knowledge", "reminders")


def tokenize_for_bm25(text: str, extra: Iterable[str] = ()) -> List[str]:
    """Tokens for BM25 in English, Hindi and Telugu: words, sound keys and glossary concepts."""
    return text_match.tokenize(text, extra)


class SemanticMemoryService:
    def __init__(self):
        self.embedder = text_embedder
        self.client = None
        self.collection_name = "text_knowledge"
        self._load_lock = threading.Lock()
        self._migrated = False

    def load_model(self):
        with self._load_lock:
            self.embedder.load()
            if self.client is None:
                self.client = get_qdrant_client()
                if self.client:
                    self._ensure_collection()
            if self.client and not self._migrated:
                self._migrated = True
                self._migrate_vectors()

    def _migrate_vectors(self):
        """Re-encode stored texts embedded by another model, so search never mixes models."""
        for collection in TEXT_COLLECTIONS:
            try:
                n = migrate_collection(self.client, collection, self.embedder)
                if n:
                    print(f"Text vectors: re-encoded {n} point(s) in '{collection}' with {self.embedder.name}", flush=True)
            except Exception as e:
                print(f"WARNING: could not re-encode '{collection}' with {self.embedder.name}: {e}", flush=True)

    def _ensure_collection(self):
        from qdrant_client.models import VectorParams, Distance
        try:
            self.client.get_collection(self.collection_name)
        except Exception:
            self.client.recreate_collection(
                collection_name=self.collection_name,
                vectors_config=VectorParams(size=self.embedder.dim, distance=Distance.COSINE)
            )
        
        # Ensure Payload Index for filtering by name (only needed on Qdrant Server mode)
        if getattr(settings, "QDRANT_MODE", "local") != "local":
            try:
                self.client.create_payload_index(
                    collection_name=self.collection_name,
                    field_name="name",
                    field_schema="keyword"
                )
            except Exception as e:
                print(f"Index creation note: {e}", flush=True)

    def learn_person(self, person_data: dict, circle_id: str):
        require_circle(circle_id)
        self.load_model()
        from qdrant_client.models import PointStruct

        name = person_data.get("name")
        relation = person_data.get("relation", "Unspecified")
        notes = person_data.get("notes", "")
        
        texts = [
            f"{name} is my {relation}.",
            f"Notes about {name}: {notes}"
        ]
        
        texts = [t for t in texts if t.strip()]
        points = [
            PointStruct(
                id=str(uuid.uuid4()),
                vector=embedding,
                payload={
                    "text": txt,
                    "name": name,
                    "relation": relation,
                    "type": "person_bio",
                    EMBED_MODEL_KEY: self.embedder.name,
                    CIRCLE_KEY: circle_id
                }
            )
            for txt, embedding in zip(texts, self.embedder.passages(texts))
        ]

        if self.client:
            self.client.upsert(
                collection_name=self.collection_name,
                points=points
            )
            print(f"Learned {len(points)} semantic facts about {name}", flush=True)
        else:
            print("ERROR: Qdrant client offline. Cannot save memory.", flush=True)

    def search_dense(self, query: str, circle_id: str, context_name: str = None, limit: int = 10,
                     score_threshold: Optional[float] = None) -> List[Dict[str, Any]]:
        """
        Dense semantic vector search (one care circle only). Without score_threshold,
        results are kept by the model's own floor and margin below the best result.
        """
        self.load_model()
        from qdrant_client.models import FieldCondition, MatchValue

        if not self.client:
            return []

        embedding = self.embedder.query(query)

        circle_only = circle_filter(circle_id)
        query_filter = circle_only
        if context_name:
            query_filter = circle_filter(
                circle_id,
                FieldCondition(key="name", match=MatchValue(value=context_name))
            )

        res = self.client.query_points(
            collection_name=self.collection_name,
            query=embedding,
            query_filter=query_filter,
            limit=limit
        )

        # If the name filter found nothing, widen to the whole circle (never beyond it)
        if not res.points and context_name:
            res = self.client.query_points(
                collection_name=self.collection_name,
                query=embedding,
                query_filter=circle_only,
                limit=limit
            )

        dense_results = [
            {"id": str(pt.id), "score": getattr(pt, "score", 0.0), "payload": pt.payload}
            for pt in res.points
        ]
        if score_threshold is not None:
            return [r for r in dense_results if r["score"] >= score_threshold]
        return self.embedder.keep(dense_results)

    def search_bm25(self, query: str, circle_id: str, context_name: str = None, limit: int = 10) -> List[Dict[str, Any]]:
        """Sparse lexical keyword search using Okapi BM25 (one care circle only)."""
        require_circle(circle_id)
        self.load_model()
        if not self.client:
            return []

        try:
            from rank_bm25 import BM25Okapi
        except ImportError:
            print("WARNING: rank-bm25 not installed. Skipping BM25 search.", flush=True)
            return []

        # Scroll all knowledge points
        try:
            res = self.client.scroll(
                collection_name=self.collection_name,
                scroll_filter=circle_filter(circle_id),
                limit=500,
                with_payload=True,
                with_vectors=False
            )
            points = res[0] if res else []
        except Exception as e:
            print(f"BM25 Scroll Error: {e}", flush=True)
            return []

        if not points:
            return []

        # Filter by context_name if requested
        candidate_points = points
        if context_name:
            filtered = [p for p in points if p.payload and p.payload.get("name") == context_name]
            if filtered:
                candidate_points = filtered

        # Tokenize corpus
        corpus_tokens = []
        point_map = []
        for p in candidate_points:
            if not p.payload:
                continue
            text = p.payload.get("text", "")
            name = p.payload.get("name", "")
            relation = p.payload.get("relation", "")
            # Name and relation give BM25 full lexical context
            tokens = tokenize_for_bm25(text, (name or "", relation or ""))
            if tokens:
                corpus_tokens.append(tokens)
                point_map.append(p)

        if not corpus_tokens:
            return []

        query_tokens = tokenize_for_bm25(query)
        if not query_tokens:
            return []

        bm25 = BM25Okapi(corpus_tokens)
        scores = bm25.get_scores(query_tokens)

        bm25_results = []
        for idx, score in enumerate(scores):
            if score > 0.0:
                pt = point_map[idx]
                bm25_results.append({
                    "id": str(pt.id),
                    "score": float(score),
                    "payload": pt.payload
                })

        bm25_results.sort(key=lambda x: x["score"], reverse=True)
        return bm25_results[:limit]

    def search_hybrid(
        self,
        query: str,
        circle_id: str,
        context_name: str = None,
        limit: int = 3,
        score_threshold: Optional[float] = None,
        dense_weight: float = 1.0,
        bm25_weight: float = 1.0,
        rrf_k: int = 60
    ) -> List[Dict[str, Any]]:
        """
        Hybrid Vector Search combining:
        1. Dense semantic embeddings (TEXT_EMBED_MODEL, multilingual)
        2. Sparse lexical BM25 over English, Hindi and Telugu tokens
        Ranked via Reciprocal Rank Fusion (RRF).
        """
        self.load_model()
        if not self.client:
            print("ERROR: Qdrant client offline.", flush=True)
            return []

        print(f"DEBUG: Running Hybrid (Dense + BM25) Search for '{query}'...", flush=True)

        dense_candidates = self.search_dense(query, circle_id, context_name=context_name, limit=limit * 3, score_threshold=score_threshold)
        bm25_candidates = self.search_bm25(query, circle_id, context_name=context_name, limit=limit * 3)

        doc_payloads = {}
        rrf_scores = {}
        doc_details = {}

        # 1. Score Dense Candidates in RRF
        for rank, item in enumerate(dense_candidates):
            doc_id = item["id"]
            doc_payloads[doc_id] = item["payload"]
            score = dense_weight / (rrf_k + rank + 1)
            rrf_scores[doc_id] = rrf_scores.get(doc_id, 0.0) + score
            doc_details.setdefault(doc_id, {})["dense_rank"] = rank + 1
            doc_details[doc_id]["dense_score"] = item["score"]

        # 2. Score BM25 Candidates in RRF
        for rank, item in enumerate(bm25_candidates):
            doc_id = item["id"]
            doc_payloads[doc_id] = item["payload"]
            score = bm25_weight / (rrf_k + rank + 1)
            rrf_scores[doc_id] = rrf_scores.get(doc_id, 0.0) + score
            doc_details.setdefault(doc_id, {})["bm25_rank"] = rank + 1
            doc_details[doc_id]["bm25_score"] = item["score"]

        # 3. Sort by fused RRF score
        sorted_docs = sorted(rrf_scores.items(), key=lambda x: x[1], reverse=True)

        matches = []
        for doc_id, rrf_score in sorted_docs[:limit]:
            info = doc_details.get(doc_id, {})
            payload = doc_payloads[doc_id]
            d_score = info.get("dense_score", 0.0)
            b_score = info.get("bm25_score", 0.0)
            print(f"DEBUG Hybrid match: RRF={rrf_score:.4f} (dense={d_score:.3f}, bm25={b_score:.3f}) -> {payload.get('text')}", flush=True)
            matches.append(payload)

        print(f"DEBUG: Hybrid search returned {len(matches)} point(s) for '{query}'", flush=True)
        return matches

    def search_knowledge(self, query: str, circle_id: str, context_name: str = None, limit=3, score_threshold=None):
        """Unified interface for knowledge search utilizing hybrid dense + BM25 retrieval."""
        return self.search_hybrid(
            query=query,
            circle_id=circle_id,
            context_name=context_name,
            limit=limit,
            score_threshold=score_threshold
        )

    def replace_profile_facts(self, facts: List[str], name: str, user_id: str, circle_id: str):
        """Store a user's profile facts, replacing the ones saved at their last profile update."""
        require_circle(circle_id)
        self.load_model()
        if not self.client:
            return
        from qdrant_client.models import PointStruct, FieldCondition, MatchValue, FilterSelector
        self.client.delete(
            collection_name=self.collection_name,
            points_selector=FilterSelector(filter=circle_filter(
                circle_id,
                FieldCondition(key="type", match=MatchValue(value="patient_profile")),
                FieldCondition(key="user_id", match=MatchValue(value=user_id)),
            )),
        )
        points = [
            PointStruct(
                id=str(uuid.uuid4()),
                vector=vector,
                payload={"text": fact, "name": name, "type": "patient_profile",
                         "user_id": user_id, EMBED_MODEL_KEY: self.embedder.name, CIRCLE_KEY: circle_id},
            )
            for fact, vector in zip(facts, self.embedder.passages(facts))
        ]
        if points:
            self.client.upsert(collection_name=self.collection_name, points=points)

semantic_memory = SemanticMemoryService()

__all__ = ["SemanticMemoryService", "semantic_memory", "tokenize_for_bm25"]
