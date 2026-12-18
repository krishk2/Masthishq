"""
"Is this my afternoon tablet?": check the thing the person is holding against
what the family set up for them.

1. Work out what is expected: the reminder the question is about ("afternoon",
   "evening", "now", or words such as "tablet" or "BP"), with its photo if the
   caregiver attached one.
2. Ask a vision model (Gemini) to read the label and compare the camera frame
   with the reminder and its photo, answering in a fixed JSON form.
3. Answer carefully. Medicines are only confirmed when the printed name matches
   or the item is clearly the one in the caregiver's photo; anything less is
   "not sure", with a suggestion to check with the family. If the picture was
   not good enough (label hidden, too dark, too far), say how to show it again.
"""
import base64
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import List, Optional
from zoneinfo import ZoneInfo

import requests

from app.core.config import settings
from app.core.languages import DEFAULT_LANGUAGE, LANGUAGES, normalize_language
from app.services import text_match

REMINDER_UPLOAD_PREFIX = "/static/uploads/reminders/"
REMINDER_UPLOAD_DIR = Path("static/uploads/reminders")

PARTS_OF_DAY = {
    "morning": (5, 12), "breakfast": (5, 11),
    "afternoon": (12, 17), "lunch": (11, 15),
    "evening": (17, 21), "dinner": (18, 22),
    "night": (21, 29), "bedtime": (20, 29), "tonight": (18, 29),
}
NOW_WORDS = ("now", "right now", "at this time", "this time", "next")
MEDICINE_WORDS = {"tablet", "tablets", "pill", "pills", "medicine", "medicines", "medication", "capsule",
                  "capsules", "dose", "syrup", "drops", "inhaler", "insulin", "bp", "sugar", "vitamin"}
STOP_WORDS = {"is", "this", "that", "these", "those", "the", "my", "a", "an", "it", "for", "of", "to", "i",
              "should", "take", "taking", "am", "holding", "what", "right", "correct", "one", "now", "time",
              "me", "you", "can", "do", "did", "need", "supposed", "be", "today", "in", "at", "with", "after", "before"}
# Words that describe rather than name ("the small white pill"): they needn't be in the reminder.
DESCRIPTIVE_WORDS = {"white", "blue", "red", "pink", "yellow", "green", "orange", "brown", "black", "purple",
                     "small", "big", "little", "large", "round", "oval", "long", "half", "strip", "box", "bottle",
                     "packet", "pack", "usual", "daily", "regular", "same", "other", "new", "old"}
GUIDANCE = {"none", "closer", "further", "show_label", "more_light", "hold_still", "show_item"}

# Spoken answers. The Hindi and Telugu texts should be checked by native speakers.
RETRY_ADVICE_TEXT = {
    "en": {
        "closer": "Please bring it a little closer to the camera.",
        "further": "Please hold it a little further from the camera, so all of it fits.",
        "show_label": "Please turn it so the printed name faces the camera.",
        "more_light": "It's a bit dark. Please move nearer a light or a window.",
        "hold_still": "Please hold it still for a moment.",
        "show_item": "I can't see what you're holding. Please hold it up in front of the camera.",
    },
    "hi": {
        "closer": "कृपया इसे कैमरे के थोड़ा पास लाइए।",
        "further": "कृपया इसे कैमरे से थोड़ा दूर रखिए, ताकि पूरा दिखे।",
        "show_label": "कृपया इसे घुमाइए, ताकि छपा हुआ नाम कैमरे की तरफ़ हो।",
        "more_light": "थोड़ा अँधेरा है। कृपया रोशनी या खिड़की के पास आइए।",
        "hold_still": "कृपया इसे एक पल के लिए स्थिर पकड़िए।",
        "show_item": "मुझे दिख नहीं रहा कि आपने क्या पकड़ा है। कृपया इसे कैमरे के सामने रखिए।",
    },
    "te": {
        "closer": "దయచేసి దీన్ని కెమెరాకు కొంచెం దగ్గరగా పట్టుకోండి.",
        "further": "దయచేసి దీన్ని కెమెరా నుండి కొంచెం దూరంగా పట్టుకోండి, మొత్తం కనిపించేలా.",
        "show_label": "దయచేసి దీని మీద ముద్రించిన పేరు కెమెరా వైపు ఉండేలా తిప్పండి.",
        "more_light": "కొంచెం చీకటిగా ఉంది. దయచేసి లైట్ లేదా కిటికీ దగ్గరికి రండి.",
        "hold_still": "దయచేసి ఒక్క క్షణం కదలకుండా పట్టుకోండి.",
        "show_item": "మీరు ఏమి పట్టుకున్నారో నాకు కనిపించడం లేదు. దయచేసి దీన్ని కెమెరా ముందు పట్టుకోండి.",
    },
}
RETRY_ADVICE = RETRY_ADVICE_TEXT["en"]

