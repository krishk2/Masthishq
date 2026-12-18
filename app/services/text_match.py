"""
Keyword matching for English, Hindi and Telugu.

The keyword half of memory search (BM25) works on tokens. This module turns text
into tokens that match across the three languages:

* words: letters, digits and the vowel signs and virama that Devanagari and
  Telugu words are built from, so "प्रिया" stays one word instead of breaking
  into pieces;
* a sound key for each word (~pry), so a name written in another script still
  matches: Priya, प्रिया and ప్రియ all give ~pry;
* a concept for words in a small glossary (#grandson), so "मेरा पोता" and
  "నా మనవడు" find "Arjun is my grandson."

The Hindi and Telugu glossary entries should be checked by native speakers.
"""

import re
import unicodedata
from typing import Dict, Iterable, List, Tuple

# --- Words --------------------------------------------------------------------

_JOINERS = dict.fromkeys(map(ord, "​‌‍⁠﻿"))


def normalize(text: str) -> str:
    """NFC, lowercase, zero-width joiners removed."""
    return unicodedata.normalize("NFC", text or "").translate(_JOINERS).lower()


def words(text: str) -> List[str]:
    """Runs of letters, digits and combining marks (vowel signs, virama, nukta)."""
    out, current = [], []
    for ch in normalize(text):
        if unicodedata.category(ch)[0] in "LMN":
            current.append(ch)
        elif current:
            out.append("".join(current))
            current = []
    if current:
        out.append("".join(current))
    return out


STOP_WORDS = frozenset("""
a an the is am are was were be been my me i you your he she it his her its we our they their
of to in on at for with and or but this that these those what who whom whose where when which
how do does did have has had can could will would should please tell show about there here
""".split()) | frozenset("""
है हैं था थी थे हूँ हूं हो का की के को में से पर और या यह वह ये वो मेरा मेरी मेरे मैं मुझे
तुम आप कौन क्या कहाँ कहां कब कैसे क्यों बताओ बताइए बताइये दिखाओ
నా నేను నాకు నువ్వు మీరు ఎవరు ఏమిటి ఏంటి ఎక్కడ ఎప్పుడు ఎలా ఉంది ఉన్నాయి ఉన్నారు ఇది అది
ఈ ఆ ఏమి ఏం మరియు లో కి కు చెప్పు చెప్పండి చూపించు
""".split())


def content_words(text: str) -> List[str]:
    return [w for w in words(text) if w not in STOP_WORDS]


# --- Sound keys -----------------------------------------------------------------
#
# Devanagari (U+0900) and Telugu (U+0C00) put the same letters at the same
# offsets in their blocks, so one table serves both. Consonants map to a Latin
# letter with aspiration dropped and dental/retroflex merged; vowel signs and the
# virama are skipped, because the key keeps consonants only.

_INDIC_BLOCKS = (0x0900, 0x0C00)
_INDIC = {
    0x02: "n",  # anusvara: संजय -> s n j y
    **dict.fromkeys(range(0x05, 0x15), "a"),  # independent vowels
    0x15: "k", 0x16: "k", 0x17: "g", 0x18: "g", 0x19: "n",
    0x1A: "c", 0x1B: "c", 0x1C: "j", 0x1D: "j", 0x1E: "n",
    0x1F: "t", 0x20: "t", 0x21: "d", 0x22: "d", 0x23: "n",
    0x24: "t", 0x25: "t", 0x26: "d", 0x27: "d", 0x28: "n", 0x29: "n",
    0x2A: "p", 0x2B: "f", 0x2C: "b", 0x2D: "b", 0x2E: "m",
    0x2F: "y", 0x30: "r", 0x31: "r", 0x32: "l", 0x33: "l", 0x34: "l",
    0x35: "v", 0x36: "s", 0x37: "s", 0x38: "s", 0x39: "h",
    # Devanagari letters with nukta: क़ ख़ ग़ ज़ ड़ ढ़ फ़ य़
    0x58: "k", 0x59: "k", 0x5A: "g", 0x5B: "j", 0x5C: "d", 0x5D: "d", 0x5E: "f", 0x5F: "y",
    0x60: "a", 0x61: "a",
    **{0x66 + d: str(d) for d in range(10)},  # digits
}

