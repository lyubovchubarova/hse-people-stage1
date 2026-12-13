"""Immutable per-run payload binds all reads and human confirmation to the same data."""

import hashlib
import json


def snapshot_hash(snapshot):
    raw = json.dumps(
        snapshot, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode()
    return hashlib.sha256(raw).hexdigest()
