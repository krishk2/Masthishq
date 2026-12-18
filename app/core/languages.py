"""
The languages Masthishq speaks: English, Hindi and Telugu.

A user's saved language (User.language) is the default. A question written in
Devanagari or Telugu script is answered in that language whatever is saved, so a
family that mixes languages still gets a reply in the one just spoken.

The Hindi and Telugu texts here should be checked by native speakers.
"""

from typing import Optional

DEFAULT_LANGUAGE = "en"

LANGUAGES = {
    "en": {"name": "English", "native": "English", "voice": "en-IN-NeerjaNeural", "locale": "en-IN",
           "reply": "Reply in simple English."},
    "hi": {"name": "Hindi", "native": "हिन्दी", "voice": "hi-IN-SwaraNeural", "locale": "hi-IN",
           "reply": "Reply in simple, everyday Hindi written in Devanagari script. Keep names as they are."},
    "te": {"name": "Telugu", "native": "తెలుగు", "voice": "te-IN-ShrutiNeural", "locale": "te-IN",
           "reply": "Reply in simple, everyday Telugu written in Telugu script. Keep names as they are."},
}

# Replies that do not come from the language model.
PHRASES = {
    "no_memory": {
        "en": "I don't have any memories or notes about that in your personal circle yet. Would you like me to remember them for you?",
        "hi": "मेरे पास अभी इसके बारे में कोई याद या नोट नहीं है। क्या आप चाहेंगे कि मैं इसे याद रखूँ?",
        "te": "దీని గురించి నా దగ్గర ఇంకా ఏ జ్ఞాపకం గానీ నోట్ గానీ లేదు. నేను దీన్ని గుర్తుంచుకోవాలా?",
    },
    "that_is": {
        "en": "That is {name}.",
        "hi": "यह {name} हैं।",
        "te": "వీరు {name}.",
    },
    "that_is_relation": {
        "en": "That is {name}, your {relation}.",
        "hi": "यह {name} हैं, आपके {relation}।",
        "te": "వీరు {name}, మీ {relation}.",
    },
    "reminder_set": {
        "en": "I have set a reminder: {what}.",
        "hi": "मैंने याद दिलाने के लिए रख लिया है: {what}।",
        "te": "నేను గుర్తు చేస్తాను: {what}.",
    },
}


def normalize_language(value: Optional[str]) -> Optional[str]:
    """'te', 'te-IN', 'Telugu' -> 'te'. None for anything else."""
    if not value:
        return None
    v = value.strip().lower()
    for code, info in LANGUAGES.items():
        if v == code or v.startswith(code + "-") or v == info["name"].lower():
            return code
    return None


def script_language(text: str) -> Optional[str]:
    """'hi' or 'te' when the text is written in Devanagari or Telugu script."""
    hi = te = 0
    for ch in text or "":
        o = ord(ch)
        if 0x0900 <= o < 0x0980:
            hi += 1
        elif 0x0C00 <= o < 0x0C80:
            te += 1
    if not (hi or te):
        return None
    return "te" if te >= hi else "hi"


def reply_language(text: str, *preferences: Optional[str]) -> str:
    """The language to answer in: the script of the text, else the first valid preference."""
    found = script_language(text)
    if found:
        return found
    for p in preferences:
        code = normalize_language(p)
        if code:
            return code
    return DEFAULT_LANGUAGE


def phrase(key: str, language: str, **values) -> str:
    texts = PHRASES[key]
    return texts.get(language, texts[DEFAULT_LANGUAGE]).format(**values)


__all__ = ["LANGUAGES", "DEFAULT_LANGUAGE", "normalize_language", "script_language", "reply_language", "phrase"]