# Applied in order. A "c" not followed by "h" is a k (Carol); "ch" is the च of Chandra.
_LATIN_RULES = (
    (r"ksh|x", "ks"), (r"ck|q", "k"), (r"c(?!h)", "k"), (r"sh", "s"), (r"ch", "c"),
    (r"th", "t"), (r"dh", "d"), (r"kh", "k"), (r"gh", "g"), (r"ph", "f"), (r"bh", "b"),
    (r"jh", "j"), (r"z", "j"), (r"w", "v"),
)
_VOWELS = set("aeiou")


def _latin_key(word: str) -> str:
    plain = "".join(c for c in unicodedata.normalize("NFKD", word) if c.isascii() and c.isalnum())
    if not plain:
        return ""
    for pattern, new in _LATIN_RULES:
        plain = re.sub(pattern, new, plain)
    head = "a" if plain[0] in _VOWELS else plain[0]
    return head + "".join(c for c in plain[1:] if c not in _VOWELS)


def _indic_key(word: str) -> str:
    out = []
    for ch in word:
        code = ord(ch)
        for base in _INDIC_BLOCKS:
            if base <= code < base + 0x80:
                letter = _INDIC.get(code - base)
                if letter and not (letter == "a" and out):
                    out.append(letter)
                break
        else:
            if ch.isascii() and ch.isalnum():
                out.append(ch)
    return "".join(out)


def _is_indic(word: str) -> bool:
    return any(0x0900 <= ord(c) < 0x0980 or 0x0C00 <= ord(c) < 0x0C80 for c in word)


def sound_key(word: str) -> str:
    """Consonant key that is the same for a name in Latin, Devanagari or Telugu script."""
    key = _indic_key(word) if _is_indic(word) else _latin_key(word)
    return re.sub(r"(.)\1+", r"\1", key)  # collapse doubled letters: Ammu/अम्मु -> am


# --- Glossary --------------------------------------------------------------------
#
# Each line: concept: English words | Hindi words | Telugu words (and a few common
# romanised forms). A word may belong to more than one concept.

_GLOSSARY_TEXT = """
mother: mother mom mum mummy amma maa | माँ मां माता मम्मी अम्मा | అమ్మ తల్లి
father: father dad daddy papa appa nanna | पिता पापा पिताजी बाबूजी | నాన్న తండ్రి
son: son sons beta | बेटा बेटे बेटों पुत्र | కొడుకు కొడుకులు కుమారుడు అబ్బాయి koduku
daughter: daughter daughters beti | बेटी बेटियाँ बेटियां पुत्री | కూతురు కూతుళ్లు కుమార్తె అమ్మాయి kuthuru
grandson grandchild: grandson grandsons pota | पोता पोते नाती | మనవడు మనుమడు manavadu
granddaughter grandchild: granddaughter granddaughters poti | पोती पोतियाँ नातिन | మనవరాలు మనుమరాలు manavaralu
grandchild: grandchild grandchildren grandkids | | మనవళ్లు మనుమలు
wife: wife | पत्नी बीवी | భార్య
husband: husband | पति | భర్త
brother: brother brothers bhai | भाई भैया | అన్న అన్నయ్య తమ్ముడు సోదరుడు
sister: sister sisters didi | बहन दीदी | అక్క చెల్లి చెల్లెలు సోదరి
friend: friend friends | दोस्त मित्र सहेली | స్నేహితుడు స్నేహితురాలు ఫ్రెండ్
doctor: doctor dr | डॉक्टर डाक्टर वैद्य | డాక్టర్ వైద్యుడు
nurse: nurse | नर्स | నర్సు నర్స్
neighbour: neighbour neighbor neighbours neighbors | पड़ोसी | పొరుగువారు పొరుగింటి
aunt: aunt aunty auntie | चाची मौसी बुआ मामी | అత్త పిన్ని
uncle: uncle | चाचा मामा मौसा फूफा | మామయ్య బాబాయ్ బాబాయి
inlaw: daughterinlaw soninlaw | बहू दामाद | కోడలు అల్లుడు
glasses: glasses spectacles specs chashma | चश्मा चश्मे ऐनक | కళ్లజోడు కళ్ళజోడు కళ్ళద్దాలు కళ్లద్దాలు అద్దాలు
keys: key keys chabi | चाबी चाबियाँ चाबियां चाभी | తాళం తాళాలు తాళంచెవి తాళంచెవులు
medicine: medicine medicines medication tablet tablets pill pills dawa dawai | दवा दवाई दवाइयाँ दवाइयां गोली गोलियाँ गोलियां | మందు మందులు మాత్ర మాత్రలు టాబ్లెట్ టాబ్లెట్లు
phone: phone mobile | फ़ोन फोन मोबाइल | ఫోన్ మొబైల్
wallet: wallet purse | बटुआ पर्स | పర్సు పర్స్
water: water paani | पानी | నీళ్ళు నీళ్లు నీరు
tea: tea chai | चाय | టీ చాయ్
food: food meal lunch dinner breakfast | खाना भोजन नाश्ता | భోజనం అన్నం టిఫిన్
home: home house address | घर पता | ఇల్లు ఇంటి ఇంట్లో చిరునామా
work: job jobs work worked career profession occupation retired teacher taught teaching engineer clerk farmer officer business shopkeeper | नौकरी काम पेशा रिटायर शिक्षक अध्यापक टीचर पढ़ाती पढ़ाता | ఉద్యోగం పని వృత్తి ఉపాధ్యాయుడు ఉపాధ్యాయురాలు టీచర్
birth: born birthday birth | जन्म जन्मदिन पैदा | పుట్టిన పుట్టినరోజు జన్మదినం
photo: photo photos picture pictures album | फोटो फ़ोटो तस्वीर तस्वीरें एल्बम | ఫోటో ఫోటోలు చిత్రం ఆల్బమ్
book: book books | किताब किताबें | పుస్తకం పుస్తకాలు
walk: walk | सैर टहलना | నడక
pressure: bp pressure | बीपी | బీపీ
"""


