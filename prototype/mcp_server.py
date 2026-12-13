#!/usr/bin/env python3
"""Read-only newline-delimited MCP JSON-RPC server. Trusted scope comes from argv."""
import argparse
import json
import pathlib
import sys
from engine.fixtures import scoped, public_request, DOCUMENTS, POLICY
from engine.snapshot import snapshot_hash
from engine.schema import TOOLS, validate, parse_json

PROTOCOL = "2025-11-25"


def serve(server, actor, request_id, version, snapshot=None):
    documents = snapshot["documents"] if snapshot else DOCUMENTS.get(request_id, [])
    policy = snapshot["policy"] if snapshot else POLICY

    def bound_request():
        if snapshot is None:
            return scoped(actor, request_id, version)
        request = snapshot["request"]
        if (
            request["id"] != request_id
            or request["version"] != version
            or actor not in request["scope_roles"]
        ):
            raise PermissionError("scope_denied")
        return request

    initialized = False
    negotiated = False
    for raw in iter(lambda: sys.stdin.buffer.readline(16385), b""):
        message = None
        try:
            if len(raw) > 16384:
                raise ValueError("message_limit")
            message = parse_json(raw)
            if message.get("jsonrpc") != "2.0":
                raise ValueError("invalid_jsonrpc")
            method = message.get("method")
            params = message.get("params", {})
            if method == "initialize":
                if negotiated or params.get("protocolVersion") != PROTOCOL:
                    raise ValueError("protocol_mismatch")
                bound_request()
                result = {
                    "protocolVersion": PROTOCOL,
                    "capabilities": {"tools": {"listChanged": False}},
                    "serverInfo": {"name": "synthetic-" + server, "version": "0.2.0"},
                }
                negotiated = True
            elif method == "notifications/initialized":
                if not negotiated:
                    raise ValueError("not_negotiated")
                initialized = True
                continue
            elif method == "ping":
                result = {}
            elif not initialized:
                raise ValueError("not_initialized")
            elif method == "tools/list":
                result = {
                    "tools": [
                        {
                            "name": name,
                            "description": tool["description"],
                            "inputSchema": tool["inputSchema"],
                            "annotations": {
                                "readOnlyHint": True,
                                "destructiveHint": False,
                                "idempotentHint": True,
                                "openWorldHint": False,
                            },
                        }
                        for name, tool in TOOLS.items()
                        if tool["server"] == server
                    ]
                }
            elif method == "tools/call":
                name = params.get("name")
                args = params.get("arguments", {})
                if name not in TOOLS or TOOLS[name]["server"] != server:
                    raise ValueError("tool_denied")
                validate(args, TOOLS[name]["inputSchema"])
                request = bound_request()
                if name == "requests.get_request":
                    payload = {
                        "request": public_request(request),
                        "source_ids": [f"request:{request_id}:v{version}"],
                    }
                elif name == "documents.list_documents":
                    payload = {
                        "documents": [
                            {k: v for k, v in doc.items() if k != "content"}
                            for doc in documents
                        ],
                        "source_ids": [f"manifest:{request_id}:v{version}"],
                    }
                elif name == "documents.read_document":
                    doc = next(
                        (x for x in documents if x["id"] == args["document_id"]), None
                    )
                    if doc is None:
                        raise PermissionError("document_scope_denied")
                    payload = {
                        "document": doc,
                        "untrusted": True,
                        "source_ids": [f"document:{doc['id']}:v{doc['version']}"],
                    }
                else:
                    payload = {"policy": policy, "source_ids": [policy["id"]]}
                result = {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps(payload, ensure_ascii=False),
                        }
                    ],
                    "isError": False,
                }
            else:
                if "id" in message:
                    print(
                        json.dumps(
                            {
                                "jsonrpc": "2.0",
                                "id": message["id"],
                                "error": {
                                    "code": -32601,
                                    "message": "Method not found",
                                },
                            }
                        ),
                        flush=True,
                    )
                continue
            if "id" in message:
                print(
                    json.dumps(
                        {"jsonrpc": "2.0", "id": message["id"], "result": result},
                        ensure_ascii=False,
                    ),
                    flush=True,
                )
        except Exception as error:
            if isinstance(message, dict) and "id" not in message:
                continue
            print(
                json.dumps(
                    {
                        "jsonrpc": "2.0",
                        "id": message.get("id") if isinstance(message, dict) else None,
                        "error": {"code": -32602, "message": type(error).__name__},
                    }
                ),
                flush=True,
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--server", choices=["requests", "documents", "policy"], required=True
    )
    parser.add_argument("--actor", required=True)
    parser.add_argument("--request", required=True)
    parser.add_argument("--version", type=int, required=True)
    parser.add_argument("--snapshot")
    parser.add_argument("--snapshot-hash")
    args = parser.parse_args()
    snapshot = None
    if args.snapshot:
        snapshot = parse_json(pathlib.Path(args.snapshot).read_text(encoding="utf-8"))
        if snapshot_hash(snapshot) != args.snapshot_hash:
            raise SystemExit("snapshot_hash_mismatch")
    serve(args.server, args.actor, args.request, args.version, snapshot)
