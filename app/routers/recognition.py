import shutil
import uuid
import base64
import io
import json
from pathlib import Path
from typing import Dict, Any, Optional, List
from PIL import Image

from fastapi import APIRouter, UploadFile, File, HTTPException, BackgroundTasks, Form, Depends
from fastapi.concurrency import run_in_threadpool

from app.services.face_service import face_service
from app.services.object_service import detector as object_service
from app.services.memory_service import memory_service
from app.services.avatar_service import avatar_service
from app.services.llm_service import llm_service
from app.services.semantic_memory import semantic_memory
from app.services.auth_service import Scope, get_scope

router = APIRouter(tags=["Recognition & Memory"])

TEMP_DIR = Path("temp_uploads")
TEMP_DIR.mkdir(exist_ok=True)

ENROLL_DIR = Path("photo/enrolled")
ENROLL_DIR.mkdir(parents=True, exist_ok=True)

AUDIO_ENROLL_DIR = Path("audio/enrolled")
AUDIO_ENROLL_DIR.mkdir(parents=True, exist_ok=True)

def _circle_dir(base: Path, circle_id: str) -> Path:
    """Enrolment media is stored per care circle."""
    path = base / circle_id
    path.mkdir(parents=True, exist_ok=True)
    return path

def _safe_name(name: str) -> str:
    """File-system safe version of a person's name."""
    return "".join(ch if ch.isalnum() else "_" for ch in name)[:60] or "person"

def encode_image_base64(image_path: str) -> Optional[str]:
    """Resize and encode image to base64 for cloud payload storage."""
    try:
        with Image.open(image_path) as img:
            img.thumbnail((300, 300))
            buffered = io.BytesIO()
            img.convert("RGB").save(buffered, format="JPEG", quality=70)
            img_str = base64.b64encode(buffered.getvalue()).decode("utf-8")
            return f"data:image/jpeg;base64,{img_str}"
    except Exception as e:
        print(f"Error encoding image: {e}", flush=True)
        return None

@router.post("/recognize/person")
async def recognize_person(background_tasks: BackgroundTasks, file: UploadFile = File(...), scope: Scope = Depends(get_scope)):
    """Receive an image, detect faces, search Qdrant for identity."""
    file_id = str(uuid.uuid4())
    ext = Path(file.filename).suffix
    temp_path = TEMP_DIR / f"{file_id}{ext}"
    
    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        embedding = await run_in_threadpool(face_service.generate_embedding, str(temp_path))
        
        if not embedding:
            return {"status": "no_face_detected", "person": None}
            
        matches = await run_in_threadpool(memory_service.search_face, embedding, scope.circle_id)
        
        if matches:
            best_match = matches[0]
            if best_match.score > 0.4:
                name = best_match.payload.get("name", "Unknown")
                relation = best_match.payload.get("relation", "Unknown")
                notes = best_match.payload.get("notes", "")

                return {
                    "status": "identified",
                    "person": {
                        "name": name,
                        "relation": relation,
                        "confidence": best_match.score,
                        "id": best_match.payload.get("person_id"),
                        "notes": notes,
                        "image": best_match.payload.get("image_base64", None),
                        "audio": best_match.payload.get("audio_base64", None)
                    }
                }

        return {"status": "unknown", "person": None}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if temp_path.exists():
            temp_path.unlink()

