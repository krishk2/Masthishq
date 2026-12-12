from app.db.mongodb import init_mongodb, get_mongodb_client, close_mongodb
from app.db.qdrant import get_qdrant_client, init_qdrant_collections, close_qdrant

async def init_db(document_models=None):
    """
    Initialize all database connections:
    - MongoDB + Beanie ODM for documents (Users, Quizzes, Tasks)
    - Qdrant Vector Search Engine for embeddings & context
    """
    # 1. MongoDB
    await init_mongodb(document_models=document_models)
    
    # 2. Qdrant (Non-blocking check/init)
    get_qdrant_client()

async def close_db():
    """Cleanly close all database connections on shutdown."""
    await close_mongodb()
    close_qdrant()

__all__ = [
    "init_db",
    "close_db",
    "init_mongodb",
    "get_mongodb_client",
    "close_mongodb",
    "get_qdrant_client",
    "init_qdrant_collections",
    "close_qdrant"
]
