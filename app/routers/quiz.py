from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from app.services.auth_service import get_current_user
from app.models.user import User
from app.services.quiz_service import quiz_service

router = APIRouter(tags=["Memory Quiz"])

@router.get("/quiz/daily")
async def get_daily_quiz(current_user: User = Depends(get_current_user)):
    """Generate a daily memory quiz for the patient."""
    questions = await quiz_service.generate_daily_quiz(current_user.email)
    if not questions:
        raise HTTPException(status_code=404, detail="Not enough memories to generate a quiz yet.")
    return questions

@router.post("/quiz/submit")
async def submit_quiz(data: dict, current_user: User = Depends(get_current_user)):
    """Submit a patient's answer to a memory question."""
    caregiver_id = current_user.email
    if "patient_id" not in data:
        data["patient_id"] = current_user.email
        
    result = await quiz_service.submit_quiz(data, caregiver_id)
    return result

@router.get("/quiz/stats")
async def get_quiz_stats(patient_id: Optional[str] = None, current_user: User = Depends(get_current_user)):
    """Get memory retention and quiz progress stats."""
    target_id = patient_id if patient_id else current_user.email
    stats = await quiz_service.get_stats(target_id)
    return stats
