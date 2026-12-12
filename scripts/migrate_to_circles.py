"""
One-off migration: give data stored before care circles existed an owner.

Before per-user isolation every memory was global. After the upgrade, records
without a circle_id are hidden from everyone. This script assigns those
records to ONE user's care circle, normally the account that created them,
and can move other accounts (e.g. that person's caregivers) into the circle.

    python scripts/migrate_to_circles.py --email patient@example.com                 # dry run
    python scripts/migrate_to_circles.py --email patient@example.com \\
        --join caregiver@example.com --apply                                          # write

The accounts do not need to have signed in since the upgrade.
Old push subscriptions are not migrated: devices subscribe again after sign-in.
"""
import argparse
import os
import secrets
import sys
from datetime import datetime

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core.config import settings
from app.db.qdrant import CIRCLE_KEY
from app.services.auth_service import CARE_CODE_ALPHABET, CARE_CODE_LENGTH

QDRANT_COLLECTIONS = ["faces", "patients", "objects", "text_knowledge", "reminders"]
MONGO_COLLECTIONS = ["tasks", "memory_quizzes"]


# --- MongoDB -------------------------------------------------------------

def mongo_db():
    from pymongo import MongoClient
    if not settings.MONGO_URI:
        sys.exit("MONGO_URI is not set.")
    client = MongoClient(settings.MONGO_URI)
    try:
        return client, client.get_default_database()
    except Exception:
        return client, client.get_database("masthishq")


def find_user(db, email: str) -> dict:
    user = db["users"].find_one({"email": email.strip().lower()}) or db["users"].find_one({"email": email.strip()})
    if not user:
        sys.exit(f"No user with email {email}.")
    return user


def ensure_home_circle(db, user: dict, apply: bool) -> str:
    """Same rule as ensure_user_circle in the app: a legacy account's home circle id is its user id."""
    home = user.get("home_circle_id") or user.get("circle_id") or str(user["_id"])
    if apply:
        if not db["care_circles"].find_one({"circle_id": home}):
            while True:
                code = "".join(secrets.choice(CARE_CODE_ALPHABET) for _ in range(CARE_CODE_LENGTH))
                if not db["care_circles"].find_one({"care_code": code}):
                    break
            db["care_circles"].insert_one({
                "circle_id": home, "care_code": code,
                "created_by": str(user["_id"]), "created_at": datetime.now(),
            })
        updates = {"home_circle_id": home}
        if not user.get("circle_id"):
            updates["circle_id"] = home
        db["users"].update_one({"_id": user["_id"]}, {"$set": updates})
    return home


def migrate_mongo(db, circle_id: str, apply: bool):
    unowned = {CIRCLE_KEY: None}  # matches missing and null
    for name in MONGO_COLLECTIONS:
        count = db[name].count_documents(unowned)
        print(f"  mongo  {name:<15} {count} record(s) without a circle")
        if apply and count:
            db[name].update_many(unowned, {"$set": {CIRCLE_KEY: circle_id}})


# --- Qdrant --------------------------------------------------------------

def qdrant_client():
    """Connect exactly where the app is configured to; never fall back silently."""
    from qdrant_client import QdrantClient
    if settings.QDRANT_MODE == "local":
        return QdrantClient(path=settings.QDRANT_PATH)
    client = QdrantClient(url=settings.get_qdrant_url(), api_key=settings.QDRANT_API_KEY, check_compatibility=False)
    client.get_collections()
    return client


def unowned_filter():
    from qdrant_client.models import Filter, IsEmptyCondition, PayloadField
    return Filter(must=[IsEmptyCondition(is_empty=PayloadField(key=CIRCLE_KEY))])


def migrate_qdrant(circle_id: str, apply: bool):
    client = qdrant_client()
    existing = {c.name for c in client.get_collections().collections}
    for name in QDRANT_COLLECTIONS:
        if name not in existing:
            print(f"  qdrant {name:<15} (missing, skipped)")
            continue
        count = client.count(name, count_filter=unowned_filter(), exact=True).count
        print(f"  qdrant {name:<15} {count} record(s) without a circle")
        if apply and count:
            client.set_payload(
                collection_name=name,
                payload={CIRCLE_KEY: circle_id},
                points=unowned_filter(),
                wait=True,
            )


def main():
    parser = argparse.ArgumentParser(description="Assign pre-isolation data to one user's care circle")
    parser.add_argument("--email", required=True, help="Account that should own the old data")
    parser.add_argument("--join", nargs="*", default=[], metavar="EMAIL",
                        help="Other accounts to move into that care circle (e.g. caregivers)")
    parser.add_argument("--apply", action="store_true", help="Write the changes (default is a dry run)")
    args = parser.parse_args()

    client, db = mongo_db()
    try:
        owner = find_user(db, args.email)
        circle_id = owner.get("circle_id") or ensure_home_circle(db, owner, apply=False)
        print(f"{'Applying' if args.apply else 'Dry run'}: old records -> care circle of {args.email}")
        ensure_home_circle(db, owner, args.apply)

        for email in args.join:
            member = find_user(db, email)
            print(f"  user   {email} joins the circle")
            if args.apply:
                ensure_home_circle(db, member, apply=True)
                db["users"].update_one({"_id": member["_id"]}, {"$set": {CIRCLE_KEY: circle_id}})

        migrate_qdrant(circle_id, args.apply)
        migrate_mongo(db, circle_id, args.apply)
    finally:
        client.close()
    print("Done." if args.apply else "Nothing written. Re-run with --apply to make these changes.")


if __name__ == "__main__":
    main()
