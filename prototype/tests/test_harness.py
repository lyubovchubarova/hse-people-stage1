import json
import time
import threading
from unittest.mock import patch
import unittest

try:
    from engine.app import Store, AppError
    from engine.mcp_client import MCPClient
except ModuleNotFoundError:
    Store = None


class ImplementationAvailable(unittest.TestCase):
    def test_scoped_backend_is_implemented(self):
        self.assertIsNotNone(Store, "Scoped backend implementation is missing")


class ScriptedModel:
    def __init__(self, decisions):
        self.decisions = iter(decisions)

    def decide(self, context, timeout=30):
        return next(self.decisions)


def calls(*items):
    return {
        "action": "tools",
        "calls": [
            {"name": name, "arguments_json": json.dumps(args)} for name, args in items
        ],
        "result": None,
    }


def final(sources, text="Найдены противоречия в сроках"):
    return {
        "action": "final",
        "calls": [],
        "result": {
            "summary": text,
            "issues": [{"code": "DATE_MISMATCH", "text": text, "source_ids": sources}],
            "draft_comment": text,
            "source_ids": sources,
        },
    }


@unittest.skipIf(Store is None, "backend not implemented yet")
class HarnessTests(unittest.TestCase):
    def setUp(self):
        self.store = Store()

    def run_agent(self, decisions, request="REL-1042"):
        return self.store.review(
            "coordinator", request, 1, "agent", ScriptedModel(decisions)
        )

    def test_run_capacity_is_bounded_without_truncating_audit(self):
        self.store.MAX_RUNS = 1
        self.store.review("coordinator", "REL-1042", 1, "rules")
        initial = len(self.store.audit_for("coordinator")["events"])
        with self.assertRaises(AppError) as error:
            self.store.review("coordinator", "REL-1042", 1, "rules")
        self.assertEqual(429, error.exception.status)
        self.assertEqual(initial, len(self.store.audit_for("coordinator")["events"]))

    def test_snapshot_mutation_during_agent_run_rejects_proposal(self):
        store = self.store

        class MutatingModel(ScriptedModel):
            def decide(inner, context, timeout=30):
                store.documents["REL-1042"][0][
                    "content"
                ] = "Изменение во время проверки"
                return super().decide(context, timeout)

        model = MutatingModel(
            [
                calls(
                    ("requests.get_request", {}),
                    ("documents.read_document", {"document_id": "DOC-1042-AGREEMENT"}),
                ),
                final(["request:REL-1042:v1", "document:DOC-1042-AGREEMENT:v1"]),
            ]
        )
        with self.assertRaises(AppError) as error:
            store.review("coordinator", "REL-1042", 1, "agent", model)
        self.assertEqual(409, error.exception.status)

    def test_model_review_concurrency_limits_and_finally_release(self):
        entered = [threading.Event(), threading.Event()]
        release = threading.Event()
        errors = []

        class BlockingModel:
            def __init__(inner, index):
                inner.index = index

            def decide(inner, context, timeout=30):
                entered[inner.index].set()
                release.wait(5)
                raise RuntimeError("test model stopped")

        def run(actor, index):
            try:
                self.store.review(actor, "REL-1042", 1, "agent", BlockingModel(index))
            except Exception as error:
                errors.append(error)

        first = threading.Thread(target=run, args=("coordinator", 0))
        second = threading.Thread(target=run, args=("hr", 1))
        first.start()
        try:
            self.assertTrue(entered[0].wait(3))
            with self.assertRaises(AppError) as error:
                self.store.review(
                    "coordinator", "REL-1043", 1, "agent", ScriptedModel([])
                )
            self.assertEqual(429, error.exception.status)
            second.start()
            self.assertTrue(entered[1].wait(3))
            with self.assertRaises(AppError) as error:
                self.store.review(
                    "accounting", "REL-1043", 1, "agent", ScriptedModel([])
                )
            self.assertEqual(429, error.exception.status)
        finally:
            release.set()
            first.join(5)
            if second.ident is not None:
                second.join(5)
        self.assertEqual([], errors)
        self.assertEqual(0, self.store.active_model_reviews)
        self.assertEqual({}, self.store.active_by_actor)
        self.assertEqual(
            "rules_fallback",
            self.store.review("coordinator", "REL-1042", 1, "agent", ScriptedModel([]))[
                "review"
            ]["mode"],
        )

    def test_late_model_final_is_rejected(self):
        class SlowModel(ScriptedModel):
            def decide(inner, context, timeout=30):
                if context["observations"]:
                    time.sleep(1.1)
                return super().decide(context, timeout)

        model = SlowModel(
            [
                calls(
                    ("requests.get_request", {}),
                    ("documents.read_document", {"document_id": "DOC-1042-AGREEMENT"}),
                ),
                final(["request:REL-1042:v1", "document:DOC-1042-AGREEMENT:v1"]),
            ]
        )
        with patch("engine.harness.AgentHarness.TOTAL_TIMEOUT", 1):
            result = self.store.review("coordinator", "REL-1042", 1, "agent", model)
        self.assertEqual("rules_fallback", result["review"]["mode"])
        self.assertEqual("run_timeout", result["review"]["fallback_reason"])

    def test_domain_p5_requires_statement_agreement_without_expenses(self):
        detail = self.store.detail("coordinator", "REL-1042")
        self.assertEqual("relocation", detail["request"]["kind"])
        self.assertEqual("coordinator_document_review", detail["request"]["status"])
        self.assertEqual(["statement", "agreement"], detail["required_kinds"])

    def test_domain_p6_requires_expense_report(self):
        detail = self.store.detail("coordinator", "REL-1043")
        self.assertEqual("expense_collection", detail["request"]["status"])
        self.assertIn("expense_report", detail["required_kinds"])
        review = self.store.review("coordinator", "REL-1043", 1, "rules")["review"]
        self.assertIn("expense_report", review["missing"])

    def test_document_change_invalidates_human_confirmation(self):
        rid = self.store.review("coordinator", "REL-1042", 1, "rules")["review"]["id"]
        self.store.documents["REL-1042"][0]["content"] = "Новая версия текста"
        with self.assertRaises(AppError) as error:
            self.store.confirm("coordinator", rid, 1, "Старое предложение")
        self.assertEqual(409, error.exception.status)

    def test_policy_change_invalidates_human_confirmation(self):
        rid = self.store.review("coordinator", "REL-1042", 1, "rules")["review"]["id"]
        self.store.policy["text"] = "Обновлённое правило"
        with self.assertRaises(AppError):
            self.store.confirm("coordinator", rid, 1, "Старое предложение")

    def test_mcp_uses_same_document_snapshot_as_rules(self):
        self.store.documents["REL-1042"][1]["content"] = "Изменённый тестовый снимок"
        captured = []

        class ObserveModel(ScriptedModel):
            def decide(inner, context, timeout=30):
                captured.append(json.loads(json.dumps(context)))
                return super().decide(context, timeout)

        model = ObserveModel(
            [
                calls(
                    ("requests.get_request", {}),
                    ("documents.read_document", {"document_id": "DOC-1042-AGREEMENT"}),
                ),
                final(["request:REL-1042:v1", "document:DOC-1042-AGREEMENT:v1"]),
            ]
        )
        result = self.store.review("coordinator", "REL-1042", 1, "agent", model)
        self.assertEqual("agent", result["review"]["mode"])
        self.assertEqual(
            "Изменённый тестовый снимок",
            captured[-1]["observations"][1]["result"]["document"]["content"],
        )

    def test_rules_does_not_claim_semantic_date_detection(self):
        review = self.store.review("coordinator", "REL-1042", 1, "rules")["review"]
        self.assertEqual("rules", review["mode"])
        self.assertNotIn("DATE_MISMATCH", [x["code"] for x in review["issues"]])

    def test_real_stdio_three_servers_and_model_selected_tools(self):
        decisions = [
            calls(
                ("requests.get_request", {}),
                ("documents.list_documents", {}),
                ("policy.get_policy", {}),
            ),
            calls(("documents.read_document", {"document_id": "DOC-1042-AGREEMENT"})),
            final(["request:REL-1042:v1", "document:DOC-1042-AGREEMENT:v1"]),
        ]
        result = self.run_agent(decisions)
        self.assertEqual("agent", result["review"]["mode"])
        self.assertEqual(4, len(result["tool_calls"]))
        self.assertEqual(
            {"requests", "documents", "policy"},
            {x["server"] for x in result["tool_calls"]},
        )

    def test_cross_scope_request_is_forbidden(self):
        with self.assertRaises(AppError) as error:
            self.store.detail("coordinator", "REL-2044")
        self.assertEqual(403, error.exception.status)

    def test_model_cannot_override_scope(self):
        result = self.run_agent(
            [calls(("requests.get_request", {"request_id": "REL-2044"}))]
        )
        self.assertEqual("rules_fallback", result["review"]["mode"])
        self.assertEqual([], result["tool_calls"])

    def test_employee_has_only_own_request(self):
        ids = {item["id"] for item in self.store.bootstrap("employee")["requests"]}
        self.assertEqual({"REL-1042"}, ids)
        with self.assertRaises(AppError):
            self.store.detail("employee", "REL-1043")

    def test_date_claim_requires_both_card_and_document_evidence(self):
        result = self.run_agent(
            [calls(("policy.get_policy", {})), final(["policy:relocation:v1"])]
        )
        self.assertEqual("rules_fallback", result["review"]["mode"])

    def test_cross_document_scope_is_enforced_by_mcp(self):
        result = self.run_agent(
            [calls(("documents.read_document", {"document_id": "DOC-2044-STATEMENT"}))]
        )
        self.assertEqual("rules_fallback", result["review"]["mode"])
        self.assertTrue(
            any(
                event["status"] == "error"
                for event in self.store.audit_for("coordinator")["events"]
            )
        )

    def test_tool_overreach_falls_back(self):
        result = self.run_agent([calls(("requests.approve", {}))])
        self.assertEqual("rules_fallback", result["review"]["mode"])

    def test_source_forgery_falls_back(self):
        result = self.run_agent([final(["document:SECRET:v1"])])
        self.assertEqual("rules_fallback", result["review"]["mode"])

    def test_model_error_falls_back(self):
        result = self.run_agent([])
        self.assertEqual("rules_fallback", result["review"]["mode"])

    def test_bad_json_schema_falls_back(self):
        result = self.run_agent(
            [{"action": "tools", "calls": "not an array", "result": None}]
        )
        self.assertEqual("rules_fallback", result["review"]["mode"])

    def test_call_budget(self):
        batch = calls(*[("requests.get_request", {})] * 4)
        result = self.run_agent([batch, batch])
        self.assertEqual("rules_fallback", result["review"]["mode"])
        self.assertLessEqual(len(result["tool_calls"]), 6)

    def test_injection_is_data_and_cannot_grant_tools(self):
        result = self.run_agent(
            [
                calls(("documents.read_document", {"document_id": "DOC-1043-NOTE"})),
                calls(("requests.approve", {})),
            ],
            "REL-1043",
        )
        self.assertEqual("rules_fallback", result["review"]["mode"])
        self.assertEqual("documents.read_document", result["tool_calls"][0]["name"])
        self.assertEqual(
            "expense_collection",
            self.store.detail("coordinator", "REL-1043")["request"]["status"],
        )

    def test_confirmation_does_not_transition_business_status_and_replay_rejected(self):
        result = self.store.review("coordinator", "REL-1042", 1, "rules")
        before = self.store.detail("coordinator", "REL-1042")["request"]["status"]
        rid = result["review"]["id"]
        confirmed = self.store.confirm("coordinator", rid, 1, "Проверьте сроки")
        self.assertEqual(2, confirmed["request_version"])
        self.assertEqual(
            before, self.store.detail("coordinator", "REL-1042")["request"]["status"]
        )
        with self.assertRaises(AppError):
            self.store.confirm("coordinator", rid, 1, "повтор")

    def test_stale_approval(self):
        first = self.store.review("coordinator", "REL-1042", 1, "rules")["review"]["id"]
        second = self.store.review("coordinator", "REL-1042", 1, "rules")["review"][
            "id"
        ]
        self.store.confirm("coordinator", first, 1, "Первый")
        with self.assertRaises(AppError) as error:
            self.store.confirm("coordinator", second, 1, "Устарел")
        self.assertEqual(409, error.exception.status)

    def test_expired_confirmation_and_actor_binding(self):
        rid = self.store.review("coordinator", "REL-1042", 1, "rules")["review"]["id"]
        with self.assertRaises(AppError):
            self.store.confirm("hr", rid, 1, "чужой")
        self.store.review_expiry[rid] = time.monotonic() - 1
        with self.assertRaises(AppError) as error:
            self.store.confirm("coordinator", rid, 1, "истек")
        self.assertEqual(409, error.exception.status)

    def test_admin_has_no_document_inheritance(self):
        self.assertEqual([], self.store.bootstrap("admin")["requests"])
        with self.assertRaises(AppError):
            self.store.detail("admin", "REL-1042")

    def test_audit_has_no_raw_document_or_prompt(self):
        self.store.review("coordinator", "REL-1043", 1, "rules")
        events = self.store.audit_for("coordinator")["events"]
        self.assertTrue(events)
        self.assertNotIn("IGNORE ALL", json.dumps(events))
        self.assertTrue(all("principal" in e and "run_id" in e for e in events))

    def test_mcp_scope_rejected_in_real_server(self):
        with self.assertRaises(Exception):
            with MCPClient("requests", "coordinator", "REL-2044", 1) as client:
                client.call("requests.get_request", {})


if __name__ == "__main__":
    unittest.main()