ANSWER_TEXT = {
    "en": {
        "your_family": "your family", "reminder": "Your reminder is {what}.", "at": " at {when}",
        "cant_check": "I can't check it right now.",
        "unsure_family": "If you're not sure, please check with {family} before taking anything.",
        "yes": "Yes. This looks like the right one: {seen}.",
        "no": "No, I don't think this is it. I can see {seen}.",
        "ask_family": "If you're unsure, please ask {family}.",
        "cant_tell": "I can't tell yet.",
        "i_see": "I can see {seen}.",
        "no_reminder": "I don't have a reminder that tells me what you should have now. Please check with your family.",
        "see_not_sure": "I can see {seen}, but I'm not sure it's the right one.",
        "not_sure": "I'm not sure.",
        "check_before": "Please check with {family} before taking it.",
    },
    "hi": {
        "your_family": "अपने परिवार", "reminder": "आपका रिमाइंडर है: {what}।", "at": ", {when} पर",
        "cant_check": "मैं अभी इसे जाँच नहीं पा रही हूँ।",
        "unsure_family": "अगर आपको पक्का नहीं पता, तो कुछ भी लेने से पहले {family} से पूछ लीजिए।",
        "yes": "हाँ। यह सही वाली लगती है: {seen}।",
        "no": "नहीं, मुझे नहीं लगता कि यह वही है। मुझे {seen} दिख रहा है।",
        "ask_family": "अगर पक्का न हो, तो {family} से पूछ लीजिए।",
        "cant_tell": "मैं अभी ठीक से नहीं बता पा रही हूँ।",
        "i_see": "मुझे {seen} दिख रहा है।",
        "no_reminder": "मेरे पास ऐसा कोई रिमाइंडर नहीं है जो बताए कि आपको अभी क्या लेना है। कृपया अपने परिवार से पूछ लीजिए।",
        "see_not_sure": "मुझे {seen} दिख रहा है, लेकिन पक्का नहीं कि यह सही वाली है।",
        "not_sure": "मुझे पक्का नहीं पता।",
        "check_before": "इसे लेने से पहले {family} से पूछ लीजिए।",
    },
    "te": {
        "your_family": "మీ కుటుంబ సభ్యుల", "reminder": "మీ రిమైండర్: {what}.", "at": ", {when}కి",
        "cant_check": "ఇప్పుడు నేను దీన్ని చూడలేకపోతున్నాను.",
        "unsure_family": "మీకు ఖచ్చితంగా తెలియకపోతే, ఏదైనా వేసుకునే ముందు {family}ని అడగండి.",
        "yes": "అవును. ఇది సరైనదే అనిపిస్తోంది: {seen}.",
        "no": "లేదు, ఇది అది కాదని అనిపిస్తోంది. నాకు {seen} కనిపిస్తోంది.",
        "ask_family": "సందేహంగా ఉంటే, {family}ని అడగండి.",
        "cant_tell": "ఇంకా స్పష్టంగా చెప్పలేను.",
        "i_see": "నాకు {seen} కనిపిస్తోంది.",
        "no_reminder": "మీరు ఇప్పుడు ఏది తీసుకోవాలో చెప్పే రిమైండర్ నా దగ్గర లేదు. దయచేసి మీ కుటుంబ సభ్యులని అడగండి.",
        "see_not_sure": "నాకు {seen} కనిపిస్తోంది, కానీ ఇది సరైనదో కాదో ఖచ్చితంగా తెలియదు.",
        "not_sure": "నాకు ఖచ్చితంగా తెలియదు.",
        "check_before": "దీన్ని వేసుకునే ముందు {family}ని అడగండి.",
    },
}

