from typing import Optional
from beanie import Document
from datetime import datetime
from pydantic import Field

# Import DTO schema for backwards compatibility
from app.schemas.quiz import QuizSubmission

class MemoryQuiz(Document):
    circle_id: Optional[str] = None  # Care circle that owns this result
    patient_id: str  # Associated Patient (or User ID)
    caregiver_id: str # Who administered/generated it
    timestamp: datetime = Field(default_factory=datetime.now)
    
    question: str
    expected_answer: str
    patient_response: str
    accuracy_score: float # 0.0 to 1.0 (Similarity)
    
    context_type: str = "general" # 'face', 'object', 'general'
    media_url: Optional[str] = None # Image shown during quiz

    class Settings:
        name = "memory_quizzes"

__all__ = ["MemoryQuiz", "QuizSubmission"]
