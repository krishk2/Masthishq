"""Check the item the person is holding: "is this my afternoon tablet?"."""
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from app.core.languages import reply_language
from app.services.auth_service import Scope, get_scope
from app.services.item_check import check_item

router = APIRouter(tags=["Item check"])

MAX_FRAME_BYTES = 8 * 1024 * 1024


@router.post("/check/item")
async def check_held_item(
    file: UploadFile = File(...),
    question: str = Form(..., max_length=300),
    attempt: int = Form(1),
    language: str = Form(None),
    scope: Scope = Depends(get_scope),
):
    """
    Compare a camera frame with what the family set up (the matching reminder and
    its photo). verdict: match | different | unclear; say: the answer to speak;
    retry: how a retake would help ("closer", "show_label", ...) or null.
    """
    frame = await file.read(MAX_FRAME_BYTES + 1)
    if not frame:
        raise HTTPException(status_code=400, detail="The picture is empty.")
    if len(frame) > MAX_FRAME_BYTES:
        raise HTTPException(status_code=413, detail="The picture is too large.")
    lang = reply_language(question, language, getattr(scope.user, "language", None))
    return await run_in_threadpool(check_item, frame, question.strip(), scope.circle_id, max(1, min(attempt, 3)),
                                   None, lang)
