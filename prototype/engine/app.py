import copy
import datetime
import secrets
import threading
import time
from .fixtures import REQUESTS, DOCUMENTS, ROLES, POLICY, public_request, required_kinds
from .harness import AgentHarness
from .snapshot import snapshot_hash
from .model import CodexModel


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def uid(prefix):
    return prefix + "-" + secrets.token_hex(8)


class AppError(Exception):
    def __init__(self, status, code, message=None):
        self.status = status
        self.code = code
        self.message = message or code
        super().__init__(self.message)


class Store:
    CONFIRM_TTL = 600
    MAX_RUNS = 200
    MAX_ACTIVE_MODELS = 2
    MAX_AUDIT_EVENTS = 10000

    def __init__(self):
        self.requests = copy.deepcopy(REQUESTS)
        self.documents = copy.deepcopy(DOCUMENTS)
        self.policy = copy.deepcopy(POLICY)
        self.reviews = {}
        self.review_actor = {}
        self.review_expiry = {}
        self.review_calls = {}
        self.review_hash = {}
        self.history = {key: [] for key in self.requests}
        self.events = []
        self.sessions = {}
        self.lock = threading.RLock()
        self.runs_started = 0
        self.active_model_reviews = 0
        self.active_by_actor = {}

    def get_request(self, actor, request_id):
        request = self.requests.get(request_id)
        if actor not in ROLES:
            raise AppError(401, "session_required")
        if not request or actor not in request["scope_roles"]:
            raise AppError(
                403,
                "scope_denied",
                "Заявка вне области доступа выбранного демопользователя",
            )
        return request

    def can_comment(self, actor, request):
        return actor == "coordinator" and request["assigned_to"] == actor

    def bootstrap(self, actor):
        if actor not in ROLES:
            raise AppError(401, "session_required")
        return {
            "user": {
                "id": "demo-" + actor,
                "name": "Демо: " + ROLES[actor],
                "role": actor,
                "role_label": ROLES[actor],
                "department": "Синтетическое подразделение А",
            },
            "roles": [{"id": key, "label": label} for key, label in ROLES.items()],
            "requests": [
                public_request(copy.deepcopy(request))
                for request in self.requests.values()
                if actor in request["scope_roles"]
            ],
            "environment": "synthetic-local",
            "provider": {
                "configured": CodexModel().configured,
                "name": "codex_cli" if CodexModel().configured else "rules",
            },
        }

    def detail(self, actor, request_id):
        with self.lock:
            request = self.get_request(actor, request_id)
            return {
                "request": public_request(copy.deepcopy(request)),
                "documents": copy.deepcopy(self.documents[request_id]),
                "history": copy.deepcopy(self.history[request_id]),
                "required_kinds": required_kinds(request),
                "can_review": actor in {"coordinator", "hr", "hr_head", "accounting"},
                "can_comment": self.can_comment(actor, request),
            }

    def audit(
        self,
        actor,
        request_id,
        run_id,
        event_type,
        tool=None,
        server=None,
        status="ok",
        duration_ms=0,
        detail=None,
    ):
        event = {
            "id": uid("audit"),
            "run_id": run_id,
            "request_id": request_id,
            "actor": actor,
            "principal": "demo:" + actor,
            "type": event_type,
            "tool": tool,
            "server": server,
            "status": status,
            "duration_ms": duration_ms,
            "at": now(),
            "detail": detail or {},
        }
        with self.lock:
            if len(self.events) >= self.MAX_AUDIT_EVENTS:
                raise AppError(422, "audit_capacity_reached")
            self.events.append(event)

    def snapshot(self, request_id):
        return copy.deepcopy(
            {
                "request": self.requests[request_id],
                "documents": self.documents[request_id],
                "policy": self.policy,
            }
        )

    def baseline(self, request_id, snapshot=None):
        snapshot = snapshot or self.snapshot(request_id)
        request = snapshot["request"]
        docs = snapshot["documents"]
        policy = snapshot["policy"]
        present = {doc["kind"] for doc in docs}
        missing = [kind for kind in required_kinds(request) if kind not in present]
        source = f"request:{request_id}:v{request['version']}"
        manifest = f"manifest:{request_id}:v{request['version']}"
        issues = [
            {
                "code": "MISSING_DOCUMENT",
                "text": "Отсутствует документ: " + kind,
                "source_ids": [manifest, policy["id"]],
            }
            for kind in missing
        ]
        for doc in docs:
            if not doc.get("content", "").strip():
                issues.append(
                    {
                        "code": "EMPTY_DOCUMENT",
                        "text": "Пустой текст документа " + doc["id"],
                        "source_ids": [f"document:{doc['id']}:v{doc['version']}"],
                    }
                )
        summary = (
            "Формальная проверка: "
            + (
                "комплект неполный."
                if missing
                else "обязательные виды документов представлены."
            )
            + " Даты и смысл текста требуют содержательной проверки."
        )
        return {
            "summary": summary,
            "missing": missing,
            "issues": issues,
            "draft_comment": (
                ("Просьба дополнить комплект: " + ", ".join(missing) + ".")
                if missing
                else (
                    "Просьба проверить согласованность дат в заявлении и дополнительном соглашении."
                    if request["status"] == "coordinator_document_review"
                    else "Просьба проверить полноту документов по расходам."
                )
            ),
            "source_ids": [source, manifest, policy["id"]]
            + [s for item in issues for s in item["source_ids"]],
        }

    def review(self, actor, request_id, expected_version, mode, model=None):
        with self.lock:
            request = self.get_request(actor, request_id)
            if actor not in {"coordinator", "hr", "hr_head", "accounting"}:
                raise AppError(403, "review_forbidden")
            if type(expected_version) is not int or expected_version < 1:
                raise AppError(422, "invalid_version_schema")
            if expected_version != request["version"]:
                raise AppError(409, "stale_version")
            if not isinstance(mode, str) or mode not in {"agent", "rules"}:
                raise AppError(422, "invalid_mode")
            if self.runs_started >= self.MAX_RUNS:
                raise AppError(
                    429,
                    "demo_run_capacity_reached",
                    "Достигнут лимит демозапусков; перезапустите локальный сервер",
                )
            if mode == "agent" and (
                self.active_model_reviews >= self.MAX_ACTIVE_MODELS
                or self.active_by_actor.get(actor, 0) >= 1
            ):
                raise AppError(
                    429,
                    "model_review_busy",
                    "Уже выполняется проверка; дождитесь завершения",
                )
            self.runs_started += 1
            if mode == "agent":
                self.active_model_reviews += 1
                self.active_by_actor[actor] = self.active_by_actor.get(actor, 0) + 1
        try:
            return self._review(actor, request_id, expected_version, mode, model)
        finally:
            if mode == "agent":
                with self.lock:
                    self.active_model_reviews -= 1
                    remaining = self.active_by_actor[actor] - 1
                    if remaining:
                        self.active_by_actor[actor] = remaining
                    else:
                        del self.active_by_actor[actor]

    def _review(self, actor, request_id, expected_version, mode, model=None):
        with self.lock:
            request = self.get_request(actor, request_id)
            if actor not in {"coordinator", "hr", "hr_head", "accounting"}:
                raise AppError(403, "review_forbidden")
            if type(expected_version) is not int or expected_version < 1:
                raise AppError(422, "invalid_version_schema")
            if expected_version != request["version"]:
                raise AppError(409, "stale_version")
            if not isinstance(mode, str) or mode not in {"agent", "rules"}:
                raise AppError(422, "invalid_mode")
            run_id = uid("run")
            snapshot = self.snapshot(request_id)
            bound_hash = snapshot_hash(snapshot)
            baseline = self.baseline(request_id, snapshot)
        self.audit(
            actor,
            request_id,
            run_id,
            "review_started",
            detail={"mode": mode, "request_version": expected_version},
        )
        calls = []
        reason = None
        trace = []
        data = baseline
        effective = mode
        if mode == "agent":
            harness = AgentHarness(
                actor,
                request_id,
                expected_version,
                model or CodexModel(),
                lambda event_type, **kwargs: self.audit(
                    actor, request_id, run_id, event_type, **kwargs
                ),
                snapshot=snapshot,
            )
            try:
                result = harness.run()
                trace = result.pop("decision_trace", [])
                data = {**result, "missing": baseline["missing"]}
                # Formal omissions are always retained alongside semantic findings.
                data["issues"] = baseline["issues"] + result["issues"]
                data["source_ids"] = sorted(
                    set(baseline["source_ids"] + result["source_ids"])
                )
            except Exception as error:
                effective = "rules_fallback"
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
                candidate = str(error)
                reason = (
                    candidate
                    if candidate in known
                    else "invalid_model_or_tool_response"
                )
                self.audit(
                    actor,
                    request_id,
                    run_id,
                    "rules_fallback",
                    status="fallback",
                    detail={"reason": reason},
                )
            calls = harness.tool_calls
        with self.lock:
            request = self.get_request(actor, request_id)
            if (
                request["version"] != expected_version
                or snapshot_hash(self.snapshot(request_id)) != bound_hash
            ):
                self.audit(
                    actor,
                    request_id,
                    run_id,
                    "review_snapshot_changed",
                    status="denied",
                )
                raise AppError(409, "stale_snapshot")
            review = {
                "id": run_id,
                "request_id": request_id,
                "request_version": expected_version,
                "mode": effective,
                **data,
                "advisory_only": True,
                "created_at": now(),
                "status": "proposed",
                "fallback_reason": reason,
            }
            self.reviews[run_id] = review
            self.review_actor[run_id] = actor
            self.review_expiry[run_id] = time.monotonic() + self.CONFIRM_TTL
            self.review_calls[run_id] = calls
            self.review_hash[run_id] = bound_hash
        self.audit(
            actor,
            request_id,
            run_id,
            "review_proposed",
            detail={
                "mode": effective,
                "source_ids": review["source_ids"],
                "decision_rounds": len(trace),
            },
        )
        return {"review": copy.deepcopy(review), "tool_calls": copy.deepcopy(calls)}

    def read_review(self, actor, review_id):
        review = self.reviews.get(review_id)
        if not review:
            raise AppError(403, "review_scope_denied")
        self.get_request(actor, review["request_id"])
        if self.review_actor[review_id] != actor:
            raise AppError(403, "review_actor_mismatch")
        return review

    def reviews_for(self, actor, request_id):
        self.get_request(actor, request_id)
        return {
            "reviews": [
                copy.deepcopy(review)
                for key, review in self.reviews.items()
                if review["request_id"] == request_id
                and self.review_actor[key] == actor
            ]
        }

    def review_detail(self, actor, review_id):
        return {
            "review": copy.deepcopy(self.read_review(actor, review_id)),
            "tool_calls": copy.deepcopy(self.review_calls[review_id]),
        }

    def confirm(self, actor, review_id, expected_version, comment):
        with self.lock:
            review = self.read_review(actor, review_id)
            request = self.get_request(actor, review["request_id"])
            if not self.can_comment(actor, request):
                raise AppError(403, "comment_forbidden")
            if (
                review["status"] != "proposed"
                or time.monotonic() > self.review_expiry[review_id]
            ):
                raise AppError(409, "review_expired_or_used")
            if type(expected_version) is not int or expected_version < 1:
                raise AppError(422, "invalid_version_schema")
            if (
                expected_version != request["version"]
                or review["request_version"] != expected_version
            ):
                raise AppError(409, "stale_version")
            if (
                snapshot_hash(self.snapshot(request["id"]))
                != self.review_hash[review_id]
            ):
                raise AppError(409, "stale_snapshot")
            if (
                not isinstance(comment, str)
                or not comment.strip()
                or len(comment) > 4000
            ):
                raise AppError(422, "invalid_comment")
            saved = {
                "id": uid("comment"),
                "text": comment.strip(),
                "actor": actor,
                "at": now(),
                "review_id": review_id,
            }
            self.history[request["id"]].append({**saved, "type": "comment"})
            request["version"] += 1
            review["status"] = "confirmed"
            review["published_comment"] = saved["text"]
            self.audit(
                actor,
                request["id"],
                review_id,
                "comment_confirmed",
                detail={
                    "comment_id": saved["id"],
                    "new_version": request["version"],
                    "business_status_unchanged": True,
                },
            )
            return {
                "review": copy.deepcopy(review),
                "comment": saved,
                "request_version": request["version"],
            }

    def reject(self, actor, review_id, reason):
        with self.lock:
            review = self.read_review(actor, review_id)
            if not isinstance(reason, str) or len(reason) > 1000:
                raise AppError(422, "invalid_reason")
            if review["status"] != "proposed":
                raise AppError(409, "review_already_used")
            review["status"] = "rejected"
            self.audit(
                actor, review["request_id"], review_id, "review_rejected", detail={}
            )
            return {"review": copy.deepcopy(review)}

    def audit_for(self, actor):
        if actor not in ROLES:
            raise AppError(401, "session_required")
        return {
            "events": copy.deepcopy(
                [
                    event
                    for event in self.events
                    if actor == "admin" or event["actor"] == actor
                ]
            )
        }
