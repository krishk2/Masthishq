import os, sys
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from app.services.memory_service import memory_service
from app.db.qdrant import circle_filter
from scripts._circle import circle_from_cli
from app.services.semantic_memory import semantic_memory
import time

def migrate(circle_id: str):
    print("--- Migrating existing memories to Vector Space ---")
    
    # 1. Fetch all faces
    res = memory_service.client.scroll(
        collection_name="faces",
        scroll_filter=circle_filter(circle_id),
        limit=1000,
        with_payload=True
    )
    points = res[0]
    print(f"Found {len(points)} existing face records.")
    
    for p in points:
        payload = p.payload
        if not payload: continue
        
        name = payload.get("name")
        if not name: continue
        
        print(f"Vectorizing {name}...")
        semantic_memory.learn_person(payload, circle_id=circle_id)
        
    print("--- Migration Complete ---")

if __name__ == "__main__":
    migrate(circle_from_cli("Index one care circle's faces into semantic memory"))
