#!/usr/bin/env python3
"""Trusted Node worker bridge. Reads one scoped synthetic snapshot; emits one safe JSON result."""
import datetime
import json
import sys
import time
from engine.harness import AgentHarness
from engine.model import CodexModel


def main():
    raw = sys.stdin.buffer.read(131073)
    if len(raw) > 131072:
        raise ValueError("bridge_input_limit")
    payload = json.loads(raw)
    snapshot = payload["snapshot"]
    actor = payload["principal_id"]
    request = snapshot["request"]
    run_id = payload["job_id"]
    mode = payload["mode"]
    if actor not in request["scope_roles"]:
        raise ValueError("bridge_scope_denied")
    sources = [
        f"request:{request['id']}:v{request['version']}",
        f"manifest:{request['id']}:v{request['version']}",
        snapshot["policy"]["id"],
    ]
    present = {doc["kind"] for doc in snapshot["documents"]}
    missing = [kind for kind in request["required_kinds"] if kind not in present]
    issues = [
        {
            "code": "MISSING_DOCUMENT",
            "text": "Отсутствует документ: " + kind,
            "source_ids": sources[1:],
        }
        for kind in missing
    ]
    baseline = {
        "summary": "Формальная проверка: "
        + ("комплект неполный." if missing else "требуемые виды представлены.")
        + " Семантическая проверка текста не выполнена.",
        "missing": missing,
        "issues": issues,
        "draft_comment": (
            ("Просьба дополнить комплект: " + ", ".join(missing) + ".")
            if missing
            else "Просьба проверить согласованность текста и сроков в документах."
        ),
        "source_ids": sources,
    }
    audit = []
    model = CodexModel(start_new_session=False)
    calls = []
    reason = None
    data = baseline
    effective = mode
    if mode == "agent":

        def log(event_type, **kwargs):
            audit.append(
                {
                    "run_id": run_id,
                    "principal": actor,
                    "actor": actor,
                    "request_id": request["id"],
                    "type": event_type,
                    **kwargs,
                }
            )

        harness = AgentHarness(
            actor, request["id"], request["version"], model, log, snapshot=snapshot
        )
        try:
            result = harness.run()
            result.pop("decision_trace", None)
            data = {**result, "missing": missing}
            data["issues"] = issues + result["issues"]
            data["source_ids"] = sorted(set(sources + result["source_ids"]))
        except Exception as error:
            known = {
                "provider_unavailable",
                "model_timeout",
                "model_process_failed",
                "unexpected_cli_tool_event",
                "model_event_limit",
                "model_stderr_limit",
                "model_error_diagnostic",
                "model_event_json",
                "model_output_missing_or_large",
                "model_error",
                "source_forgery",
                "claim_source_forgery",
                "unsupported_claim",
                "tool_denied",
                "call_budget",
                "round_budget",
                "context_limit",
                "run_timeout",
                "decision_shape",
                "mcp_error",
                "manifest_mismatch",
            }
            effective = "rules_fallback"
            reason = (
                str(error) if str(error) in known else "invalid_model_or_tool_response"
            )
            audit.append(
                {
                    "run_id": run_id,
                    "principal": actor,
                    "actor": actor,
                    "type": "rules_fallback",
                    "status": "fallback",
                    "detail": {"reason": reason},
                }
            )
        calls = harness.tool_calls
    created = datetime.datetime.now(datetime.timezone.utc).isoformat()
    review = {
        "id": run_id,
        "request_id": request["id"],
        "request_version": request["version"],
        "mode": effective,
        **data,
        "advisory_only": True,
        "created_at": created,
        "status": "proposed",
        "fallback_reason": reason,
    }
    print(
        json.dumps(
            {
                "review": review,
                "tool_calls": calls,
                "audit": audit,
                "model_event_summaries": model.event_summaries,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print(json.dumps({"error": "bridge_rejected_input_or_execution"}))
        raise SystemExit(1)
