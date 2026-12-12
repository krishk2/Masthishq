from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from app.services.auth_service import Scope, get_scope
from app.services.quiz_service import quiz_service

router = APIRouter(tags=["Memory Quiz"])

@router.get("/quiz/daily")
async def get_daily_quiz(scope: Scope = Depends(get_scope)):
    """Generate a daily memory quiz from the memories in the caller's care circle."""
    questions = await quiz_service.generate_daily_quiz(scope.circle_id)
    if not questions:
        raise HTTPException(status_code=404, detail="Not enough memories to generate a quiz yet.")
    return questions

@router.post("/quiz/submit")
async def submit_quiz(data: dict, scope: Scope = Depends(get_scope)):
    """Submit a patient's answer to a memory question."""
    user = scope.user
    data = dict(data)
    # A patient's answers are always recorded as their own.
    if user.role == "patient" or "patient_id" not in data:
        data["patient_id"] = user.email
    result = await quiz_service.submit_quiz(data, user.email, scope.circle_id)
    return result

@router.get("/quiz/stats")
async def get_quiz_stats(patient_id: Optional[str] = None, scope: Scope = Depends(get_scope)):
    """Memory quiz progress for the caller's care circle (optionally one patient in it)."""
    return await quiz_service.get_stats(scope.circle_id, patient_id)