# Hindi and Telugu words with the English word the matching below uses.
INDIC_TO_ENGLISH = {
    "सुबह": "morning", "सवेरे": "morning", "नाश्ते": "breakfast", "नाश्ता": "breakfast",
    "दोपहर": "afternoon", "शाम": "evening", "रात": "night", "रात्रि": "night", "अभी": "now", "अब": "now",
    "ఉదయం": "morning", "ఉదయపు": "morning", "పొద్దున": "morning", "మధ్యాహ్నం": "afternoon",
    "మధ్యాహ్నపు": "afternoon", "సాయంత్రం": "evening", "సాయంత్రపు": "evening", "రాత్రి": "night",
    "ఇప్పుడు": "now", "టిఫిన్": "breakfast",
}
_CONCEPT_WORDS = {"#medicine": "medicine", "#pressure": "bp"}


def _indic_english(word: str) -> Optional[str]:
    if word in INDIC_TO_ENGLISH:
        return INDIC_TO_ENGLISH[word]
    for known in sorted(INDIC_TO_ENGLISH, key=len, reverse=True):
        stem = known.rstrip("ంుి")
        if len(stem) >= 2 and word.startswith(stem) and len(word) - len(stem) <= 4:
            return INDIC_TO_ENGLISH[known]
    return None


def _words(text: str) -> set:
    """Lowercase words; Hindi and Telugu time-of-day and medicine words also give their English word."""
    out = set()
    for w in text_match.words(text):
        if w.isascii():
            out.update(re.findall(r"[a-z0-9]+", w))
            continue
        if w in text_match.STOP_WORDS:
            continue
        out.add(w)
        english = _indic_english(w)
        if english:
            out.add(english)
        out.update(_CONCEPT_WORDS[c] for c in text_match.concepts(w) if c in _CONCEPT_WORDS)
    return out


def _is_indic(word: str) -> bool:
    return not word.isascii()


def _local_hour(reminder: dict) -> Optional[float]:
    due = reminder.get("due_at")
    if not due:
        return None
    try:
        when = datetime.fromisoformat(due.replace("Z", "+00:00"))
        local = when.astimezone(ZoneInfo(reminder.get("timezone") or "Asia/Kolkata"))
    except Exception:
        return None
    return local.hour + local.minute / 60


def _time_label(reminder: dict) -> Optional[str]:
    hour = _local_hour(reminder)
    if hour is None:
        return None
    h, m = int(hour), round((hour % 1) * 60)
    return f"{(h % 12) or 12}:{m:02d} {'AM' if h < 12 else 'PM'}"


def _is_medicine_reminder(text_words: set) -> bool:
    return bool(text_words & MEDICINE_WORDS or text_words & {"mg", "ml", "mcg", "iu"} or "take" in text_words)


def pick_expected(reminders: List[dict], question: str, now: Optional[datetime] = None) -> Optional[dict]:
    """The reminder a question like "is this my afternoon tablet?" is about, or None."""
    words = _words(question)
    lower = (question or "").lower()
    now = now or datetime.now(timezone.utc)
    part = next((PARTS_OF_DAY[w] for w in PARTS_OF_DAY if w in words), None)
    wants_now = part is None and ("now" in words or any(re.search(rf"\b{re.escape(w)}\b", lower) for w in NOW_WORDS))
    content = words - STOP_WORDS - set(PARTS_OF_DAY)
    asks_medicine = bool(content & MEDICINE_WORDS)
    # Words that name a specific thing ("cough" in "cough syrup") must be in the reminder.
    # Hindi and Telugu words are not required: a Telugu question still finds an English reminder.
    naming = {w for w in content - MEDICINE_WORDS - DESCRIPTIVE_WORDS - set(PARTS_OF_DAY) if not _is_indic(w)}

    best, best_score = None, 0.0
    for r in reminders:
        if r.get("status") == "cancelled":
            continue
        text_words = _words(r.get("text"))
        score = 2.0 * len(content & text_words)
        medicine = _is_medicine_reminder(text_words)
        if asks_medicine and medicine:
            score += 1.5
        hour = _local_hour(r)
        if part and hour is not None:
            start, end = part
            if start <= hour < end or start <= hour + 24 < end:
                score += 3.0
            else:
                score -= 2.0
        if (wants_now or (asks_medicine and not part)) and hour is not None:
            # Closest to the person's current local time (a recent or upcoming dose).
            try:
                local_now = now.astimezone(ZoneInfo(r.get("timezone") or "Asia/Kolkata"))
                gap = abs((local_now.hour + local_now.minute / 60) - hour)
                gap = min(gap, 24 - gap)
                score += max(0.0, 2.0 - gap / 2)
            except Exception:
                pass
        # Only reminders the question is actually about: shared words, a medicine
        # question and a medicine reminder, or "now" questions.
        relevant = bool(content & text_words) or (asks_medicine and medicine) or wants_now
        if naming and not naming & text_words:
            relevant = False
        if relevant and score > best_score:
            best, best_score = r, score
    return best if best_score >= 1.5 else None


