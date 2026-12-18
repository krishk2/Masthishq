"""
Face detection and face embeddings.

Pipeline (measured on LFW, see docs in the threshold settings in app/core/config.py):
  1. YuNet (OpenCV Zoo, MIT, 233 KB; the same model the browser uses for its
     photo check) finds the faces and 5 landmarks per face.
  2. The largest face is aligned with a 5-point similarity transform to the
     standard face template, at 160x160.
  3. FaceNet (keras-facenet) turns the aligned face into a 512-number embedding.

A photo with no face gives no embedding: the caller says "no face" instead of
comparing the whole picture, which could match anyone.
"""
import os
import threading
from pathlib import Path

import numpy as np

# Safe PyTorch import before TensorFlow/Keras to avoid LLVM option collision
try:
    import torch  # noqa: F401
    import sentence_transformers  # noqa: F401
except ImportError:
    pass

from app.core.config import settings

YUNET_PATH = Path(__file__).resolve().parent.parent / "assets" / "models" / "face_detection_yunet_2023mar.onnx"

# Stored with every face embedding. 1 (or missing): the old Haar crop;
# 2: YuNet + alignment. Embeddings of different versions don't compare well,
# so scripts/reembed_faces.py brings old ones up to date.
EMBED_VERSION = 2

# Standard 5-point face template (eyes, nose tip, mouth corners) for a 112x112
# face, scaled to FaceNet's 160x160 input.
_TEMPLATE = np.array([[38.2946, 51.6963], [73.5318, 51.5014], [56.0252, 71.7366],
                      [41.5493, 92.3655], [70.7299, 92.2041]], np.float32) * (160 / 112)

_MAX_SIDE = 1280  # larger photos are scaled down for detection (faces stay big enough)


def match_band(score: float):
    """'sure', 'maybe' or None for a cosine similarity between two faces."""
    if score >= settings.FACE_MATCH_SURE:
        return "sure"
    if score >= settings.FACE_MATCH_MAYBE:
        return "maybe"
    return None


