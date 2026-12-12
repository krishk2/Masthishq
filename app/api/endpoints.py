# Compatibility shim for legacy imports
from app.routers.recognition import router, encode_image_base64

__all__ = ["router", "encode_image_base64"]
