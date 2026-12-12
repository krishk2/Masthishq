"""
Pick the care circle a maintenance script reads from or writes to.

All memories are private to a care circle, so seed / debug scripts must say
whose data they touch:

    python scripts/seed_data.py --email someone@example.com   # that user's circle
    python scripts/seed_data.py --circle <circle_id>
    MASTHISHQ_CIRCLE_ID=<circle_id> python scripts/seed_data.py
"""
import argparse
import os
import sys

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


def add_circle_args(parser: argparse.ArgumentParser) -> argparse.ArgumentParser:
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--email", help="Use the current care circle of the user with this email")
    group.add_argument("--circle", help="Care circle id")
    return parser


def circle_for_email(email: str) -> str:
    """Look up a user's current care circle directly in MongoDB."""
    from pymongo import MongoClient
    from app.core.config import settings

    if not settings.MONGO_URI:
        sys.exit("MONGO_URI is not set; use --circle instead of --email.")
    client = MongoClient(settings.MONGO_URI)
    try:
        try:
            db = client.get_default_database()
        except Exception:
            db = client.get_database("masthishq")
        user = db["users"].find_one({"email": email.strip().lower()}) or db["users"].find_one({"email": email.strip()})
        if not user:
            sys.exit(f"No user with email {email}.")
        # Accounts from before care circles get their user id as circle id on
        # their next sign-in (see ensure_user_circle), so that id is safe to use.
        return user.get("circle_id") or user.get("home_circle_id") or str(user["_id"])
    finally:
        client.close()


def resolve_circle(args: argparse.Namespace) -> str:
    if getattr(args, "circle", None):
        return args.circle
    if getattr(args, "email", None):
        return circle_for_email(args.email)
    env = os.getenv("MASTHISHQ_CIRCLE_ID")
    if env:
        return env
    sys.exit("Say whose care circle to use: --email <user email>, --circle <id>, or MASTHISHQ_CIRCLE_ID.")


def circle_from_cli(description: str = "") -> str:
    parser = add_circle_args(argparse.ArgumentParser(description=description))
    return resolve_circle(parser.parse_args())
