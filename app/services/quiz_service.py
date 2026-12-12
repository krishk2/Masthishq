from app.services.memory_service import memory_service
from app.services.llm_service import llm_service
import random
from difflib import SequenceMatcher
from app.models.memory_quiz import MemoryQuiz
from app.models.user import User

class QuizService:
    async def generate_daily_quiz(self, circle_id: str):
        """
        Generates 5 questions based on random memories from the care circle.
        """
        questions = []
        
        # 1. Fetch Random Memories
        memories = memory_service.get_random_memories(circle_id, limit=5)
        
        if not memories:
             # Fallback if no memories exist yet
             return []

        # 2. Generate Questions
        for mem in memories:
            # Add context type hint for LLM if missing
            if "_source_collection" in mem:
                mem["context_type"] = "person" if mem["_source_collection"] in ["faces", "patients"] else "object"

            q = llm_service.generate_quiz_question(mem)
            if q:
                questions.append(q)
                
        return questions

    async def submit_quiz(self, data: dict, caregiver_id: str, circle_id: str):
        # 1. Calculate Score (Semantic Similarity)
        # TODO: Upgrade to LLM-based evaluation for nuanced answers
        expected = data.get("expected_answer", "").lower()
        actual = data.get("patient_response", "").lower()
        
        similarity = SequenceMatcher(None, expected, actual).ratio()
        
        # 2. Save Result
        quiz = MemoryQuiz(
            circle_id=circle_id,
            patient_id=data.get("patient_id"),
            caregiver_id=caregiver_id,
            question=data.get("question"),
            expected_answer=data.get("expected_answer"),
            patient_response=data.get("patient_response"),
            accuracy_score=similarity,
            context_type=data.get("context_type", "general"),
            media_url=data.get("media_url")
        )
        await quiz.insert()
        
        return {
            "score": similarity,
            "message": "Excellent!" if similarity > 0.8 else "Good try." if similarity > 0.5 else "Needs practice.",
            "quiz_id": str(quiz.id)
        }

    async def get_stats(self, circle_id: str, patient_id: str = None):
        # Last 50 quizzes in this care circle (optionally for one patient)
        query = {"circle_id": circle_id}
        if patient_id:
            query["patient_id"] = patient_id
        quizzes = await MemoryQuiz.find(query).sort("-timestamp").limit(50).to_list()
        
        if not quizzes:
            return {"average_score": 0, "total_quizzes": 0, "history": []}
            
        total_score = sum(q.accuracy_score for q in quizzes)
        avg_score = total_score / len(quizzes)
        
        return {
            "average_score": round(avg_score, 2),
            "total_quizzes": len(quizzes),
            "history": [
                {
                    "date": q.timestamp.strftime("%Y-%m-%d %H:%M"),
                    "score": round(q.accuracy_score, 2),
                    "type": q.context_type
                } for q in quizzes
            ]
        }

quiz_service = QuizService()