class FaceService:
    def __init__(self, model_name="Facenet512"):
        self.model_name = model_name
        self.detector = None  # cv2.FaceDetectorYN
        self.face_cascade = None  # fallback only if YuNet can't load
        self.embedder = None
        self.cv2 = None
        self._lock = threading.Lock()  # FaceDetectorYN keeps per-call state

    def load_detector(self):
        """YuNet only (fast, no TensorFlow): enough for detect()."""
        if self.cv2 is not None:
            return
        import cv2
        try:
            self.detector = cv2.FaceDetectorYN.create(str(YUNET_PATH), "", (320, 320), 0.7, 0.3, 5000)
        except Exception as ex:
            print(f"WARNING: YuNet face detector unavailable ({ex}); using the Haar cascade.", flush=True)
            self.detector = None
            try:
                self.face_cascade = cv2.CascadeClassifier(
                    os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml"))
            except Exception as ex2:
                print(f"WARNING: no face detector available: {ex2}", flush=True)
        self.cv2 = cv2

    def load_models(self):
        if self.embedder is not None:
            return
        print("DEBUG: Loading face detector (YuNet) and Keras-Facenet...", flush=True)
        self.load_detector()
        from keras_facenet import FaceNet
        self.embedder = FaceNet()
        print("DEBUG: Face Models Loaded.", flush=True)

    # --- detection --------------------------------------------------------------

    def detect(self, img_bgr) -> np.ndarray:
        """Faces as rows [x, y, w, h, 5 landmark (x, y) pairs, score], largest first."""
        self.load_detector()
        h, w = img_bgr.shape[:2]
        scale = min(1.0, _MAX_SIDE / max(h, w))
        small = img_bgr if scale == 1.0 else self.cv2.resize(img_bgr, (round(w * scale), round(h * scale)))

        if self.detector is not None:
            with self._lock:
                self.detector.setInputSize((small.shape[1], small.shape[0]))
                _, faces = self.detector.detect(small)
            if faces is None or len(faces) == 0:
                return np.zeros((0, 15), np.float32)
            faces = faces.astype(np.float32)
            faces[:, :14] /= scale
        elif self.face_cascade is not None:
            gray = self.cv2.cvtColor(small, self.cv2.COLOR_BGR2GRAY)
            boxes = self.face_cascade.detectMultiScale(gray, 1.1, 4)
            if len(boxes) == 0:
                return np.zeros((0, 15), np.float32)
            faces = np.zeros((len(boxes), 15), np.float32)
            faces[:, :4] = np.asarray(boxes, np.float32) / scale
            faces[:, 4:14] = np.nan  # no landmarks: crop instead of aligning
            faces[:, 14] = 1.0
        else:
            return np.zeros((0, 15), np.float32)

        order = np.argsort(-(faces[:, 2] * faces[:, 3]))
        return faces[order]

    def _face_crop(self, img_rgb, face) -> np.ndarray:
        """160x160 RGB face, aligned on its landmarks when there are some."""
        cv2 = self.cv2
        points = face[4:14].reshape(5, 2)
        if not np.isnan(points).any():
            matrix, _ = cv2.estimateAffinePartial2D(points, _TEMPLATE, method=cv2.LMEDS)
            if matrix is not None:
                return cv2.warpAffine(img_rgb, matrix, (160, 160))  # as measured
        x, y, w, h = [int(round(v)) for v in face[:4]]
        x, y = max(0, x), max(0, y)
        return cv2.resize(img_rgb[y:y + h, x:x + w], (160, 160))

    # --- embeddings -------------------------------------------------------------

    def analyze_image(self, img_bgr) -> dict:
        """{'faces': n, 'embedding': [...] or []} for the largest face in a BGR image."""
        faces = self.detect(img_bgr)
        if len(faces) == 0:
            return {"faces": 0, "embedding": []}
        self.load_models()
        img_rgb = self.cv2.cvtColor(img_bgr, self.cv2.COLOR_BGR2RGB)
        crop = self._face_crop(img_rgb, faces[0])
        # Same as keras-facenet's embeddings() (per-face standardisation), but a
        # direct model call: predict() adds overhead and a progress bar per photo.
        batch = np.float32([self.embedder._normalize(crop)])
        vector = np.asarray(self.embedder.model(batch, training=False))[0]
        vector = vector / (np.linalg.norm(vector) + 1e-9)
        return {"faces": int(len(faces)), "embedding": vector.astype(np.float32).tolist()}

    def analyze_photo(self, image_path: str) -> dict:
        """analyze_image for a file; 'faces' is -1 when the file isn't a readable picture."""
        self.load_detector()
        img_bgr = self.cv2.imread(str(image_path))
        if img_bgr is None:
            print(f"Could not read image: {image_path}", flush=True)
            return {"faces": -1, "embedding": []}
        try:
            return self.analyze_image(img_bgr)
        except Exception as e:
            print(f"Error generating embedding: {e}", flush=True)
            return {"faces": 0, "embedding": []}

    def generate_embedding(self, image_path: str) -> list:
        """Embedding of the largest face in the photo, or [] if it has no face."""
        return self.analyze_photo(image_path)["embedding"]

    def verify(self, img1_path, img2_path) -> bool:
        """True when both photos show a face and the faces match with certainty."""
        emb1 = self.generate_embedding(img1_path)
        emb2 = self.generate_embedding(img2_path)
        if not emb1 or not emb2:
            return False
        return match_band(float(np.dot(emb1, emb2))) == "sure"

    def analyze(self, img_path):
        # FaceNet doesn't estimate age or gender; kept for the old interface.
        return [{
            "age": 25,
            "gender": "unknown",
            "dominant_emotion": "neutral",
            "race": "unknown"
        }]


face_service = FaceService()
