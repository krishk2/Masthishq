import random
from app.services.llm_service import llm_service
from app.services.semantic_memory import semantic_memory

class BiographerService:
    def __init__(self):
        # A simple list of "core" facts we want to know about the user
        self.core_topics = [
            "birthplace",
            "childhood_home",
            "father's name",
            "mother's name",
            "favorite_food",
            "school_name",
            "first_job",
            "spouse_name",
            "wedding_location"
        ]
    
    def detect_gaps(self) -> str:
        """
        Scans memory to find what we don't know yet.
        Returns a topic to ask about.
        """
        # In a real system, we'd query Qdrant for existence of these keys.
        # For this prototype, we'll pick a random one and ask the LLM if we know it.
        # Efficient hack: Just pick a topic and ask.
        
        topic = random.choice(self.core_topics)
        return topic

    def generate_question(self, user_name: str = "friend") -> str:
        """
        Generates a question to ask the user to fill a memory gap.
        """
        topic = self.detect_gaps()
        
        # Check if we already know it (Mock check or simple search)
        # results = semantic_memory.search_knowledge(f"My {topic} is")
        # if results: return None # We know it, try another (not implemented for simplicity)

        prompt = (
            f"You are a biographer. The user is {user_name}. "
            f"You want to know about their '{topic}'. "
            "Ask a gentle, engaging question to get this information. "
            "Example: 'I was wondering, where did you grow up?'"
        )
        
        question = llm_service.generate_response("Generate question", {"name": user_name}, override_prompt=prompt)
        return question

    def process_answer(self, user_text: str, topic: str, circle_id: str, name: str = "User"):
        """
        Extracts the fact from the answer and saves it to the speaker's care circle.
        """
        # extracting is hard without context, so we just save the whole text as a bio fact for now.
        semantic_memory.learn_person({
            "name": name,
            "relation": "Self",
            "notes": f"{topic}: {user_text}"
        }, circle_id=circle_id)
        return "Thanks for sharing that with me. I've remembered it."

biographer_service = BiographerService()
