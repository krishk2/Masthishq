"""
Check that conversation sessions persist in Qdrant per user and never leak
between users or care circles. Uses throwaway ids; run from the repo root:

    python -m scripts.dev.verify_qdrant_session
"""
import uuid

from app.services.conversation_service import conversation_service, ConversationService


def test_qdrant_session_persistence():
    print("\n--- Testing per-user Qdrant sessions ---")
    run = uuid.uuid4().hex[:8]
    alice, bob = f"verify-alice-{run}", f"verify-bob-{run}"
    circle_a, circle_b = f"verify-circle-a-{run}", f"verify-circle-b-{run}"

    conversation_service.set_user_identity(alice, circle_a, "Alice")
    conversation_service.update_context(alice, circle_a, {"name": "AliceTopic", "notes": "private to Alice"})
    conversation_service.append_exchange(alice, circle_a, "Who is Ravi?", "Ravi is your son.")

    conversation_service.set_user_identity(bob, circle_b, "Bob")

    # Same user, fresh service instance: state comes back from Qdrant.
    fresh = ConversationService()
    assert fresh.get_user_identity(alice, circle_a)["name"] == "Alice"
    assert fresh.get_context(alice, circle_a)["name"] == "AliceTopic"
    print("✅ Alice's session survives a restart")

    # Another user sees none of it.
    assert fresh.get_user_identity(bob, circle_b)["name"] == "Bob"
    assert fresh.get_context(bob, circle_b) == {}
    assert fresh.get_circle_history(circle_b) == []
    print("✅ Bob cannot see Alice's context or history")

    # Alice's own session is not readable through another circle.
    assert fresh.get_context(alice, circle_b) == {}
    print("✅ A session is bound to its care circle")

    assert len(fresh.get_circle_history(circle_a)) == 2
    print("✅ Circle history holds only circle A's messages")

    for uid, cid in ((alice, circle_a), (bob, circle_b)):
        conversation_service.clear_context(uid, cid)
    print("\n✅ Verification complete")


if __name__ == "__main__":
    test_qdrant_session_persistence()
