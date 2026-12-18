"""
Memory search in English, Hindi and Telugu, without loading a model.

Keyword search (BM25) must find facts from Hindi and Telugu questions on its own,
so the dense model is replaced by one that gives every text the same vector.
Also covers re-encoding stored vectors when TEXT_EMBED_MODEL changes.
"""

import json

import pytest
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams

from app.services import text_embedder as te
from app.services import text_match as tm
from app.services.semantic_memory import SemanticMemoryService

CIRCLE = "circle-a"


class FlatEmbedder(te.TextEmbedder):
    """Same vector for every text, so only keyword search decides the order."""

    def __init__(self, name="flat-test", dim=4):
        self.name, self.spec, self.model, self.encoded = name, te.ModelSpec(dim=dim, floor=0.0), object(), []

    def load(self):
        return self.model

    def _encode(self, texts, prefix):
        self.encoded.extend(texts)
        return [[1.0] + [0.0] * (self.spec.dim - 1) for _ in texts]


# --- Words, sound keys, glossary ---------------------------------------------------

def test_indic_words_stay_whole():
    assert tm.words("प्रिया कौन है?") == ["प्रिया", "कौन", "है"]
    assert tm.words("ప్రియ ఎవరు?") == ["ప్రియ", "ఎవరు"]
    assert tm.words("Who is Priya?") == ["who", "is", "priya"]


@pytest.mark.parametrize("names", [
    ("Priya", "प्रिया", "ప్రియ"),
    ("Arjun", "अर्जुन", "అర్జున్"),
    ("Lakshmi", "Laxmi", "लक्ष्मी", "లక్ష్మి"),
    ("Mehta", "मेहता", "మెహతా"),
    ("Chandra", "चंद्रा", "చంద్ర"),
    ("Rahul", "राहुल", "రాహుల్"),
])
def test_a_name_has_one_sound_key_in_every_script(names):
    keys = {tm.sound_key(tm.normalize(n)) for n in names}
    assert len(keys) == 1, keys


def test_different_names_have_different_keys():
    assert tm.sound_key("priya") != tm.sound_key("arjun")


@pytest.mark.parametrize("word, concept", [
    ("grandson", "#grandson"), ("पोता", "#grandson"), ("మనవడు", "#grandson"),
    ("మనవడికి", "#grandson"),          # with an ending: "to the grandson"
    ("glasses", "#glasses"), ("चश्मा", "#glasses"), ("కళ్ళద్దాలు", "#glasses"),
    ("keys", "#keys"), ("चाबियाँ", "#keys"), ("తాళాలు", "#keys"),
    ("pills", "#medicine"), ("दवाइयाँ", "#medicine"), ("మందులు", "#medicine"),
    ("teacher", "#work"), ("ఉద్యోగం", "#work"),
    ("అమ్మకు", "#mother"), ("అమ్మాయి", "#daughter"),
])
def test_glossary(word, concept):
    assert concept in tm.concepts(tm.normalize(word))


def test_a_whole_word_beats_a_shorter_stem():
    assert tm.concepts("అన్నం") == ("#food",)       # rice, not అన్న (brother)
    assert tm.concepts("అన్న") == ("#brother",)


def test_stop_words_are_dropped():
    assert tm.content_words("मेरा पोता कौन है?") == ["पोता"]
    assert tm.content_words("నా కళ్ళద్దాలు ఎక్కడ ఉన్నాయి?") == ["కళ్ళద్దాలు"]


# --- Search -----------------------------------------------------------------------

@pytest.fixture
def memory():
    service = SemanticMemoryService()
    service.embedder = FlatEmbedder(dim=4)
    service.client = QdrantClient(":memory:")
    service._ensure_collection = lambda: None
    service._migrated = True
    service.client.create_collection("text_knowledge", vectors_config=VectorParams(size=4, distance=Distance.COSINE))
    for person in [
        {"name": "Priya", "relation": "Daughter", "notes": "She lives ten minutes away and visits every evening."},
        {"name": "Arjun", "relation": "Grandson", "notes": "He is studying for his exams and loves cricket."},
        {"name": "Dr. Mehta", "relation": "Doctor", "notes": "Family doctor at Sunrise Clinic."},
        {"name": "Reading glasses", "relation": "Personal Belonging", "notes": "Kept on the bedside table."},
    ]:
        service.learn_person(person, CIRCLE)
    service.replace_profile_facts(["I was a school teacher for 32 years."], "Asha", "u1", CIRCLE)
    service.learn_person({"name": "Medicine box", "relation": "Personal Belonging",
                          "notes": "మందుల పెట్టె వంటగది అలమారలో ఉంటుంది."}, CIRCLE)
    return service


