"""
Semantic NLP Router for Masthishq
Uses SentenceTransformers ('all-MiniLM-L6-v2') to classify patient queries
via fast cosine similarity against semantic intent clusters (~1-2ms on CPU).
"""

import numpy as np
from typing import Dict, Tuple, List, Optional
from app.services.semantic_memory import semantic_memory

INTENT_CLUSTERS = {
    "SCENE_VLM": [
        "What is in front of me?",
        "What am I holding right now?",
        "What is this object on the table?",
        "Can you describe what you see?",
        "What color is this item?",
        "What is in this room?",
        "Look at this thing and tell me what it is.",
        "Read what is on this bottle.",
    ],
    "IDENTIFY_PERSON": [
        "Who is this person?",
        "Who is standing in front of me?",
        "Who is that lady over there?",
        "Who is that man?",
        "Do I know who this is?",
        "Who is walking towards me?",
        "Who is he?",
        "Who is she?",
    ],
    "FIND_OBJECT": [
        "Where did I put my pills?",
        "Where are my glasses or spectacles?",
        "Where did I leave my keys?",
        "Have you seen my wallet?",
        "Where is my medicine box?",
        "Help me find my phone.",
        "Where did I leave my book?",
    ],
    "SEARCH_KNOWLEDGE": [
        "When was I born?",
        "Where do I live?",
        "Tell me about my daughter or son.",
        "What was my job or career?",
        "Tell me about my home.",
        "Who are my grandchildren?",
        "What is my address?",
    ],
    "SET_REMINDER": [
        "Remind me to take my pills at 5pm.",
        "Set a reminder for my medicine.",
        "Don't let me forget to call Sarah.",
        "Add a reminder for lunch.",
        "Please remind me tomorrow morning.",
    ],
    "GET_REMINDERS": [
        "What are my reminders for today?",
        "Do I have any tasks or medicine to take?",
        "What should I do next?",
        "Show my schedule for today.",
    ],
    "CHAT": [
        "Hello, how are you today?",
        "Thank you for being here with me.",
        "I feel a bit confused right now.",
        "Good morning.",
        "Good evening, my friend.",
        "Tell me something nice.",
    ],
}

class SemanticNLPRouter:
    def __init__(self):
        self.centroids: Dict[str, np.ndarray] = {}
        self._is_initialized = False

    def load_model(self):
        """Precompute normalized centroids for each intent cluster."""
        if self._is_initialized:
            return

        semantic_memory.load_model()
        encoder = semantic_memory.encoder
        if not encoder:
            return

        for intent, phrases in INTENT_CLUSTERS.items():
            vectors = encoder.encode(phrases, normalize_embeddings=True)
            centroid = np.mean(vectors, axis=0)
            norm = np.linalg.norm(centroid)
            if norm > 0:
                centroid /= norm
            self.centroids[intent] = centroid

        self._is_initialized = True
        print(f"✅ Semantic NLP Router ready ({len(self.centroids)} intent clusters).", flush=True)

    def classify_intent(self, query: str) -> Tuple[str, float, Dict[str, float]]:
        """
        Classify patient query into the closest semantic intent.
        Returns: (best_intent, confidence_score, all_scores)
        """
        if not self._is_initialized:
            self.load_model()

        encoder = semantic_memory.encoder
        if not encoder or not self.centroids:
            return "CHAT", 0.5, {}

        # Vectorize query
        query_vec = encoder.encode([query.strip()], normalize_embeddings=True)[0]

        scores: Dict[str, float] = {}
        for intent, centroid in self.centroids.items():
            sim = float(np.dot(query_vec, centroid))
            scores[intent] = round(sim, 3)

        best_intent = max(scores, key=scores.get)
        confidence = scores[best_intent]

        return best_intent, confidence, scores

nlp_router = SemanticNLPRouter()
__all__ = ["SemanticNLPRouter", "nlp_router", "INTENT_CLUSTERS"]
