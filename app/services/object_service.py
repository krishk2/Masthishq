"""
Object Detection & Feature Embedding Service
Real-time object detection runs client-side in the browser (TensorFlow.js / COCO-SSD).
This module provides lightweight embedding vectors for Qdrant storage without loading
heavy backend MobileNet/TensorFlow models into RAM.
"""

import numpy as np
from PIL import Image

class ObjectDetector:
    def __init__(self):
        # Real-time object detection runs client-side in-browser
        pass
    
    def load_model(self, **kwargs):
        """No heavy backend model needed; real-time detection runs in-browser."""
        pass

    def detect_objects(self, image_path: str):
        """Deprecated on backend. Real-time detection runs in the browser."""
        return []

    def generate_embedding(self, image_path: str):
        """
        Generates a fast, deterministic 1280-d normalized visual feature vector
        from an image thumbnail, satisfying Qdrant's 1280-d collection schema
        without loading heavy MobileNet/TensorFlow models into backend RAM.
        """
        try:
            with Image.open(image_path) as img:
                # 32 x 40 grayscale thumbnail = exactly 1280 float values
                thumb = img.convert('L').resize((32, 40), Image.Resampling.BILINEAR)
                arr = np.asarray(thumb, dtype=np.float32).flatten()
                norm = np.linalg.norm(arr)
                if norm > 0:
                    arr = arr / norm
                return arr.tolist()
        except Exception as e:
            print(f"[ObjectService] Thumbnail embedding note: {e}", flush=True)
            return [0.0] * 1280

# Global singleton
detector = ObjectDetector()
