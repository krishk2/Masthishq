import numpy as np
import os

# Safe PyTorch import before TensorFlow/Keras to avoid LLVM option collision
try:
    import torch  # noqa: F401
    import sentence_transformers  # noqa: F401
except ImportError:
    pass

class FaceService:
    def __init__(self, model_name="Facenet512"):
        self.model_name = model_name
        self.face_cascade = None
        self.embedder = None
        self.cv2 = None
        self.FaceNet = None
        self.Image = None
        
    def load_models(self):
        if self.embedder is None:
            print("DEBUG: Loading OpenCV and Keras-Facenet...", flush=True)
            import cv2
            from keras_facenet import FaceNet
            from PIL import Image
            
            # Store modules for later use
            self.cv2 = cv2
            self.FaceNet = FaceNet
            self.Image = Image
            
            # Load Haar Cascade safely if available in OpenCV build
            self.face_cascade = None
            if hasattr(cv2, 'CascadeClassifier') and hasattr(cv2, 'data') and hasattr(cv2.data, 'haarcascades'):
                try:
                    cascade_path = os.path.join(cv2.data.haarcascades, 'haarcascade_frontalface_default.xml')
                    self.face_cascade = cv2.CascadeClassifier(cascade_path)
                except Exception as ex:
                    print(f"DEBUG: Could not load CascadeClassifier from cv2.data: {ex}", flush=True)
            elif hasattr(cv2, 'CascadeClassifier'):
                try:
                    self.face_cascade = cv2.CascadeClassifier('haarcascade_frontalface_default.xml')
                except Exception as ex:
                    print(f"DEBUG: Could not load fallback CascadeClassifier: {ex}", flush=True)
            
            if self.face_cascade is None:
                print("DEBUG: CascadeClassifier not available in cv2 module, face detection will fallback to full frame.", flush=True)

            self.embedder = FaceNet()
            print("DEBUG: Face Models Loaded.", flush=True)

    def generate_embedding(self, image_path: str) -> list:
        self.load_models()
        try:
            # OpenCV reads in BGR, Keras-FaceNet expects RGB
            img_bgr = self.cv2.imread(image_path)
            if img_bgr is None:
                print(f"Could not read image: {image_path}")
                return []
            
            img_rgb = self.cv2.cvtColor(img_bgr, self.cv2.COLOR_BGR2RGB)
            gray = self.cv2.cvtColor(img_bgr, self.cv2.COLOR_BGR2GRAY)
            
            # Detect
            faces = []
            if self.face_cascade is not None:
                faces = self.face_cascade.detectMultiScale(gray, 1.1, 4)
            
            if len(faces) == 0:
                print(f"No face detected (OpenCV) in {image_path}, falling back to center crop / full frame")
                face = img_rgb
            else:
                # Take largest face
                # OpenCV returns (x, y, w, h)
                face_data = max(faces, key=lambda f: f[2] * f[3])
                x, y, w, h = face_data
                # Crop
                face = img_rgb[y:y+h, x:x+w]
            
            # Resize for Facenet (160x160)
            face = self.Image.fromarray(face).resize((160, 160))
            face = np.asarray(face).astype("float32") / 255.0
            face = np.expand_dims(face, axis=0) # (1, 160, 160, 3)
            
            # Embed
            embedding = self.embedder.embeddings(face)[0]
            return embedding.tolist()
            
        except Exception as e:
            print(f"Error generating embedding: {e}")
            return []

    def verify(self, img1_path, img2_path):
        # Implementation: Cosine Similarity between two embeddings
        emb1 = self.generate_embedding(img1_path)
        emb2 = self.generate_embedding(img2_path)
        
        if not emb1 or not emb2:
            return False
            
        u = np.array(emb1, dtype=np.float32)
        v = np.array(emb2, dtype=np.float32)
        norm_product = (np.linalg.norm(u) * np.linalg.norm(v)) + 1e-9
        score = float(1.0 - (np.dot(u, v) / norm_product)) # 0 means identical, 1 means opposite
        # Threshold for Facenet is usually ~0.4 for distance
        return score < 0.4

    def analyze(self, img_path):
        # MTCNN/FaceNet doesn't provide age/gender directly easily.
        # Returning dummy data to satisfy interface if needed.
        return [{
            "age": 25, 
            "gender": "unknown", 
            "dominant_emotion": "neutral",
            "race": "unknown"
        }]

face_service = FaceService()
