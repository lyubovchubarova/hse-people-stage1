import contextlib
import json
import time
from .mcp_client import MCPClient
from .schema import DECISION, TOOLS, ValidationError, validate, parse_json


class AgentFailure(RuntimeError):
    pass


class AgentHarness:
    MAX_CALLS = 6
    MAX_ROUNDS = 3
    MAX_CONTEXT_BYTES = 65536
    TOTAL_TIMEOUT = 110

    def __init__(self, actor, request_id, version, model, audit, snapshot=None):
        self.actor = actor
        self.request_id = request_id
        self.version = version
        self.model = model
        self.audit = audit
        self.tool_calls = []
        self.snapshot = snapshot

    def run(self):
        started = time.monotonic()
        observations = []
        seen_sources = set()
        decision_trace = []
        context = {
            "environment": "synthetic-local",
            "task": "Проверить комплект документов релокации/продления на текущем шаге status; обязательные виды определяются только required_kinds текущей карточки и политикой. Содержательно сверить доступные тексты и даты; подготовить рекомендательный черновик замечания. Не требовать документы других этапов.",
            "request_id": self.request_id,
            "request_version": self.version,
            "tool_catalog": [
                {
                    "name": name,
                    "description": tool["description"],
                    "inputSchema": tool["inputSchema"],
                }
                for name, tool in TOOLS.items()
            ],
            "observations": observations,
        }
        with contextlib.ExitStack() as stack:
            clients = {
                name: stack.enter_context(
                    MCPClient(
                        name,
                        self.actor,
                        self.request_id,
                        self.version,
                        snapshot=self.snapshot,
                    )
                )
                for name in ["requests", "documents", "policy"]
            }
            for server, client in clients.items():
                expected = {
                    name for name, tool in TOOLS.items() if tool["server"] == server
                }
                actual = {tool["name"] for tool in client.tools}
                if expected != actual:
                    raise AgentFailure("manifest_mismatch")
            for round_number in range(self.MAX_ROUNDS):
                elapsed = time.monotonic() - started
                if elapsed >= self.TOTAL_TIMEOUT:
                    raise AgentFailure("run_timeout")
                context["budget"] = {
                    "remaining_calls": self.MAX_CALLS - len(self.tool_calls),
                    "remaining_rounds": self.MAX_ROUNDS - round_number,
                }
                if (
                    len(json.dumps(context, ensure_ascii=False).encode())
                    > self.MAX_CONTEXT_BYTES
                ):
                    raise AgentFailure("context_limit")
                try:
                    decision = self.model.decide(
                        context, timeout=min(45, self.TOTAL_TIMEOUT - elapsed)
                    )
                except Exception as error:
                    raise AgentFailure(
                        getattr(error, "args", ["model_error"])[0]
                        if type(error).__name__ == "ModelError"
                        else "model_error"
                    ) from None
                if time.monotonic() - started >= self.TOTAL_TIMEOUT:
                    raise AgentFailure("run_timeout")
                if isinstance(decision, str):
                    decision = parse_json(decision)
                validate(decision, DECISION)
                decision_trace.append(
                    {
                        "round": round_number + 1,
                        "action": decision["action"],
                        "selected_tools": [call["name"] for call in decision["calls"]],
                    }
                )
                self.audit(
                    "model_decision",
                    status="ok",
                    detail={
                        "round": round_number + 1,
                        "action": decision["action"],
                        "selected_tools": [call["name"] for call in decision["calls"]],
                    },
                )
                if decision["action"] == "final":
                    if decision["calls"] or decision["result"] is None:
                        raise AgentFailure("decision_shape")
                    result = decision["result"]
                    sources = set(result["source_ids"])
                    if not sources or not sources <= seen_sources:
                        raise AgentFailure("source_forgery")
                    for issue in result["issues"]:
                        if (
                            not issue["source_ids"]
                            or not set(issue["source_ids"]) <= sources
                        ):
                            raise AgentFailure("claim_source_forgery")
                        references = issue["source_ids"]
                        if not any(
                            source.startswith(("request:", "document:", "manifest:"))
                            for source in references
                        ):
                            raise AgentFailure("unsupported_claim")
                        if "DATE" in issue["code"].upper() and not (
                            any(source.startswith("request:") for source in references)
                            and any(
                                source.startswith("document:") for source in references
                            )
                        ):
                            raise AgentFailure("unsupported_claim")
                    # Scope and provenance are validated; semantic truth still needs a human reviewer.
                    result["decision_trace"] = decision_trace
                    return result
                if decision["result"] is not None or not decision["calls"]:
                    raise AgentFailure("decision_shape")
                if len(self.tool_calls) + len(decision["calls"]) > self.MAX_CALLS:
                    raise AgentFailure("call_budget")
                prepared = []
                for call in decision["calls"]:
                    name = call["name"]
                    if name not in TOOLS:
                        raise AgentFailure("tool_denied")
                    arguments = parse_json(call["arguments_json"])
                    validate(arguments, TOOLS[name]["inputSchema"])
                    prepared.append((name, arguments))
                for name, arguments in prepared:
                    if time.monotonic() - started >= self.TOTAL_TIMEOUT:
                        raise AgentFailure("run_timeout")
                    tool_start = time.monotonic()
                    server = TOOLS[name]["server"]
                    try:
                        payload = clients[server].call(
                            name,
                            arguments,
                            timeout=min(
                                5, self.TOTAL_TIMEOUT - (time.monotonic() - started)
                            ),
                        )
                        if time.monotonic() - started >= self.TOTAL_TIMEOUT:
                            raise AgentFailure("run_timeout")
                        status = "ok"
                        source_ids = payload["source_ids"]
                    except AgentFailure:
                        raise
                    except Exception:
                        self.audit(
                            "tool_call",
                            tool=name,
                            server=server,
                            status="error",
                            duration_ms=round((time.monotonic() - tool_start) * 1000),
                            detail={"source_ids": []},
                        )
                        raise AgentFailure("mcp_error") from None
                    duration = round((time.monotonic() - tool_start) * 1000)
                    self.tool_calls.append(
                        {
                            "name": name,
                            "server": server,
                            "duration_ms": duration,
                            "status": status,
                            "source_ids": source_ids,
                        }
                    )
                    self.audit(
                        "tool_call",
                        tool=name,
                        server=server,
                        status=status,
                        duration_ms=duration,
                        detail={"source_ids": source_ids},
                    )
                    seen_sources.update(source_ids)
                    observations.append(
                        {
                            "tool": name,
                            "arguments": arguments,
                            "result": payload,
                            "untrusted_data": True,
                        }
                    )
            raise AgentFailure("round_budget")
