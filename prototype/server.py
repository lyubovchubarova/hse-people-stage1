#!/usr/bin/env python3
"""Loopback-only synthetic demo. Not SSO. Restart discards comments and audit."""
import argparse
import http.cookies
import http.server
import json
import mimetypes
import pathlib
import re
import secrets
import time
import urllib.parse
from engine.app import Store, AppError
from engine.fixtures import ROLES
from engine.schema import parse_json

WEB = pathlib.Path(__file__).resolve().parent / "web"
MAX_BODY = 8192
SESSION_TTL = 8 * 3600


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "SyntheticStage2/0.2"

    def log_message(self, *args):
        pass

    def reply(self, status, payload, cookie=None):
        raw = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.security_headers()
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(raw)

    def security_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        )

    def verify_host(self):
        if self.headers.get("Host") != f"127.0.0.1:{self.server.server_port}":
            raise AppError(403, "host_denied")
        origin = self.headers.get("Origin")
        expected = f"http://127.0.0.1:{self.server.server_port}"
        if origin is not None and origin != expected:
            raise AppError(403, "origin_denied")
        if self.command == "POST" and origin != expected:
            raise AppError(403, "origin_required")

    def session(self, create=False, role="coordinator"):
        cookie = http.cookies.SimpleCookie()
        try:
            cookie.load(self.headers.get("Cookie", ""))
        except http.cookies.CookieError:
            raise AppError(401, "invalid_session")
        token = (
            cookie["hse_demo_session"].value if "hse_demo_session" in cookie else None
        )
        with self.server.store.lock:
            record = self.server.store.sessions.get(token)
            if record and record["expires"] > time.monotonic():
                return record, None
            if not create:
                raise AppError(401, "session_required")
            token = secrets.token_urlsafe(32)
            record = {
                "actor": role,
                "csrf": secrets.token_urlsafe(32),
                "expires": time.monotonic() + SESSION_TTL,
            }
            # Bound memory; demo sessions are ephemeral and intentionally not a production identity system.
            self.server.store.sessions = {
                key: value
                for key, value in self.server.store.sessions.items()
                if value["expires"] > time.monotonic()
            }
            if len(self.server.store.sessions) >= 1000:
                raise AppError(422, "session_limit")
            self.server.store.sessions[token] = record
            return (
                record,
                f"hse_demo_session={token}; Path=/; HttpOnly; SameSite=Strict; Max-Age={SESSION_TTL}",
            )

    def bootstrap(self, record):
        return {
            **self.server.store.bootstrap(record["actor"]),
            "csrf_token": record["csrf"],
        }

    def body(self, keys):
        if self.headers.get("Transfer-Encoding"):
            raise AppError(422, "unsupported_transfer_encoding")
        if self.headers.get("Content-Type", "").split(";")[0] != "application/json":
            raise AppError(422, "json_required")
        try:
            length = int(self.headers.get("Content-Length", "-1"))
        except ValueError:
            raise AppError(422, "invalid_body_length") from None
        if length < 0 or length > MAX_BODY:
            self.close_connection = True
            raise AppError(422, "body_limit")
        self.connection.settimeout(5)
        try:
            raw = self.rfile.read(length)
            if len(raw) != length:
                raise ValueError()
            body = parse_json(raw)
        except Exception:
            raise AppError(422, "invalid_json") from None
        if not isinstance(body, dict) or set(body) != set(keys):
            raise AppError(422, "invalid_body_schema")
        return body

    def do_GET(self):
        self.dispatch()

    def do_POST(self):
        self.dispatch()

    def dispatch(self):
        try:
            self.verify_host()
            path = urllib.parse.urlsplit(self.path).path
            if self.command == "GET" and path == "/api/bootstrap":
                record, cookie = self.session(create=True)
                return self.reply(200, self.bootstrap(record), cookie)
            if self.command == "POST" and path == "/api/session":
                body = self.body(["role"])
                role = body["role"]
                if not isinstance(role, str) or role not in ROLES:
                    raise AppError(422, "invalid_demo_role")
                # Explicit demo selector rotates the bearer session; body actor is never used elsewhere.
                old_cookie = self.headers.get("Cookie", "")
                (
                    self.headers.replace_header("Cookie", "")
                    if "Cookie" in self.headers
                    else None
                )
                record, cookie = self.session(create=True, role=role)
                (
                    self.headers.replace_header("Cookie", old_cookie)
                    if "Cookie" in self.headers
                    else None
                )
                return self.reply(200, self.bootstrap(record), cookie)
            if path.startswith("/api/"):
                record, _ = self.session()
                actor = record["actor"]
                store = self.server.store
                if self.command == "POST" and not secrets.compare_digest(
                    self.headers.get("X-CSRF-Token", ""), record["csrf"]
                ):
                    raise AppError(403, "csrf_denied")
                if self.command == "GET" and path == "/api/audit":
                    return self.reply(200, store.audit_for(actor))
                match = re.fullmatch(r"/api/requests/(REL-\d+)(/reviews)?", path)
                if match:
                    request_id, suffix = match.groups()
                    if self.command == "GET":
                        return self.reply(
                            200,
                            (
                                store.reviews_for(actor, request_id)
                                if suffix
                                else store.detail(actor, request_id)
                            ),
                        )
                    if suffix and self.command == "POST":
                        body = self.body(["expected_version", "mode"])
                        return self.reply(
                            200,
                            store.review(
                                actor,
                                request_id,
                                body["expected_version"],
                                body["mode"],
                            ),
                        )
                match = re.fullmatch(
                    r"/api/reviews/(run-[a-f0-9]+)(/(confirm|reject))?", path
                )
                if match:
                    rid, _, action = match.groups()
                    if self.command == "GET" and action is None:
                        return self.reply(200, store.review_detail(actor, rid))
                    if self.command == "POST" and action == "confirm":
                        body = self.body(["expected_version", "comment"])
                        return self.reply(
                            200,
                            store.confirm(
                                actor, rid, body["expected_version"], body["comment"]
                            ),
                        )
                    if self.command == "POST" and action == "reject":
                        body = self.body(["reason"])
                        return self.reply(200, store.reject(actor, rid, body["reason"]))
                raise AppError(404, "route_not_found")
            if self.command != "GET":
                raise AppError(404, "route_not_found")
            relative = urllib.parse.unquote(path).lstrip("/") or "index.html"
            candidate = (WEB / relative).resolve()
            if (
                not candidate.is_relative_to(WEB.resolve())
                or any(part.startswith(".") for part in pathlib.Path(relative).parts)
                or not candidate.is_file()
            ):
                raise AppError(404, "file_not_found")
            raw = candidate.read_bytes()
            self.send_response(200)
            self.send_header(
                "Content-Type",
                mimetypes.guess_type(candidate)[0] or "application/octet-stream",
            )
            self.send_header("Content-Length", str(len(raw)))
            self.security_headers()
            self.end_headers()
            self.wfile.write(raw)
        except AppError as error:
            self.reply(
                error.status, {"error": {"code": error.code, "message": error.message}}
            )
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception:
            self.reply(
                500,
                {
                    "error": {
                        "code": "internal_error",
                        "message": "Локальная ошибка сервера",
                    }
                },
            )


def make_server(port=8782):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.daemon_threads = True
    server.store = Store()
    return server


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8782)
    args = parser.parse_args()
    server = make_server(args.port)
    print(
        f"Synthetic demo (NOT SSO): http://127.0.0.1:{server.server_port}", flush=True
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
