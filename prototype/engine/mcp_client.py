import json
import pathlib
import selectors
import subprocess
import sys
import tempfile
import time
from .schema import parse_json
from .snapshot import snapshot_hash


class MCPClient:
    def __init__(self, server, actor, request_id, version, snapshot=None):
        self.server = server
        self.counter = 0
        self.proc = None
        self.snapshot_dir = None
        command = [
            sys.executable,
            str(pathlib.Path(__file__).resolve().parents[1] / "mcp_server.py"),
            "--server",
            server,
            "--actor",
            actor,
            "--request",
            request_id,
            "--version",
            str(version),
        ]
        if snapshot is not None:
            self.snapshot_dir = tempfile.TemporaryDirectory(prefix="hse-stage2-mcp-")
            path = pathlib.Path(self.snapshot_dir.name) / "scope.json"
            path.write_text(json.dumps(snapshot, ensure_ascii=False), encoding="utf-8")
            path.chmod(0o600)
            command.extend(
                ["--snapshot", str(path), "--snapshot-hash", snapshot_hash(snapshot)]
            )
        command.insert(1, "-B")
        self.proc = subprocess.Popen(
            command,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            bufsize=0,
        )
        try:
            reply = self.rpc(
                "initialize",
                {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "hse-stage2-harness", "version": "0.2.0"},
                },
            )
            if reply.get("protocolVersion") != "2025-11-25":
                raise ValueError("protocol_mismatch")
            self.send({"jsonrpc": "2.0", "method": "notifications/initialized"})
            self.tools = self.rpc("tools/list", {})["tools"]
        except Exception:
            self.close()
            raise

    def send(self, message):
        self.proc.stdin.write((json.dumps(message, ensure_ascii=False) + "\n").encode())
        self.proc.stdin.flush()

    def rpc(self, method, params, timeout=5):
        self.counter += 1
        self.send(
            {"jsonrpc": "2.0", "id": self.counter, "method": method, "params": params}
        )
        deadline = time.monotonic() + max(0, timeout)
        data = bytearray()
        with selectors.DefaultSelector() as selector:
            selector.register(self.proc.stdout, selectors.EVENT_READ)
            while b"\n" not in data:
                if time.monotonic() >= deadline:
                    raise TimeoutError("mcp_timeout")
                if not selector.select(max(0, deadline - time.monotonic())):
                    raise TimeoutError("mcp_timeout")
                chunk = self.proc.stdout.read(1)
                if not chunk:
                    raise ValueError("mcp_eof")
                data.extend(chunk)
                if len(data) > 65536:
                    raise ValueError("mcp_output_limit")
        response = parse_json(data)
        if (
            response.get("jsonrpc") != "2.0"
            or response.get("id") != self.counter
            or "error" in response
        ):
            raise ValueError("mcp_protocol_error")
        return response["result"]

    def call(self, name, args, timeout=5):
        response = self.rpc(
            "tools/call", {"name": name, "arguments": args}, timeout=timeout
        )
        if response.get("isError"):
            raise ValueError("mcp_tool_error")
        content = response.get("content", [])
        if len(content) != 1 or content[0].get("type") != "text":
            raise ValueError("mcp_content_error")
        return parse_json(content[0]["text"])

    def close(self):
        if self.proc:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()
            for stream in [self.proc.stdin, self.proc.stdout]:
                if stream:
                    stream.close()
            self.proc = None
        if self.snapshot_dir:
            self.snapshot_dir.cleanup()
            self.snapshot_dir = None

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()
