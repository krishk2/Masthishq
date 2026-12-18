import asyncio
import os
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2" # Suppress TF Info/Warnings
os.environ["TF_ENABLE_ONEDNN_OPTS"] = "0"

# CRITICAL: Import torch & sentence_transformers before TensorFlow/Keras
# to prevent the LLVM CommandLine duplicate option symbol collision:
# "CommandLine Error: Option 'bitcode-mdindex-threshold' registered more than once!"
try:
    import torch  # noqa: F401
    import sentence_transformers  # noqa: F401
except ImportError:
    pass

import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, FileResponse

from app.core.config import settings
from app.db import init_db, close_db
from app.routers import api_router
from app.services.semantic_memory import semantic_memory
from app.services.nlp_router import nlp_router
from app.services.reminder_service import reminder_service
from app.services.face_service import face_service
from app.services.memory_service import memory_service

def warmup_services():
    """Warm up heavy AI models and scheduler in a background thread."""
    print("🔥 Warming up AI models in background...", flush=True)
    # Each step is separate: one model failing to load must not stop the others,
    # and above all must not stop the reminder scheduler (reminders would then
    # silently never fire). Torch-based models load before TensorFlow/Keras to
    # avoid the LLVM option collision.
    steps = [
        ("semantic memory", semantic_memory.load_model),
        ("intent router", nlp_router.load_model),
        ("reminder store", reminder_service.load_model),
        ("push keys", reminder_service.ensure_vapid_keys),
        ("reminder scheduler", reminder_service.start_scheduler),
        ("face recognition", face_service.load_models),
        ("memory service", memory_service.load_model),
    ]
    failed = []
    for label, step in steps:
        try:
            step()
        except Exception as e:
            failed.append(label)
            print(f"❌ Warmup: {label} failed: {e}", flush=True)
    print("✅ AI Models Ready" if not failed else f"⚠️ Warmup finished; failed: {', '.join(failed)}", flush=True)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Database Initialization (MongoDB + Qdrant)
    await init_db()
    if settings.DEMO_ACCOUNTS:
        from app.db.mongodb import get_mongodb_client
        from app.services.auth_service import ensure_demo_accounts
        if get_mongodb_client():
            try:
                await ensure_demo_accounts()
            except Exception as e:
                print(f"⚠️ Could not prepare demo accounts: {e}", flush=True)

    # Sample families ("Try it with a sample family") are deleted after 24 hours.
    cleanup = None
    from app.db.mongodb import get_mongodb_client as _mongo
    if _mongo():
        from app.services.sample_family import run_sample_cleanup_forever
        cleanup = asyncio.create_task(run_sample_cleanup_forever())

    # 2. Startup: Background warmup for AI models
    thread = threading.Thread(target=warmup_services, daemon=True)
    thread.start()
    
    yield
    
    # 3. Shutdown: Cleanly close DB connections
    if cleanup:
        cleanup.cancel()
    await close_db()

# Application Factory / Instance
app = FastAPI(
    title=settings.PROJECT_NAME,
    openapi_url=f"{settings.API_V1_STR}/openapi.json",
    lifespan=lifespan
)

# CORS Configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_origin_regex=r"^https?://.*",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Static files mount
static_dir = Path("static")
if static_dir.exists():
    app.mount("/static", StaticFiles(directory="static", html=True), name="static")

# Mount Domain Routers via Central Router
app.include_router(api_router, prefix=settings.API_V1_STR)

# --- Frontend Serving (Production / SPA) ---
dist_dir = Path("frontend/dist")
if dist_dir.exists():
    app.mount("/assets", StaticFiles(directory="frontend/dist/assets"), name="assets")
    
    dist_root = dist_dir.resolve()

    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        if full_path.startswith("api"):
            return {"error": "Not Found"}

        # Serve only real files inside frontend/dist. Without the containment
        # check, "/..%2F..%2F.env" would read files elsewhere on the server.
        target_file = (dist_root / full_path).resolve()
        if "." in full_path and target_file.is_file() and target_file.is_relative_to(dist_root):
            return FileResponse(str(target_file))

        return FileResponse("frontend/dist/index.html")

@app.get("/")
def root():
    if Path("frontend/dist/index.html").exists():
        return FileResponse("frontend/dist/index.html")
    return {"message": "Memory for the Forgotten API is running (Dev Mode)"}

@app.get("/report", response_class=HTMLResponse)
async def get_report_page():
    report_file = Path("app/templates/report.html")
    if report_file.exists():
        return HTMLResponse(content=report_file.read_text(encoding="utf-8"))
    return HTMLResponse(content="<h1>Report template not found</h1>", status_code=404)
