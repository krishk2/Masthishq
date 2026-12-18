"""
Re-make the face embeddings of everyone already enrolled, with the current face
pipeline (YuNet + 5-point alignment, embed_version 2). Embeddings made by the old
pipeline (Haar crop) don't compare well with new ones, so without this people
enrolled earlier would be recognised less often.

For each point in the faces and patients collections, the photo is taken from:
  1. photo_file in its payload (enrolments from now on record it),
  2. otherwise the only enrolment photo saved under that person's name in the
     circle's folder (photo/enrolled/<circle>/<Name>_<id>.jpg); with several, the
     one saved closest in time to the enrolment,
  3. otherwise the 300 px copy stored in the payload (image_base64).
If no face is found in any of them, the point is left as it is and listed, so a
caregiver can add a new photo.

Old vectors are written to a backup file first, so the change can be undone with
--restore <file>.

Usage (from the repository root):
  python -m scripts.reembed_faces --dry-run     # report only
  python -m scripts.reembed_faces               # back up, then update
  python -m scripts.reembed_faces --restore photo/face_vector_backups/face_vectors_<time>.json
"""
import argparse
import base64
import json
import sys
from datetime import datetime
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from app.db.qdrant import CIRCLE_KEY, get_qdrant_client  # noqa: E402
from app.services.face_service import EMBED_VERSION, face_service  # noqa: E402

ENROLL_DIR = Path("photo/enrolled")  # as in app/routers/recognition.py


def _safe_name(name: str) -> str:
    """Same as app/routers/recognition.py (not imported: it loads every AI service)."""
    return "".join(ch if ch.isalnum() else "_" for ch in name)[:60] or "person"

COLLECTIONS = ("faces", "patients")
# Inside photo/ (git-ignored): face vectors are as personal as the photos themselves.
BACKUP_DIR = ROOT / "photo" / "face_vector_backups"


def _all_points(client, collection):
    offset = None
    while True:
        points, offset = client.scroll(collection_name=collection, limit=64, offset=offset,
                                       with_payload=True, with_vectors=True)
        yield from points
        if offset is None:
            return


def _parse_time(value):
    try:
        return datetime.fromisoformat(str(value)).timestamp()
    except (TypeError, ValueError):
        return None


def _candidate_files(payload):
    """Enrolment photos on disk that may belong to this point, best first."""
    circle = payload.get(CIRCLE_KEY)
    folder = (ROOT / ENROLL_DIR / circle) if circle else None
    if not folder or not folder.is_dir():
        return []
    if payload.get("photo_file"):
        named = folder / Path(payload["photo_file"]).name
        return [named] if named.is_file() else []
    files = sorted(folder.glob(f"{_safe_name(payload.get('name') or '')}_*.jpg"))
    when = _parse_time(payload.get("timestamp"))
    if when is not None and len(files) > 1:
        files.sort(key=lambda f: abs(f.stat().st_mtime - when))
    return files


def _thumbnail_image(payload):
    data = payload.get("image_base64") or ""
    if "," in data:
        data = data.split(",", 1)[1]
    if not data:
        return None
    try:
        raw = np.frombuffer(base64.b64decode(data), np.uint8)
        return face_service.cv2.imdecode(raw, face_service.cv2.IMREAD_COLOR)
    except Exception:
        return None


def new_embedding(payload):
    """(embedding, source) or (None, reason)."""
    for path in _candidate_files(payload)[:1]:
        result = face_service.analyze_photo(str(path))
        if result["embedding"]:
            return result["embedding"], f"photo {path.name}"
    image = _thumbnail_image(payload)
    if image is not None:
        result = face_service.analyze_image(image)
        if result["embedding"]:
            return result["embedding"], "stored 300 px copy"
    return None, "no face found in the saved photo"


def restore(client, backup_file):
    from qdrant_client.models import PointVectors
    data = json.loads(Path(backup_file).read_text(encoding="utf-8"))
    for item in data["points"]:
        client.update_vectors(collection_name=item["collection"],
                              points=[PointVectors(id=item["id"], vector=item["vector"])])
        client.set_payload(collection_name=item["collection"], points=[item["id"]],
                           payload={"embed_version": item.get("embed_version", 1)})
    print(f"Restored {len(data['points'])} vectors from {backup_file}.")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--dry-run", action="store_true", help="report what would change, change nothing")
    parser.add_argument("--force", action="store_true", help="also redo points already at the current version")
    parser.add_argument("--restore", metavar="BACKUP", help="put back the vectors from a backup file")
    args = parser.parse_args(argv)

    client = get_qdrant_client()
    if client is None:
        sys.exit("Qdrant is not reachable; check QDRANT_URL / QDRANT_API_KEY in .env.")
    if args.restore:
        restore(client, args.restore)
        return

    from qdrant_client.models import PointVectors
    face_service.load_models()
    backup, updates, skipped, failed = [], [], 0, []
    for collection in COLLECTIONS:
        try:
            points = list(_all_points(client, collection))
        except Exception as e:
            print(f"{collection}: could not read ({e})")
            continue
        for point in points:
            payload = point.payload or {}
            if payload.get("embed_version") == EMBED_VERSION and not args.force:
                skipped += 1
                continue
            vector, source = new_embedding(payload)
            label = f"{collection}/{payload.get('name', '?')} ({str(point.id)[:8]})"
            if vector is None:
                failed.append(f"{label}: {source}")
                continue
            old = point.vector if isinstance(point.vector, list) else None
            similarity = float(np.dot(old, vector) / (np.linalg.norm(old) * np.linalg.norm(vector) + 1e-9)) if old else None
            print(f"  {label}: from {source}" + (f", old/new similarity {similarity:.2f}" if similarity is not None else ""))
            backup.append({"collection": collection, "id": point.id, "vector": old,
                           "embed_version": payload.get("embed_version", 1)})
            updates.append((collection, point.id, vector))

    print(f"\n{len(updates)} to update, {skipped} already current, {len(failed)} without a usable face.")
    for line in failed:
        print(f"  needs a new photo: {line}")
    if args.dry_run or not updates:
        if args.dry_run:
            print("Dry run: nothing changed.")
        return

    BACKUP_DIR.mkdir(exist_ok=True)
    backup_file = BACKUP_DIR / f"face_vectors_{datetime.now():%Y%m%d_%H%M%S}.json"
    backup_file.write_text(json.dumps({"made": datetime.now().isoformat(), "points": backup}), encoding="utf-8")
    print(f"Old vectors saved to {backup_file}")

    for collection, point_id, vector in updates:
        client.update_vectors(collection_name=collection, points=[PointVectors(id=point_id, vector=vector)])
        client.set_payload(collection_name=collection, points=[point_id], payload={"embed_version": EMBED_VERSION})
    print(f"Updated {len(updates)} face embeddings.")
    return backup_file


if __name__ == "__main__":
    main()
