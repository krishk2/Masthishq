from app.models.user import User
from app.models.memory_quiz import MemoryQuiz
from app.models.task import Task

document_models = [User, MemoryQuiz, Task]

__all__ = ["User", "MemoryQuiz", "Task", "document_models"]
