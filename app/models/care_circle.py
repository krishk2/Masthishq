from datetime import datetime
from typing import Optional
from beanie import Document, Indexed
from pydantic import Field


class CareCircle(Document):
    """
    A care circle is the unit of data ownership: one patient and the family
    and caregivers who look after them. Everything stored in Masthishq is
    tagged with a circle_id, and every read is filtered by it.

    Members join a circle with its care code.
    """
    circle_id: Indexed(str, unique=True)
    care_code: Indexed(str, unique=True)
    created_by: str  # user id of the creator
    created_at: datetime = Field(default_factory=datetime.now)
    # Family's IANA timezone (e.g. "Asia/Kolkata"). Reminder times without an
    # explicit timezone are read in it; unset means Asia/Kolkata.
    timezone: Optional[str] = None
    # Set only for "sample family" circles: deleted with all their data after this time.
    sample_expires_at: Optional[datetime] = None

    class Settings:
        name = "care_circles"


__all__ = ["CareCircle"]