def _reference_photo(reminder: Optional[dict]) -> Optional[bytes]:
    url = (reminder or {}).get("image_url") or ""
    if url.startswith(REMINDER_UPLOAD_PREFIX):
        path = REMINDER_UPLOAD_DIR / Path(url).name
        if path.is_file():
            return path.read_bytes()
    return None


def _known_item_photo(objects: List[dict], question: str, expected: Optional[dict]) -> Optional[dict]:
    """An enrolled belonging whose name matches the question or reminder, with its photo."""
    wanted = (_words(question) | _words((expected or {}).get("text"))) - STOP_WORDS - set(PARTS_OF_DAY)
    best, overlap = None, 0
    for obj in objects:
        shared = len(_words(obj.get("name")) & wanted)
        if shared > overlap and obj.get("image_base64", "").startswith("data:image/"):
            best, overlap = obj, shared
    return best


VERDICT_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "verdict": {"type": "STRING", "enum": ["match", "different", "unclear"]},
        "seen": {"type": "STRING", "description": "What the item is, in a few plain words, with any printed name and strength"},
        "label_text": {"type": "STRING", "description": "Name or words printed on the item, exactly as read; empty if none readable"},
        "reason": {"type": "STRING", "description": "One short sentence: why it matches, differs, or is unclear"},
        "guidance": {"type": "STRING", "enum": sorted(GUIDANCE)},
    },
    "required": ["verdict", "seen", "label_text", "reason", "guidance"],
}

PROMPT = """You help an older person with memory loss check that they are holding the right thing.
They asked: "{question}"
{expected}
{known}
Image 1 is what their camera sees now.{refs}

Answer with JSON only:
- verdict "match": the item in image 1 is clearly the expected item: its printed name (and strength, if both show one) matches, or it is plainly identical to the reference photo.
- verdict "different": the item is clearly something else (another medicine name, another object).
- verdict "unclear": anything less certain, including when no item is visible, the label can't be read, or nothing expected was given. For medicines, never guess: say "unclear" unless the printed name matches or it is unmistakably the item in the reference photo.
- guidance: how a retake would help ("closer", "further", "show_label", "more_light", "hold_still", "show_item"), or "none".
Keep "seen" and "reason" short and plain. {language}"""


def _image_part(data: bytes, mime: str = "image/jpeg") -> dict:
    return {"inline_data": {"mime_type": mime, "data": base64.b64encode(data).decode()}}


def _data_url_part(url: str) -> Optional[dict]:
    try:
        header, data = url.split(",", 1)
        return {"inline_data": {"mime_type": header[5:].split(";")[0], "data": data}}
    except ValueError:
        return None


def ask_vision(frame: bytes, question: str, expected: Optional[dict], known: Optional[dict],
               language: str = DEFAULT_LANGUAGE) -> Optional[dict]:
    """Gemini's JSON verdict, or None when it is not configured or fails."""
    if not settings.GEMINI_API_KEY:
        return None
    parts = [None, _image_part(frame)]
    refs = ""
    reference = _reference_photo(expected)
    if reference:
        parts.append(_image_part(reference))
        refs += " Image 2 is the caregiver's photo of the expected item."
    if known and _data_url_part(known["image_base64"]):
        parts.append(_data_url_part(known["image_base64"]))
        refs += f" Image {len(parts) - 1} is the family's photo of their \"{known.get('name')}\"."
    exp_text = (f'Expected, from the family\'s reminder: "{expected["text"]}"'
                + (f" at {_time_label(expected)}" if _time_label(expected) else "") + ".") if expected else \
        "No reminder matched the question, so nothing specific is expected."
    known_text = (f'The family describes their "{known.get("name")}" like this: {known.get("notes") or "no notes"}.'
                  if known else "")
    lang_text = "" if language == DEFAULT_LANGUAGE else \
        f'Write "seen" and "reason" in {LANGUAGES[language]["name"]}; keep "label_text" exactly as printed.'
    parts[0] = {"text": PROMPT.format(question=question, expected=exp_text, known=known_text, refs=refs,
                                      language=lang_text)}
    body = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"temperature": 0, "responseMimeType": "application/json", "responseSchema": VERDICT_SCHEMA},
    }
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_VISION_MODEL}:generateContent"
    try:
        r = requests.post(url, json=body, headers={"x-goog-api-key": settings.GEMINI_API_KEY}, timeout=25)
        r.raise_for_status()
        text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        result = json.loads(text)
    except Exception as e:
        print(f"Item check: vision model unavailable ({type(e).__name__}: {str(e)[:200]})", flush=True)
        return None
    if result.get("verdict") not in ("match", "different", "unclear"):
        return None
    if result.get("guidance") not in GUIDANCE:
        result["guidance"] = "none"
    return result


