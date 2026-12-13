#!/usr/bin/env python3
"""One actual model run. Emits sanitized synthetic evidence, never raw CLI events."""
import argparse
import json
import pathlib
import time
from engine.app import Store
from engine.model import CodexModel


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--request", choices=["REL-1042", "REL-1043"], default="REL-1042"
    )
    parser.add_argument("--output", default="evidence/harness-live-smoke.json")
    args = parser.parse_args()
    model = CodexModel()
    store = Store()
    started = time.monotonic()
    baseline = store.review("coordinator", args.request, 1, "rules")
    result = store.review("coordinator", args.request, 1, "agent", model)
    evidence = {
        "experiment": "actual-codex-cli-model-selected-mcp-tools",
        "synthetic_only": True,
        "request_id": args.request,
        "duration_seconds": round(time.monotonic() - started, 2),
        "baseline": baseline,
        "agent": result,
        "cli_event_summaries": model.event_summaries,
        "audit": store.audit_for("coordinator"),
        "limitations": [
            "demo selector is not SSO",
            "in-memory audit is append-only through application API but not durable/tamper-proof",
            "source membership validates provenance, not semantic truth",
            "CLI read-only sandbox is not full OS/container isolation; model CLI tools disabled and unexpected tool events rejected",
        ],
    }
    target = pathlib.Path(args.output)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(
        json.dumps(
            {
                "evidence": str(target.resolve()),
                "mode": result["review"]["mode"],
                "fallback_reason": result["review"]["fallback_reason"],
                "tool_calls": len(result["tool_calls"]),
                "duration_seconds": evidence["duration_seconds"],
                "cli_event_summaries": model.event_summaries,
            },
            ensure_ascii=False,
        )
    )
    return 0 if result["review"]["mode"] == "agent" else 2


if __name__ == "__main__":
    raise SystemExit(main())