@pytest.mark.parametrize("question, expected", [
    ("Who is Priya?", "Priya"),
    ("प्रिया कौन है?", "Priya"),
    ("ప్రియ ఎవరు?", "Priya"),
    ("मेरा पोता कौन है?", "Arjun"),
    ("నా మనవడు ఎవరు?", "Arjun"),
    ("अर्जुन को क्या पसंद है?", "Arjun"),
    ("मेरा चश्मा कहाँ है?", "Reading glasses"),
    ("నా కళ్ళద్దాలు ఎక్కడ ఉన్నాయి?", "Reading glasses"),
    ("डॉक्टर मेहता कौन हैं?", "Dr. Mehta"),
    ("What was my job?", "Asha"),
    ("నేను ఏ ఉద్యోగం చేసేదాన్ని?", "Asha"),
    ("मेरी दवाइयाँ कहाँ रखी हैं?", "Medicine box"),
    ("Where is the medicine box?", "Medicine box"),
])
def test_keyword_search_alone_finds_the_fact(memory, question, expected):
    found = [r["payload"] for r in memory.search_bm25(question, CIRCLE)]
    assert found and found[0]["name"] == expected, [f["text"] for f in found]


def test_hybrid_search_keeps_the_keyword_match(memory):
    # The flat model ranks every fact alike, so the keyword match must still be in the top 3.
    for question, expected in [("मेरा पोता कौन है?", "Arjun"), ("నా కళ్ళద్దాలు ఎక్కడ ఉన్నాయి?", "Reading glasses")]:
        assert expected in [f["name"] for f in memory.search_knowledge(question, CIRCLE)]


def test_search_stays_in_the_circle(memory):
    memory.learn_person({"name": "Priya", "relation": "Neighbour", "notes": "Another family's Priya."}, "circle-b")
    found = memory.search_knowledge("प्रिया कौन है?", CIRCLE, limit=12)
    assert found and all(f.get("relation") != "Neighbour" for f in found)


def test_stored_facts_name_their_model(memory):
    points, _ = memory.client.scroll("text_knowledge", limit=50, with_payload=True)
    assert points and {p.payload[te.EMBED_MODEL_KEY] for p in points} == {"flat-test"}


def test_e5_gets_its_prefixes():
    e5 = te.TextEmbedder("intfloat/multilingual-e5-small")
    seen = []
    e5._encode = lambda texts, prefix: seen.append((prefix, texts)) or [[0.0]] * len(texts)
    e5.query("who is priya")
    e5.passage("Priya is my daughter.")
    assert seen == [("query: ", ["who is priya"]), ("passage: ", ["Priya is my daughter."])]


def test_keep_uses_a_margin_below_the_best():
    e5 = te.TextEmbedder("intfloat/multilingual-e5-small")
    kept = e5.keep([{"score": s} for s in (0.80, 0.86, 0.75, 0.65)])
    assert [r["score"] for r in kept] == [0.86, 0.80]


def test_unknown_model_is_refused():
    with pytest.raises(ValueError):
        te.TextEmbedder("no-such-model")


# --- Re-encoding stored vectors ------------------------------------------------------

def _old_points(client, dim):
    client.create_collection("reminders", vectors_config=VectorParams(size=dim, distance=Distance.COSINE))
    client.upsert("reminders", points=[
        PointStruct(id=1, vector=[0.5] * dim, payload={"text": "Take the BP tablet", "status": "pending"}),
        PointStruct(id=2, vector=[0.5] * dim, payload={"text": "Tea with Lakshmi", "status": "notified"}),
    ])


def test_migration_re_encodes_old_vectors_once():
    client, embedder = QdrantClient(":memory:"), FlatEmbedder(dim=4)
    _old_points(client, 4)
    assert te.migrate_collection(client, "reminders", embedder) == 2
    assert sorted(embedder.encoded) == ["Take the BP tablet", "Tea with Lakshmi"]
    points = {p.id: p for p in client.retrieve("reminders", ids=[1, 2], with_vectors=True)}
    assert points[1].payload == {"text": "Take the BP tablet", "status": "pending", te.EMBED_MODEL_KEY: "flat-test"}
    assert points[2].payload["status"] == "notified"
    assert points[1].vector == pytest.approx([1.0, 0.0, 0.0, 0.0])
    assert te.migrate_collection(client, "reminders", embedder) == 0   # nothing left to do


def test_migration_to_a_new_vector_size_keeps_a_backup(tmp_path, monkeypatch):
    monkeypatch.setattr(te, "BACKUP_DIR", tmp_path)
    client, embedder = QdrantClient(":memory:"), FlatEmbedder(dim=4)
    _old_points(client, 8)
    assert te.migrate_collection(client, "reminders", embedder) == 2
    assert client.get_collection("reminders").config.params.vectors.size == 4
    assert client.count("reminders").count == 2
    backup = json.loads(next(tmp_path.glob("reminders-*.json")).read_text(encoding="utf-8"))
    assert sorted(p["payload"]["text"] for p in backup) == ["Take the BP tablet", "Tea with Lakshmi"]
