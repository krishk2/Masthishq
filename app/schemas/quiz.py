from pydantic import BaseModel
from typing import Optional

class QuizSubmission(BaseModel):
    patient_id: str
    question: str
    expected_answer: str
    patient_response: str
    context_type: str = "general"
    media_url: Optional[str] = None
