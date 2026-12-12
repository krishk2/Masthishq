import uuid
import difflib
import re
import random
from datetime import datetime
from typing import Optional, List, Dict, Any
from app.core.config import settings
from app.db.qdrant import get_qdrant_client, init_qdrant_collections

class MemoryService:
    def __init__(self):
        self.client = None

    def load_model(self):
        if self.client is None:
            self.client = get_qdrant_client()
            if self.client:
                self._ensure_collections()

    def _ensure_collections(self):
        if self.client:
            init_qdrant_collections(self.client)

    def save_session(self, session_id: str, data: dict):
        """Persist session data (context, identity) to Qdrant."""
        self.load_model()
        if not self.client:
            return
        
        from qdrant_client.models import PointStruct
        self.client.upsert(
            collection_name="sessions",
            points=[PointStruct(
                id=session_id,
                vector=[0.0],
                payload=data
            )]
        )

    def get_session(self, session_id: str) -> dict:
        """Retrieve session data."""
        self.load_model()
        if not self.client:
            return {}
        
        try:
            res = self.client.retrieve(
                collection_name="sessions",
                ids=[session_id],
                with_payload=True
            )
            if res:
                return res[0].payload
        except Exception as e:
            print(f"Session read error: {e}", flush=True)
        return {}

    def store_face_memory(self, person_id: str, embedding: list, metadata: dict):
        self.load_model()
        if not self.client:
            raise Exception("Database (Qdrant) not connected. Cannot save memory.")

        point_id = str(uuid.uuid4())
        if "timestamp" not in metadata:
            metadata["timestamp"] = datetime.now().isoformat()
        
        from qdrant_client.models import PointStruct
        try:
            self.client.upsert(
                collection_name="faces",
                points=[PointStruct(id=point_id, vector=embedding, payload={"person_id": person_id, **metadata})],
                wait=True
            )
            return point_id
        except Exception as e:
            print(f"Qdrant Upsert Error: {e}", flush=True)
            raise e

    def store_patient_memory(self, person_id: str, embedding: list, metadata: dict):
        """Store Caregiver-entered Patient info"""
        self.load_model()
        if not self.client:
            raise Exception("Database (Qdrant) not connected. Cannot save patient memory.")

        point_id = str(uuid.uuid4())
        if "timestamp" not in metadata:
            metadata["timestamp"] = datetime.now().isoformat()
        from qdrant_client.models import PointStruct
        
        try:
            self.client.upsert(
                collection_name="patients",
                points=[PointStruct(id=point_id, vector=embedding, payload={"person_id": person_id, **metadata})],
                wait=True
            )
            return point_id
        except Exception as e:
            print(f"Qdrant Upsert Error: {e}", flush=True)
            raise e

    def search_face(self, embedding: list, limit=1):
        self.load_model()
        if not self.client:
            return []

        # Search BOTH faces and patients collections for recognition and merge results
        try:
            res1 = self.client.query_points(collection_name="faces", query=embedding, limit=limit).points
        except Exception:
            res1 = []
            
        try:
            res2 = self.client.query_points(collection_name="patients", query=embedding, limit=limit).points
        except Exception:
            res2 = []
        
        all_res = res1 + res2
        all_res.sort(key=lambda x: x.score, reverse=True)
        return all_res[:limit]

    def store_object_memory(self, object_id: str, embedding: list, metadata: dict):
        self.load_model()
        if not self.client:
            raise Exception("Database (Qdrant) not connected. Cannot save object memory.")

        point_id = str(uuid.uuid4())
        if "timestamp" not in metadata:
            metadata["timestamp"] = datetime.now().isoformat()
        from qdrant_client.models import PointStruct
        
        try:
            self.client.upsert(
                collection_name="objects",
                points=[PointStruct(id=point_id, vector=embedding, payload={"object_id": object_id, **metadata})],
                wait=True
            )
            return point_id
        except Exception as e:
            print(f"Qdrant Upsert Error: {e}", flush=True)
            raise e

    def search_object(self, embedding: list, limit=1):
        self.load_model()
        if not self.client:
            return []
        response = self.client.query_points(
            collection_name="objects",
            query=embedding,
            limit=limit
        )
        return response.points

    def search_by_text(self, text_query: str):
        self.load_model()
        if not self.client:
            return []
        try:
            points = []
            for col in ["faces", "objects", "patients"]:
                try:
                    res = self.client.scroll(collection_name=col, limit=500, with_payload=True, with_vectors=False)
                    points.extend(res[0])
                except Exception:
                    pass
            
            if not points or not text_query:
                return []

            STOP_WORDS = {'who', 'is', 'he', 'she', 'that', 'this', 'do', 'you', 'know', 'tell', 'me', 'about', 'the', 'a', 'an'}

            def clean_text(s: str) -> str:
                if not s:
                    return ''
                s = s.lower().replace('_', ' ').replace('-', ' ')
                s = re.sub(r'[^a-z0-9\s]', ' ', s)
                return ' '.join(s.split())

            raw_query = clean_text(text_query)
            core_words = [w for w in raw_query.split() if w not in STOP_WORDS]
            core_query = ' '.join(core_words) if core_words else raw_query

            scored_candidates = []

            for p in points:
                if not p.payload:
                    continue
                raw_name = p.payload.get("name") or ""
                clean_name = clean_text(raw_name)
                clean_relation = clean_text(p.payload.get("relation") or "")
                clean_notes = clean_text(p.payload.get("notes") or "")

                if not clean_name:
                    continue

                score = 0.0

                # 1. Exact match on clean name
                if core_query == clean_name or raw_query == clean_name:
                    score = 3.0
                # 2. Substring match
                elif len(core_query) >= 3 and (core_query in clean_name or clean_name in core_query):
                    score = 2.5
                else:
                    # 3. Overall sequence similarity
                    full_sim = difflib.SequenceMatcher(None, core_query, clean_name).ratio()
                    
                    # 4. Token-by-token comparison
                    q_tokens = core_query.split()
                    n_tokens = clean_name.split()

                    token_scores = []
                    for qt in q_tokens:
                        best_t = max([difflib.SequenceMatcher(None, qt, nt).ratio() for nt in n_tokens], default=0.0)
                        token_scores.append(best_t)

                    min_token = min(token_scores) if token_scores else 0.0
                    avg_token = sum(token_scores) / len(token_scores) if token_scores else 0.0

                    if min_token < 0.6 and len(q_tokens) > 1:
                        score = 0.0
                    else:
                        calc_score = (full_sim * 1.5) + (avg_token * 1.0)
                        if calc_score >= 1.3:
                            score = calc_score

                # Bonus for relation or notes match
                if clean_relation and (core_query in clean_relation or clean_relation in core_query):
                    score += 0.5
                if clean_notes and core_query in clean_notes:
                    score += 0.3

                if score >= 1.3:
                    scored_candidates.append((score, p))

            if scored_candidates:
                scored_candidates.sort(key=lambda x: (x[0], x[1].payload.get("timestamp", "")), reverse=True)
                top_score, top_p = scored_candidates[0]
                matched_name = top_p.payload.get("name", "Unknown")
                print(f"DEBUG Memory: Best match for '{text_query}' is '{matched_name}' with score {top_score:.2f}", flush=True)
                return [p for score, p in scored_candidates[:5]]

            print(f"DEBUG Memory: No memory match found for '{text_query}'", flush=True)
            return []

        except Exception as e:
            print(f"Fuzzy search error: {e}", flush=True)
            return []

    def get_random_memories(self, limit=5):
        """Fetch random memories for quiz generation."""
        self.load_model()
        if not self.client:
            return []
        all_points = []
        try:
            for col in ["faces", "objects", "patients"]:
                try:
                    res = self.client.scroll(
                        collection_name=col, 
                        limit=100, 
                        with_payload=True, 
                        with_vectors=False
                    )
                    points = res[0]
                    for p in points:
                        if p.payload:
                            p.payload["_source_collection"] = col
                    all_points.extend(points)
                except Exception:
                    pass
            
            if not all_points:
                return []
                
            random.shuffle(all_points)
            return [p.payload for p in all_points[:limit]]
            
        except Exception as e:
            print(f"Random memory fetch error: {e}", flush=True)
            return []

memory_service = MemoryService()

__all__ = ["MemoryService", "memory_service"]