def _parse_glossary(text: str) -> Dict[str, Tuple[str, ...]]:
    table: Dict[str, Tuple[str, ...]] = {}
    for line in text.strip().splitlines():
        head, _, body = line.partition(":")
        concepts = tuple("#" + c for c in head.split())
        for word in body.replace("|", " ").split():
            key = normalize(word)
            table[key] = tuple(dict.fromkeys(table.get(key, ()) + concepts))
    return table


GLOSSARY = _parse_glossary(_GLOSSARY_TEXT)


def _strip_ending(word: str) -> str:
    """The word without its final vowel sign or nasal mark: మనవడు -> మనవడ, बेटियाँ -> बेटिय."""
    while word and unicodedata.category(word[-1]) in ("Mn", "Mc") and word[-1] not in "\u094d\u0c4d":
        word = word[:-1]
    return word


def _build_stems() -> Dict[str, Tuple[str, ...]]:
    stems = {w: c for w, c in GLOSSARY.items() if _is_indic(w)}
    for word, found in list(stems.items()):
        stem = _strip_ending(word)
        if len(stem) >= 2:
            stems.setdefault(stem, found)  # a whole word wins: అన్న stays "brother", not అన్నం's stem
    return stems


_STEMS = _build_stems()
_STEM_ORDER = sorted(_STEMS, key=len, reverse=True)
_MAX_SUFFIX = 4  # code points a Hindi or Telugu ending may add: మనవడికి, అమ్మకు, बेटों


def concepts(word: str) -> Tuple[str, ...]:
    """Glossary concepts of one word, allowing plural -s and short Indic endings."""
    if word in GLOSSARY:
        return GLOSSARY[word]
    if word.endswith("s") and word[:-1] in GLOSSARY:
        return GLOSSARY[word[:-1]]
    if _is_indic(word):
        for stem in _STEM_ORDER:
            if word.startswith(stem) and len(word) - len(stem) <= _MAX_SUFFIX:
                return _STEMS[stem]
    return ()


# --- Tokens for BM25 ----------------------------------------------------------------

def tokenize(text: str, extra: Iterable[str] = ()) -> List[str]:
    """Words, their sound keys (~) and glossary concepts (#) of text and of extra fields."""
    tokens: List[str] = []
    for word in content_words(" ".join([text or "", *extra])):
        tokens.append(word)
        key = sound_key(word)
        if len(key) >= 2 and not key.isdigit():
            tokens.append("~" + key)
        tokens.extend(concepts(word))
    return tokens


__all__ = ["normalize", "words", "content_words", "sound_key", "concepts", "tokenize", "GLOSSARY", "STOP_WORDS"]
