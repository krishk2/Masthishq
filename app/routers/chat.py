import os
from pathlib import Path
from typing import Optional
from fastapi import APIRouter, Body, Depends
from fastapi.responses import HTMLResponse
from fastapi.concurrency import run_in_threadpool

from app.services.conversation_service import conversation_service
from app.services.semantic_memory import semantic_memory
from app.services.memory_service import memory_service
from app.services.llm_service import llm_service
from app.services.tts_service import tts_service
from app.services.reminder_service import reminder_service, family_timezone
from app.services.reminder_time import describe, parse_iso_utc
from app.services.biographer_service import biographer_service
from app.services.auth_service import Scope, get_scope
from app.core.languages import phrase, reply_language

router = APIRouter(tags=["Chat & Conversation"])

@router.post("/chat/query")
async def chat_query(text: str = Body(..., embed=True), language: Optional[str] = Body(None, embed=True),
                     scope: Scope = Depends(get_scope)):
    """
    Process natural language queries via Agentic Router and synthesize speech response.
    Uses only the caller's session and care circle. Replies in the language of the
    question's script, else `language`, else the user's saved language.
    """
    text = text.strip()
    lang = reply_language(text, language, getattr(scope.user, "language", None))
    uid, cid = scope.user_id, scope.circle_id
    
    # 1. Retrieve Context (Entity Focus)
    context = await run_in_threadpool(conversation_service.get_context, uid, cid)
    
    # 2. Classify Intent
    history = []
    user_identity = await run_in_threadpool(
        conversation_service.get_user_identity, uid, cid, scope.display_name
    )
    history.append({"role": "system", "content": f"User Identity: {user_identity.get('name', 'User')}"})
    
    if context:
        history.append({"role": "system", "content": f"Current Focus: {context.get('name', 'Unknown')}"})
    
    intent = await run_in_threadpool(llm_service.classify_intent, text, history)
    print(f"🧠 ROUTER DECISION: {intent.action} | Query: {intent.query} | Reason: {intent.reasoning}", flush=True)

    matches = []
    full_person = None
    audio_base64 = None
    image_base64 = None
    original_matches = []
    gallery = []
    
    # 3. Execute Tools based on Intent
    if intent.action in ["SEARCH_MEMORY", "SEARCH_KNOWLEDGE"]:
        q = intent.query or text
        print(f"🔍 Searching Qdrant (Faces/Patients/Objects + Text Knowledge) for: '{q}'", flush=True)

        # A. Query entities in Qdrant (faces, patients, objects)
        entity_matches = await run_in_threadpool(memory_service.search_by_text, q, cid)
        if entity_matches:
            best = entity_matches[0]
            full_person = dict(best.payload)
            if "name" in full_person and full_person["name"]:
                full_person["name"] = str(full_person["name"]).replace("_", " ").strip()
            matches = [full_person]

        # B. Query semantic text knowledge in Qdrant (text_knowledge collection)
        results = await run_in_threadpool(semantic_memory.search_knowledge, q, cid)
        if results:
            knowledge_matches = [{"text": r.get("text"), "name": r.get("name")} for r in results]
            if not matches:
                matches = knowledge_matches
            else:
                matches.extend(knowledge_matches)

        # C. Context-based pronoun resolution (e.g. "who is he", "who is she")
        if not matches and context:
            lower_q = q.lower()
            if any(p in lower_q for p in ["who is he", "who is she", "who is this", "who is that", "who is him", "who is her", "do i know"]):
                full_person = dict(context)
                if "name" in full_person and full_person["name"]:
                    full_person["name"] = str(full_person["name"]).replace("_", " ").strip()
                matches = [full_person]
            
    elif intent.action == "GET_GALLERY":
        q = intent.query or text
        print(f"🖼️ Fetching Gallery for: {q}", flush=True)
        entity_matches = await run_in_threadpool(memory_service.search_by_text, q, cid)
        if entity_matches:
            full_person = entity_matches[0].payload
            
    elif intent.action == "SET_REMINDER":
        q = intent.query or text
        params = intent.parameters or {}
        due_time = str(params.get("time")).strip() if params.get("time") else None
        if due_time and params.get("date") and str(params["date"]).strip().lower() not in due_time.lower():
            due_time = f"{params['date']} {due_time}"
        print(f"⏰ Setting Reminder: {q} at {due_time}", flush=True)
        # Same parser as the caregiver API, in the family's timezone. Voice is
        # lenient: a missing or unparseable time keeps the old behaviour (the
        # reminder fires on the next scheduler check) instead of failing.
        tz_name = await family_timezone(cid)
        res = await run_in_threadpool(
            lambda: reminder_service.add_reminder(q, due_time, cid, uid, timezone=tz_name, strict=False)
        )
        when = describe(parse_iso_utc(res.get("due_at")), res.get("timezone"), res.get("repeat"))
        matches = [{"text": f"Reminder set: {q} ({when})", "type": "system_notification"}]
        
    elif intent.action == "GET_REMINDERS":
        q = intent.query or ""
        print(f"📅 Fetching Reminders: {q}", flush=True)
        reminders = await run_in_threadpool(reminder_service.get_reminders, q, 10, cid)
        if reminders:
            matches = [{"text": f"Reminder: {r['text']} (Status: {r['status']})"} for r in reminders]
        else:
            matches = [{"text": "No pending reminders found."}]
            
    elif intent.action == "REMINISCE":
        print("📖 Biographer Mode: Generating Question", flush=True)
        user_name = user_identity.get("name", "User")
        question = await run_in_threadpool(biographer_service.generate_question, user_name)
        matches = [{"text": question, "type": "agent_question"}]
        
    elif intent.action == "SAVE_MEMORY":
        print(f"💾 Saving Memory: {text}", flush=True)
        confirmation = await run_in_threadpool(
            biographer_service.process_answer, text, "User Memory", cid, user_identity.get("name", "User")
        )
        
        lower_text = text.lower()
        if "my name is " in lower_text:
            try:
                idx = lower_text.find("is ")
                if idx != -1:
                    sub = text[idx+3:].strip()
                    name = sub.split()[0]
                    if name:
                        name = name.strip(".,!?")
                        await run_in_threadpool(conversation_service.set_user_identity, uid, cid, name)
                        print(f"👤 Identity Updated: {name}", flush=True)
            except Exception:
                pass

        # If user explicitly states someone's name/relation (e.g. "Aamir Khan is my brother" or "My doctor is Aamir Khan")
        extracted_name = (intent.parameters or {}).get("name")
        if not extracted_name:
            candidate = intent.query or text or ""
            for pfx in ["remember that ", "remember ", "please remember ", "note that "]:
                if candidate.lower().startswith(pfx):
                    candidate = candidate[len(pfx):].strip()
            if " is " in candidate:
                extracted_name = candidate.split(" is ")[0].strip()
            else:
                extracted_name = candidate.strip()

        extracted_relation = (intent.parameters or {}).get("relation", "Contact")
        if extracted_relation == "Contact" and " is my " in text.lower():
            try:
                rel_part = text.lower().split(" is my ")[1].split(".")[0].split(",")[0].strip()
                if rel_part:
                    extracted_relation = rel_part.title()
            except Exception:
                pass
        if extracted_name and extracted_name.lower() not in ["user", "me", "i", "unknown"]:
            try:
                await run_in_threadpool(
                    semantic_memory.learn_person,
                    {
                        "name": extracted_name,
                        "relation": extracted_relation,
                        "notes": text
                    },
                    cid
                )
                print(f"💾 Indexed '{extracted_name}' directly in Qdrant text_knowledge!", flush=True)
            except Exception as e:
                print(f"Note saving entity in Qdrant: {e}", flush=True)
             
        matches = [{"text": confirmation, "type": "system_notification"}]

    elif intent.action == "SCENE_VLM":
        print(f"👁️ VLM Visual Observation: {text}", flush=True)
        extracted_objects = []
        if "[" in text and "]" in text:
            bracket_content = text[text.find("[")+1:text.find("]")]
            if ":" in bracket_content:
                items_part = bracket_content.split(":", 1)[1]
                extracted_objects = [item.strip() for item in items_part.split(",") if item.strip()]

        clean_query = text
        if "[" in text:
            clean_query = text[:text.find("[")].strip()

        vlm_desc = await run_in_threadpool(
            llm_service.analyze_scene_vlm,
            prompt=clean_query or "What is in front of me?",
            detected_objects=extracted_objects
        )
        matches = [{"text": vlm_desc, "type": "vlm_observation"}]

    elif intent.action == "CHAT":
        print("💬 Chat Mode (No Search)", flush=True)
        if context:
            full_person = context

    # 4. Resolve Context and Media
    if full_person:
        name = full_person.get("name")
        if not audio_base64:
            audio_base64 = full_person.get("audio_base64")
        if not image_base64:
            image_base64 = full_person.get("image_base64")
        
        if intent.action == "GET_GALLERY" or (intent.action == "SEARCH_MEMORY" and name):
            original_matches = await run_in_threadpool(memory_service.search_by_text, name, cid)
            if original_matches:
                seen_imgs = set()
                for m in original_matches:
                    img = m.payload.get("image_base64")
                    if img and len(img) > 100 and img not in seen_imgs:
                        gallery.append(img)
                        seen_imgs.add(img)
                gallery = gallery[:6]

    if full_person:
        await run_in_threadpool(conversation_service.update_context, uid, cid, full_person)
    elif matches and intent.action in ["SEARCH_KNOWLEDGE", "SEARCH_MEMORY"]:
        await run_in_threadpool(conversation_service.update_context, uid, cid, matches[0])

    llm_context = full_person if full_person else (matches[0] if matches else None)
    if llm_context and isinstance(llm_context, dict):
        llm_context["has_audio"] = bool(audio_base64)
        llm_context["has_image"] = bool(image_base64)
    
    # 5. Generate Reply
    if intent.action == "SET_REMINDER":
        final_text = phrase("reminder_set", lang, what=intent.query)
    else:
        if matches and not full_person:
            if matches[0].get("type") in ["agent_question", "system_notification", "vlm_observation"]:
                final_text = matches[0].get("text")
            else:
                combined_text = "\n".join([m.get("text", "") for m in matches])
                if not llm_context:
                    llm_context = {}
                llm_context["notes"] = f"Found Info: {combined_text}"
                final_text = await run_in_threadpool(llm_service.generate_response, user_text=text, context=llm_context, language=lang)
        else:
            final_text = await run_in_threadpool(llm_service.generate_response, user_text=text, context=llm_context, language=lang)

    # Keep a short per-user history (used for caregiver task suggestions)
    await run_in_threadpool(conversation_service.append_exchange, uid, cid, text, final_text)

    # 6. TTS Synthesis
    voice_keywords = ["voice", "talk", "speak", "sound", "listen", "hear", "tell", "say",
                      "आवाज़", "आवाज", "सुनाइए", "सुनाओ", "గొంతు", "స్వరం", "వినిపించ"]
    voice_request = any(k in text.lower() for k in voice_keywords)
    
    final_audio = None
    if voice_request and audio_base64:
        final_audio = audio_base64
    elif final_text:
        try:
            final_audio = await tts_service.generate_audio_base64(final_text, lang)
        except Exception as e:
            print(f"TTS Failed: {e}", flush=True)

    return {
        "status": "success",
        "action": intent.action,
        "language": lang,
        "text": final_text,
        "person": full_person,
        "audio_base64": final_audio,
        "person_audio": full_person.get("audio_base64") if full_person else None,
        "image_base64": image_base64,
        "gallery": gallery
    }

@router.get("/report", response_class=HTMLResponse)
async def get_report_page():
    """Serve the static memory summary report."""
    template_path = Path("app/templates/report.html")
    if template_path.exists():
        return HTMLResponse(content=template_path.read_text(encoding="utf-8"))
    return HTMLResponse(content="<h1>Report template not found</h1>", status_code=404)
