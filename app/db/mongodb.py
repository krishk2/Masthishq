from typing import List, Optional, Any
from app.core.config import settings

_mongo_client: Optional[Any] = None

async def init_mongodb(document_models: Optional[List[Any]] = None):
    """
    Initialize MongoDB connection and Beanie ODM.
    Supports Beanie 2.x (AsyncMongoClient) and Motor fallback.
    """
    global _mongo_client
    if not settings.MONGO_URI:
        print("⚠️  WARNING: MONGO_URI not found in .env! Database features (Auth, Quiz, Tasks) will fail.", flush=True)
        return None

    if document_models is None:
        from app.models.user import User
        from app.models.memory_quiz import MemoryQuiz
        from app.models.task import Task
        from app.models.care_circle import CareCircle
        document_models = [User, MemoryQuiz, Task, CareCircle]

    from beanie import init_beanie
    print("🍃 Connecting to MongoDB Atlas...", flush=True)

    try:
        # Beanie 2.x uses PyMongo native AsyncMongoClient
        from pymongo import AsyncMongoClient
        _mongo_client = AsyncMongoClient(settings.MONGO_URI)
        try:
            db = _mongo_client.get_default_database()
        except Exception:
            db = _mongo_client.get_database("masthishq")
        await init_beanie(database=db, document_models=document_models)
    except (ImportError, TypeError, AttributeError):
        # Fallback to Motor (Beanie 1.x or legacy Motor environments)
        from motor.motor_asyncio import AsyncIOMotorClient
        from motor.core import AgnosticClient
        if not hasattr(AgnosticClient, "append_metadata"):
            AgnosticClient.append_metadata = lambda self, *args, **kwargs: None
        _mongo_client = AsyncIOMotorClient(settings.MONGO_URI)
        try:
            db = _mongo_client.get_default_database()
        except Exception:
            db = _mongo_client.get_database("masthishq")
        await init_beanie(database=db, document_models=document_models)

    print("✅ MongoDB Connected & Beanie Initialized.", flush=True)
    return _mongo_client

def get_mongodb_client():
    """Retrieve the current MongoDB client instance."""
    return _mongo_client

async def close_mongodb():
    """Close MongoDB connection on application shutdown."""
    global _mongo_client
    if _mongo_client:
        try:
            _mongo_client.close()
            print("🍃 MongoDB connection closed.", flush=True)
        except Exception as e:
            print(f"Error closing MongoDB client: {e}", flush=True)
        finally:
            _mongo_client = None