@router.post("/remember/person")
async def remember_person(
    background_tasks: BackgroundTasks,
    name: str = Form(...),
    relation: str = Form("Acquaintance"),
    notes: str = Form(None),
    age: int = Form(None),
    file: UploadFile = File(...),
    audio_file: UploadFile = File(None)
,
    scope: Scope = Depends(get_scope)
):
    """Enroll a new person with optional voice sample."""
    file_id = str(uuid.uuid4())
    filename = f"{_safe_name(name)}_{file_id}.jpg"
    perm_path = _circle_dir(ENROLL_DIR, scope.circle_id) / filename
    
    audio_b64 = None
    if audio_file:
        audio_path = _circle_dir(AUDIO_ENROLL_DIR, scope.circle_id) / f"{_safe_name(name)}_{file_id}.webm"
        try:
            with open(audio_path, "wb") as buffer:
                shutil.copyfileobj(audio_file.file, buffer)
            with open(audio_path, "rb") as f:
                audio_b64 = base64.b64encode(f.read()).decode("utf-8")
        except Exception as e:
            print(f"Error saving audio: {e}", flush=True)

    try:
        with open(perm_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        embedding = await run_in_threadpool(face_service.generate_embedding, str(perm_path))
        
        if not embedding:
            perm_path.unlink()
            raise HTTPException(status_code=400, detail="No face detected in enrollment photo. Please look at the camera.")

        img_b64 = encode_image_base64(str(perm_path))
        avatar_url = avatar_service.generate_avatar(str(perm_path))
            
        metadata = {
            "name": name,
            "relation": relation,
            "age": age,
            "type": "person",
            "notes": notes or f"This is {name}, your {relation}.",
            "image_base64": img_b64,
            "avatar_url": avatar_url
        }
        if audio_b64:
            metadata["audio_base64"] = audio_b64

        await run_in_threadpool(
            memory_service.store_face_memory,
            person_id=name.replace(" ", "_"),
            embedding=embedding,
            metadata=metadata,
            circle_id=scope.circle_id
        )

        # Cross-index to Qdrant text_knowledge for semantic search
        try:
            await run_in_threadpool(
                semantic_memory.learn_person,
                {
                    "name": name,
                    "relation": relation,
                    "notes": notes or f"This is {name}, your {relation}."
                },
                scope.circle_id
            )
        except Exception as q_err:
            print(f"Note: Could not cross-index person to text_knowledge: {q_err}", flush=True)
        
        return {"status": "stored", "name": name, "avatar_url": avatar_url}
        
    except Exception as e:
        if perm_path.exists():
            perm_path.unlink()
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/remember/patient")
async def remember_patient(
    background_tasks: BackgroundTasks,
    name: str = Form(...),
    relation: str = Form("Acquaintance"),
    notes: str = Form(None),
    age: int = Form(None),
    file: UploadFile = File(...),
    audio_file: UploadFile = File(None)
,
    scope: Scope = Depends(get_scope)
):
    """Enroll a new PATIENT/Person via Caregiver (Stored in 'patients' collection)."""
    file_id = str(uuid.uuid4())
    filename = f"{_safe_name(name)}_{file_id}.jpg"
    perm_path = _circle_dir(ENROLL_DIR, scope.circle_id) / filename
    
    audio_b64 = None
    if audio_file:
        audio_path = _circle_dir(AUDIO_ENROLL_DIR, scope.circle_id) / f"{_safe_name(name)}_{file_id}.webm"
        try:
            with open(audio_path, "wb") as buffer:
                shutil.copyfileobj(audio_file.file, buffer)
            with open(audio_path, "rb") as f:
                audio_b64 = base64.b64encode(f.read()).decode("utf-8")
        except Exception as e:
            print(f"Error saving audio: {e}", flush=True)

    try:
        with open(perm_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        embedding = await run_in_threadpool(face_service.generate_embedding, str(perm_path))
        
        if not embedding:
            perm_path.unlink()
            return {"status": "error", "message": "No face detected in enrollment photo."}

        img_b64 = encode_image_base64(str(perm_path))
        avatar_url = avatar_service.generate_avatar(str(perm_path))
            
        metadata = {
            "name": name,
            "relation": relation,
            "age": age,
            "type": "patient_contact",
            "notes": notes or f"This is {name}, your {relation}.",
            "image_base64": img_b64,
            "avatar_url": avatar_url
        }
        if audio_b64:
            metadata["audio_base64"] = audio_b64

        await run_in_threadpool(
            memory_service.store_patient_memory,
            person_id=name.replace(" ", "_"),
            embedding=embedding,
            metadata=metadata,
            circle_id=scope.circle_id
        )

        # Cross-index to Qdrant text_knowledge for semantic search
        try:
            await run_in_threadpool(
                semantic_memory.learn_person,
                {
                    "name": name,
                    "relation": relation,
                    "notes": notes or f"This is {name}, your {relation}."
                },
                scope.circle_id
            )
        except Exception as q_err:
            print(f"Note: Could not cross-index patient to text_knowledge: {q_err}", flush=True)
        
        return {"status": "stored", "name": name, "avatar_url": avatar_url}
        
    except Exception as e:
        if perm_path.exists():
            perm_path.unlink()
        raise HTTPException(status_code=500, detail=str(e))

@router.post("/remember/object")
async def remember_object(
    background_tasks: BackgroundTasks,
    name: str = Form(...),
    notes: str = Form(None),
    file: UploadFile = File(...),
    scope: Scope = Depends(get_scope)
):
    """Register a new personal object (e.g. Medicine Box)."""
    file_id = str(uuid.uuid4())
    temp_path = TEMP_DIR / f"{file_id}{Path(file.filename or '').suffix[:8]}"
    
    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        embedding = await run_in_threadpool(object_service.generate_embedding, str(temp_path))
        img_b64 = encode_image_base64(str(temp_path))

        await run_in_threadpool(
            memory_service.store_object_memory,
            object_id=str(uuid.uuid4()),
            embedding=embedding,
            metadata={
                "name": name,
                "type": "object",
                "notes": notes or f"This is your {name}.",
                "image_base64": img_b64
            },
            circle_id=scope.circle_id
        )

        # Cross-index to Qdrant text_knowledge for semantic search
        try:
            await run_in_threadpool(
                semantic_memory.learn_person,
                {
                    "name": name,
                    "relation": "Personal Belonging",
                    "notes": notes or f"This is your {name}."
                },
                scope.circle_id
            )
        except Exception as q_err:
            print(f"Note: Could not cross-index object to text_knowledge: {q_err}", flush=True)
        
        return {"status": "stored", "name": name}
        
    finally:
        if temp_path.exists():
            temp_path.unlink()

@router.post("/find/object")
async def find_object(background_tasks: BackgroundTasks, file: UploadFile = File(...), scope: Scope = Depends(get_scope)):
    """Identify a specific personal object."""
    file_id = str(uuid.uuid4())
    temp_path = TEMP_DIR / f"{file_id}{Path(file.filename or '').suffix[:8]}"
    
    try:
        with open(temp_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
            
        embedding = await run_in_threadpool(object_service.generate_embedding, str(temp_path))
        matches = await run_in_threadpool(memory_service.search_object, embedding, scope.circle_id)
        
        if matches and matches[0].score > 0.6:
            best = matches[0]
            found_name = best.payload.get("name", "Unknown")
            found_notes = best.payload.get("notes", "")
            found_img = best.payload.get("image_base64", None)
            
            return {
                "status": "identified", 
                "object": {
                    "name": found_name, 
                    "notes": found_notes, 
                    "confidence": best.score,
                    "location": best.payload.get("location", "Unknown"),
                    "image": found_img
                }
            }
        
        # If not matched by vector search, return unknown (browser detector handles live detection)
        return {"status": "unknown", "object": None}
        
    finally:
        if temp_path.exists():
            temp_path.unlink()

@router.get("/memory/list")
@router.get("/debug/names")
async def list_memories(scope: Scope = Depends(get_scope)):
    """Everything enrolled in the caller's care circle (people, objects, facts), without media."""
    result = await run_in_threadpool(memory_service.list_memories, scope.circle_id)
    if not result:
        return {"error": "Qdrant client offline"}
    return result

@router.post("/vlm/describe")
async def describe_scene(
    file: Optional[UploadFile] = File(None),
    image_base64: Optional[str] = Form(None),
    prompt: str = Form("What is in front of me?"),
    detected_objects: Optional[str] = Form(None),
    scope: Scope = Depends(get_scope)
):
    """
    Multimodal Vision-Language Query (VLM).
    Answers questions about what is currently in front of the patient.
    """
    temp_path = None
    try:
        if file:
            file_id = str(uuid.uuid4())
            temp_path = TEMP_DIR / f"{file_id}{Path(file.filename or '').suffix[:8]}"
            with open(temp_path, "wb") as buffer:
                shutil.copyfileobj(file.file, buffer)

        parsed_objects = []
        if detected_objects:
            try:
                raw_json = json.loads(detected_objects)
                if isinstance(raw_json, list):
                    parsed_objects = [
                        item.get("class", item.get("object", str(item))) if isinstance(item, dict) else str(item)
                        for item in raw_json
                    ]
            except Exception:
                parsed_objects = [detected_objects]

        description = await run_in_threadpool(
            llm_service.analyze_scene_vlm,
            image_path=str(temp_path) if temp_path else None,
            image_b64=image_base64,
            prompt=prompt,
            detected_objects=parsed_objects
        )

        return {
            "status": "success",
            "description": description,
            "detected_objects": parsed_objects
        }
    finally:
        if temp_path and temp_path.exists():
            temp_path.unlink()
