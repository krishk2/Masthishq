from fastapi import APIRouter

from app.routers.auth import router as auth_router
from app.routers.chat import router as chat_router
from app.routers.recognition import router as recognition_router
from app.routers.quiz import router as quiz_router
from app.routers.reminders import router as reminders_router
from app.routers.tasks import router as tasks_router
from app.routers.voice import router as voice_router
from app.routers.check import router as check_router

# Central API Router aggregating all domain sub-routers
api_router = APIRouter()

api_router.include_router(recognition_router)
api_router.include_router(reminders_router)
api_router.include_router(chat_router)
api_router.include_router(auth_router)
api_router.include_router(quiz_router)
api_router.include_router(tasks_router)
api_router.include_router(voice_router)
api_router.include_router(check_router)

__all__ = [
    "api_router",
    "auth_router",
    "chat_router",
    "recognition_router",
    "quiz_router",
    "reminders_router",
    "tasks_router",
    "voice_router",
    "check_router",
]