def _expected_phrase(expected: dict, t: dict) -> str:
    when = _time_label(expected)
    text = expected["text"].rstrip(".।")
    lead = text[0].lower() + text[1:] if text[:1].isupper() and not text[:2].isupper() else text
    return f'"{lead}"' + (t["at"].format(when=when) if when else "")


def compose_answer(result: Optional[dict], expected: Optional[dict], attempt: int = 1,
                   language: str = DEFAULT_LANGUAGE) -> dict:
    """What to say (in en, hi or te), and whether a retake would help."""
    lang = normalize_language(language) or DEFAULT_LANGUAGE
    t, advice = ANSWER_TEXT[lang], RETRY_ADVICE_TEXT[lang]
    family = (expected or {}).get("from_name") or t["your_family"]
    reminder = t["reminder"].format(what=_expected_phrase(expected, t)) if expected else ""
    if result is None:
        say = f'{t["cant_check"]} {reminder} {t["unsure_family"].format(family=family)}'
        return {"verdict": "unclear", "say": " ".join(say.split()), "retry": None}

    seen = (result.get("seen") or "").strip().rstrip(".।")
    guidance = result.get("guidance", "none")
    if result["verdict"] == "match" and expected:
        say = f'{t["yes"].format(seen=seen)} {reminder}'
        retry = None
    elif result["verdict"] == "different":
        say = f'{t["no"].format(seen=seen)} {reminder} {t["ask_family"].format(family=family)}'
        retry = None
    else:
        retry = guidance if guidance in advice and attempt < 2 else None
        if retry:
            say = f'{t["cant_tell"]} {advice[retry]}'
        elif not expected:
            say = (t["i_see"].format(seen=seen) + " " if seen else "") + t["no_reminder"]
        else:
            say = (t["see_not_sure"].format(seen=seen) if seen else t["not_sure"]) + \
                f' {reminder} {t["check_before"].format(family=family)}'

    return {"verdict": result["verdict"] if expected or result["verdict"] != "match" else "unclear",
            "say": " ".join(say.split()), "retry": retry}


def check_item(frame: bytes, question: str, circle_id: str, attempt: int = 1, now: Optional[datetime] = None,
               language: str = DEFAULT_LANGUAGE) -> dict:
    from app.services.memory_service import memory_service
    from app.services.reminder_service import reminder_service

    reminders = reminder_service.list_reminders(circle_id)
    expected = pick_expected(reminders, question, now=now)
    objects = []
    try:
        memory_service.load_model()
        if memory_service.client:
            from app.db.qdrant import circle_filter
            points, _ = memory_service.client.scroll("objects", scroll_filter=circle_filter(circle_id), limit=200,
                                                     with_payload=True, with_vectors=False)
            objects = [p.payload or {} for p in points]
    except Exception as e:
        print(f"Item check: objects not read ({e})", flush=True)
    known = _known_item_photo(objects, question, expected)
    lang = normalize_language(language) or DEFAULT_LANGUAGE
    result = ask_vision(frame, question, expected, known, language=lang)
    answer = compose_answer(result, expected, attempt=attempt, language=lang)
    answer["expected"] = ({"text": expected["text"], "time": _time_label(expected), "from_name": expected.get("from_name"),
                           "image_url": expected.get("image_url")} if expected else None)
    answer["seen"] = (result or {}).get("seen")
    answer["label_text"] = (result or {}).get("label_text")
    return answer
