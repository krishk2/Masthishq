from pydantic import BaseModel, Field
from typing import Optional, Literal
from datetime import datetime

class TaskBase(BaseModel):
    patient_id: str = Field(..., description="ID of the patient this task relates to")
    description: str = Field(..., description="Task description (e.g. 'Buy milk')")
    source_message: Optional[str] = Field(None, description="Original chat message that triggered this task")
    urgency: Literal["low", "medium", "high"] = "medium"
    status: Literal["pending", "done"] = "pending"
    category: Literal["health", "logistics", "social", "other"] = "other"

class TaskCreate(TaskBase):
    pass

class TaskUpdate(BaseModel):
    status: Optional[Literal["pending", "done"]] = None
    urgency: Optional[Literal["low", "medium", "high"]] = None
    category: Optional[Literal["health", "logistics", "social", "other"]] = None
    description: Optional[str] = None
