import os
import base64
import json
from groq import Groq
from app.core.config import settings
from app.core.languages import DEFAULT_LANGUAGE, LANGUAGES, normalize_language, phrase
from pydantic import BaseModel, Field, model_validator
from typing import Literal, Optional, List, Any

class IntentClassifier(BaseModel):
    reasoning: Optional[str] = Field(None, description="Why you chose this action")
    action: Literal["SEARCH_MEMORY", "SEARCH_KNOWLEDGE", "CHAT", "GET_GALLERY", "SET_REMINDER", "GET_REMINDERS", "REMINISCE", "SAVE_MEMORY", "SCENE_VLM"] = Field(description="The action to take")
    query: Optional[str] = Field(description="The search query or reminder text")
    parameters: Optional[dict] = Field(description="Extra parameters like 'time' for reminders", default={})

    @model_validator(mode='before')
    @classmethod
    def map_intent_to_action(cls, data: Any) -> Any:
        if isinstance(data, dict):
            if "intent" in data and "action" not in data:
                data["action"] = data["intent"]
        return data

class LLMService:
    def __init__(self):
        self.api_key = settings.GROQ_API_KEY or os.getenv("GROQ_API_KEY")
        print(f"DEBUG LLM: API Key Loaded? {bool(self.api_key)}")
        if self.api_key:
             print(f"DEBUG LLM: Key starts with {self.api_key[:4]}...")
        
        self.client = None
        self.model = getattr(settings, "GROQ_MODEL", "openai/gpt-oss-20b") or os.getenv("GROQ_MODEL", "openai/gpt-oss-20b")
        if self.api_key:
            try:
                self.client = Groq(api_key=self.api_key)
                print("DEBUG LLM: Groq Client Initialized")
            except Exception as e:
                print(f"DEBUG LLM: Failed to init Groq: {e}")
        
    def generate_response(self, user_text: str, context: dict = None, override_prompt: str = None,
                          language: str = DEFAULT_LANGUAGE) -> str:
        """
        Generates a conversational response using Groq (GPT-OSS-20B), in `language` (en, hi or te).
        """
        language = normalize_language(language) or DEFAULT_LANGUAGE
        if not self.client:
            print("DEBUG LLM: No Client, using Fallback")
            return self._fallback_response(context, language)
            
        try:
            print("DEBUG LLM: Sending request to Groq...")
            # Construct System Prompt
            if override_prompt:
                system_prompt = override_prompt
            else:
                system_prompt = (
                    "You are an empathetic memory assistant for an elderly person with dementia. "
                    "Your goal is to be kind, patient, and helpful. "
                    "Use the provided CONTEXT to answer the user's question. "
                    "Keep answers short (1-2 sentences) and conversational. "
                    "When a person or memory is provided in the CONTEXT, identify them clearly and warmly (e.g., 'That is [Name]...'). "
                    "Mention their relation, notes, or location warmly if available. Even if the relation is brief or unspecified, reassure the user who the person is based on the Name in the CONTEXT. "
                    "If photos are available (Has Image: True), you can warmly let the user know you have their pictures right here. "
                    "Do NOT mention 'database', 'records', or 'context'. Speak naturally and personally. "
                    "CRITICAL MEMORY SAFETY: "
                    "1. When a valid person/memory is provided in CONTEXT, reassure the user warmly who they are. "
                    "2. If the CONTEXT states 'No specific memory found.' or is empty: "
                    "   - You MUST gently tell the patient that you don't recall or have any memories of them in their personal circle or family records yet. "
                    "   - Example response: 'I don't have any notes or memories about them in your personal circle yet. Would you like me to remember them for you?' "
                    "   - NEVER recite trivia about celebrities, film stars, or public figures from internet knowledge as if the patient was asking general trivia."
                )
            
            # Construct Context String
            context_str = "No specific memory found."
            if context and isinstance(context, dict):
                raw_name = context.get("name")
                if raw_name and str(raw_name).strip().lower() not in ["unknown", "none", ""]:
                    clean_name = str(raw_name).replace("_", " ").strip()
                    relation = context.get("relation", "Unspecified")
                    notes = context.get("notes", "")
                    location = context.get("location", "")
                    has_audio = context.get("has_audio", False)
                    has_image = context.get("has_image", False)
                    
                    details = []
                    if relation and str(relation).strip().lower() not in ["unspecified", "unknown", "none", ""]:
                        details.append(f"Relation: {relation}")
                    if notes:
                        details.append(f"Notes: {notes}")
                    if location:
                        details.append(f"Location: {location}")
                    
                    details_str = ", ".join(details) if details else "Known person / family member"
                    context_str = f"Memory Match Found: Name='{clean_name}', {details_str}. Has Audio: {has_audio}, Has Image: {has_image}."
                elif context.get("notes") or context.get("text"):
                    info = context.get("notes") or context.get("text")
                    context_str = f"Knowledge Info Found: {info}"
            
            if language != DEFAULT_LANGUAGE:
                system_prompt += " " + LANGUAGES[language]["reply"]
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"Context: {context_str}\n\nUser: {user_text}"}
            ]
            
            chat_completion = self.client.chat.completions.create(
                messages=messages,
                model=self.model,
                temperature=0.7,
                max_tokens=300,
            )
            
            content = (chat_completion.choices[0].message.content or "").strip()
            if not content:
                return self._fallback_response(context, language)
            return content
            
        except Exception as e:
            print(f"LLM Error: {e}")
            return self._fallback_response(context, language)

    def _fallback_response(self, context: dict, language: str = DEFAULT_LANGUAGE) -> str:
        """Rule-based responses when LLM is offline or no memory exists."""
        if not context:
            return phrase("no_memory", language)
        if not context.get("name"):
            found = str(context.get("notes") or context.get("text") or "").replace("Found Info:", "").strip()
            return found or phrase("no_memory", language)

        name = str(context.get("name")).replace("_", " ").strip()
        notes = context.get("notes", "") if language == DEFAULT_LANGUAGE else ""
        relation = context.get("relation", "")
        if relation and str(relation).lower() not in ["unspecified", "unknown", "none", ""]:
            return f"{phrase('that_is_relation', language, name=name, relation=relation)} {notes}".strip()
        return f"{phrase('that_is', language, name=name)} {notes}".strip()


    def classify_intent(self, user_text: str, history: List[dict]) -> IntentClassifier:
        """
        Classifies the user's intent into an Agent Action.
        """
        if not self.client:
            try:
                from app.services.nlp_router import nlp_router
                intent, score, _ = nlp_router.classify_intent(user_text)
                mapped = "CHAT"
                if intent in ("IDENTIFY_PERSON", "FIND_OBJECT"):
                    mapped = "SEARCH_MEMORY"
                elif intent == "SEARCH_KNOWLEDGE":
                    mapped = "SEARCH_KNOWLEDGE"
                elif intent == "SCENE_VLM":
                    mapped = "SCENE_VLM"
                elif intent == "SET_REMINDER":
                    mapped = "SET_REMINDER"
                elif intent == "GET_REMINDERS":
                    mapped = "GET_REMINDERS"
                return IntentClassifier(reasoning=f"Semantic NLP Router ({intent}, score={score:.2f})", action=mapped, query=user_text)
            except Exception:
                return IntentClassifier(reasoning="No LLM", action="CHAT", query=None)

        try:
            system_prompt = (
                "You are the Brain of 'Masthishq', an AI for dementia patients. "
                "Classify the user's intent into one of these actions:\n"
                "- SCENE_VLM: Questions about what is directly in front of the user or what they are holding. (e.g. 'What is in front of me?', 'What am I holding?', 'What is on this table?', 'Describe what you see')\n"
                "- SEARCH_MEMORY: Queries about people, family members, friends, caregivers, doctors, or identifying individuals. ANY query mentioning a person or person's name (e.g. 'Aamir Khan', 'Who is Aamir?', 'Do I know Sarah?', 'Tell me about John', 'Who is he?') MUST be classified as SEARCH_MEMORY so it is searched in the patient's personal memory database.\n"
                "- SEARCH_KNOWLEDGE: General questions about the user's life, medications, address, or facts stored in text. (e.g. 'What is my home address?', 'Where are my keys?', 'What medications do I take?')\n"
                "- GET_GALLERY: Requesting photos/memories. (e.g. 'Show me photos of us', 'pictures')\n"
                "- SET_REMINDER: User wants to set a reminder. (e.g. 'Remind me to take pills', 'Note that I need milk')\n"
                "- GET_REMINDERS: User asks about tasks/reminders. (e.g. 'What do I have to do?', 'Any reminders?')\n"
                "- REMINISCE: User wants to recall memories or the agent should proactively ask about the past. (e.g. 'Let's remember', 'Help me recall', 'Ask me about my past')\n"
                "- SAVE_MEMORY: User is stating a fact/memory to be saved. (e.g. 'My mother was a teacher', 'I grew up in Delhi', 'My favorite color is blue')\n"
                "- CHAT: Casual conversation that needs no tools. (e.g. 'Hi', 'How are you?', 'Nice weather')\n\n"
                "OUTPUT JSON ONLY. "
                "Include a 'reasoning' field explaining your choice. "
                "Field 'query' should be the extracted search term (resolve pronouns like 'he' using context). "
                "Field 'parameters' should capture 'time' (e.g. '10:00 AM') or 'date' if specific for SET_REMINDER."
            )
            
            # Format history for context
            history_text = "\n".join([f"{msg['role']}: {msg['content']}" for msg in history[-3:]])
            
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"History:\n{history_text}\n\nCurrent Input: {user_text}"}
            ]
            
            completion = self.client.chat.completions.create(
                messages=messages,
                model=self.model,
                temperature=0.1, # Low temp for deterministic routing
                response_format={"type": "json_object"}
            )
            
            return IntentClassifier.model_validate_json(completion.choices[0].message.content)
            
        except Exception as e:
            print(f"Intent Classification Failed: {e}. Using Semantic NLP Router fallback.")
            try:
                from app.services.nlp_router import nlp_router
                intent, score, _ = nlp_router.classify_intent(user_text)
                mapped = "CHAT"
                if intent in ("IDENTIFY_PERSON", "FIND_OBJECT"):
                    mapped = "SEARCH_MEMORY"
                elif intent == "SEARCH_KNOWLEDGE":
                    mapped = "SEARCH_KNOWLEDGE"
                elif intent == "SCENE_VLM":
                    mapped = "SCENE_VLM"
                elif intent == "SET_REMINDER":
                    mapped = "SET_REMINDER"
                elif intent == "GET_REMINDERS":
                    mapped = "GET_REMINDERS"
                return IntentClassifier(reasoning=f"Semantic NLP Router Fallback ({intent}, score={score:.2f})", action=mapped, query=user_text)
            except Exception:
                return IntentClassifier(reasoning=f"Error: {e}", action="CHAT", query=None)

    def generate_quiz_question(self, context: dict) -> dict:
        """
        Generates a 4-option multiple choice question based on memory context.
        """
        if not self.client:
            return None

        try:
            system_prompt = (
                "You are a memory therapist. Generate a simple multiple-choice question "
                "to test the patient's memory about the provided context (a person or object). "
                "Output JSON ONLY with fields: 'question', 'options' (list of 4 strings), 'correct_answer', 'context_type' (person/object). "
                "The question should be warm and personal. "
                "Example 1: {'question': 'Who is this person?', 'options': ['Your Son', 'Your Doctor', 'Your Neighbor', 'The Mailman'], 'correct_answer': 'Your Son', 'context_type': 'person'} "
                "Example 2: {'question': 'Where do you usually keep your wallet?', 'options': ['In the drawer', 'On the table', 'In your pocket', 'By the door'], 'correct_answer': 'In the drawer', 'context_type': 'object'}"
            )
            
            user_content = f"Context: {json.dumps(context)}"
            
            completion = self.client.chat.completions.create(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content}
                ],
                model=self.model,
                temperature=0.3,
                response_format={"type": "json_object"}
            )
            
            return json.loads(completion.choices[0].message.content)
        except Exception as e:
            print(f"Quiz Generation Failed: {e}")
            return None

    def analyze_conversation_for_tasks(self, history: List[dict]) -> List[dict]:
        """
        Analyzes conversation history to identify actionable tasks for the caregiver.
        Returns a list of dicts: {description, urgency, category, source_message}
        """
        if not self.client or not history:
            return []

        try:
            # Filter distinct user/assistant messages
            recent_chat = history[-10:] # Analyze last 10 messages
            chat_text = "\n".join([f"{msg.get('role', 'unknown')}: {msg.get('content', '')}" for msg in recent_chat])
            
            system_prompt = (
                "You are an AI assistant for a dementia caregiver. Analyze the conversation between the Patient and the AI. "
                "Identify any implicit or explicit needs, confusion, or requests that require caregiver attention. "
                "Examples: \n"
                "- Patient: 'I am hungry' -> Task: 'Check if patient has eaten / Prepare food' (Urgency: Medium, Category: Health)\n"
                "- Patient: 'Where is my son?' (repeatedly) -> Task: 'Call son / Show photos' (Urgency: High, Category: Social)\n"
                "- Patient: 'My head hurts' -> Task: 'Check for pain / Medication' (Urgency: High, Category: Health)\n"
                "- Patient: 'I need to buy milk' -> Task: 'Buy milk' (Urgency: Low, Category: Logistics)\n"
                "If no tasks are found, return an empty list. "
                "Output JSON ONLY: list of objects with keys: 'description', 'urgency' (low/medium/high), 'category' (health/social/logistics/other), 'source_message'."
            )
            
            completion = self.client.chat.completions.create(
                messages=[
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": f"Conversation:\n{chat_text}"}
                ],
                model=self.model,
                temperature=0.1,
                response_format={"type": "json_object"}
            )
            
            result = json.loads(completion.choices[0].message.content)
            return result.get("tasks", [])
            
        except Exception as e:
            print(f"Task Analysis Failed: {e}")
            return []

    def analyze_scene_vlm(
        self,
        image_path: Optional[str] = None,
        image_b64: Optional[str] = None,
        prompt: str = "What is in front of me?",
        detected_objects: Optional[List[str]] = None
    ) -> str:
        """
        Multimodal VLM query: Analyzes what is in front of the patient.
        Uses Groq Vision (llama-3.2-11b-vision-preview) with smart fallback to detected objects.
        """
        # 1. Try Groq Vision if client available and image provided
        if self.client and (image_path or image_b64):
            try:
                b64_data = image_b64
                if not b64_data and image_path and os.path.exists(image_path):
                    with open(image_path, "rb") as f:
                        b64_data = base64.b64encode(f.read()).decode("utf-8")

                if b64_data:
                    if "," in b64_data:
                        b64_data = b64_data.split(",", 1)[1]

                    system_prompt = (
                        "You are an empathetic, gentle memory assistant for an elderly person with memory impairment. "
                        "Look at the image carefully and tell the patient in 1 or 2 concise, reassuring sentences what is directly in front of them. "
                        "Mention practical everyday items like glasses, water, cups, medicine bottles, books, or people clearly. "
                        "Do NOT use technical jargon. Speak warmly directly to them (e.g. 'In front of you on the table, I see...')."
                    )

                    response = self.client.chat.completions.create(
                        model="llama-3.2-11b-vision-preview",
                        messages=[
                            {"role": "system", "content": system_prompt},
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": prompt},
                                    {
                                        "type": "image_url",
                                        "image_url": {"url": f"data:image/jpeg;base64,{b64_data}"}
                                    }
                                ]
                            }
                        ],
                        max_tokens=120,
                        temperature=0.3
                    )
                    return response.choices[0].message.content.strip()
            except Exception as e:
                print(f"Groq Vision note: {e}, falling back to object summary.", flush=True)

        # 2. Smart fallback using detected objects synthesized by Groq LLM
        if detected_objects and len(detected_objects) > 0:
            clean_objects = [str(o).lower().strip() for o in detected_objects if str(o).strip()]
            items_str = ", ".join(clean_objects)
            if self.client:
                try:
                    synth_prompt = (
                        "You are an empathetic, gentle memory companion for an Alzheimer patient. "
                        f"The camera detector sees the following items in front of them: {items_str}. "
                        f"The patient asks: '{prompt}'. "
                        "In 1 or 2 warm, natural sentences, describe what is in front of them and reassure them."
                    )
                    completion = self.client.chat.completions.create(
                        model=self.model,
                        messages=[{"role": "user", "content": synth_prompt}],
                        max_tokens=250,
                    )
                    content = (completion.choices[0].message.content or "").strip()
                    if content:
                        return content
                except Exception:
                    pass

            if len(clean_objects) == 1:
                return f"In front of you, I see a {clean_objects[0]}."
            elif len(clean_objects) == 2:
                return f"In front of you, I see a {clean_objects[0]} and a {clean_objects[1]}."
            else:
                items_str = ", a ".join(clean_objects[:-1]) + f", and a {clean_objects[-1]}"
                return f"In front of you, I see a {items_str}."

        return "I can see the room around you, but nothing specific is right in front of the camera. Try holding the object closer to the lens."

llm_service = LLMService()
