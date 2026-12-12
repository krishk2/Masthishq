from typing import List, Optional, Literal
from fastapi import APIRouter, Depends, HTTPException
from fastapi.concurrency import run_in_threadpool
from app.services.auth_service import Scope, get_scope
from app.models.task import Task
from app.services.llm_service import llm_service
from app.services.conversation_service import conversation_service

router = APIRouter(prefix="/caregiver", tags=["Caregiver Tasks"])

URGENCIES = {"low", "medium", "high"}
CATEGORIES = {"health", "logistics", "social", "other"}


async def _own_task(task_id: str, scope: Scope) -> Task:
    """Load a task only if it belongs to the caller's care circle (404 otherwise)."""
    try:
        task = await Task.get(task_id)
    except Exception:
        task = None
    if not task or task.circle_id != scope.circle_id:
        raise HTTPException(status_code=404, detail="Task not found")
    return task


@router.post("/tasks/generate", response_model=List[Task])
async def generate_tasks(
    patient_id: Optional[str] = None,
    num_messages: int = 20,
    scope: Scope = Depends(get_scope)
):
    """
    Analyze recent conversations in the caregiver's care circle to suggest caregiver tasks.
    """
    if scope.user.role != "caregiver":
        raise HTTPException(status_code=403, detail="Only caregivers can generate tasks")

    num_messages = max(1, min(num_messages, 40))
    history = await run_in_threadpool(conversation_service.get_circle_history, scope.circle_id, num_messages)
    if not history:
        return []

    tasks_data = await run_in_threadpool(llm_service.analyze_conversation_for_tasks, history)

    created_tasks = []
    for t in tasks_data:
        if not isinstance(t, dict) or not t.get("description"):
            continue
        # The LLM may answer outside the allowed values (e.g. "medical"); fall back instead of failing.
        urgency = str(t.get("urgency") or "medium").lower()
        category = str(t.get("category") or "other").lower()
        task = Task(
            circle_id=scope.circle_id,
            patient_id=patient_id or scope.circle_id,
            description=str(t["description"]),
            source_message=t.get("source_message"),
            urgency=urgency if urgency in URGENCIES else "medium",
            category=category if category in CATEGORIES else "other",
            status="pending"
        )
        await task.insert()
        created_tasks.append(task)

    return created_tasks


@router.get("/tasks", response_model=List[Task])
async def get_tasks(
    patient_id: Optional[str] = None,
    scope: Scope = Depends(get_scope)
):
    """Tasks in the caller's care circle (optionally for one patient)."""
    query = {"circle_id": scope.circle_id}
    if patient_id:
        query["patient_id"] = patient_id
    return await Task.find(query).sort("-created_at").to_list()


@router.patch("/tasks/{task_id}")
async def update_task_status(
    task_id: str,
    status: Literal["pending", "done"],
    scope: Scope = Depends(get_scope)
):
    """Update task completion status."""
    task = await _own_task(task_id, scope)
    task.status = status
    await task.save()
    return task


@router.delete("/tasks/{task_id}")
async def delete_task(
    task_id: str,
    scope: Scope = Depends(get_scope)
):
    """Delete a task."""
    task = await _own_task(task_id, scope)
    await task.delete()
    return {"status": "deleted"}
