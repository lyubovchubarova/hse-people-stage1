import http.client
import json
import threading
import unittest

try:
    from server import make_server
except ImportError:
    make_server = None


class HTTPAvailability(unittest.TestCase):
    def test_http_backend_available(self):
        self.assertIsNotNone(make_server, "HTTP backend is missing")


@unittest.skipIf(make_server is None, "HTTP backend not implemented yet")
class HTTPTests(unittest.TestCase):
    def setUp(self):
        self.server = make_server(0)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_port
        self.origin = f"http://127.0.0.1:{self.port}"
        status, body, headers = self.request("GET", "/api/bootstrap")
        self.assertEqual(200, status)
        self.csrf = body["csrf_token"]
        self.cookie = dict(headers)["Set-Cookie"].split(";")[0]

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection(
            "127.0.0.1", self.server.server_port, timeout=10
        )
        data = json.dumps(body).encode() if body is not None else None
        hdr = {"Content-Type": "application/json"}
        if hasattr(self, "cookie"):
            hdr["Cookie"] = self.cookie
        if method == "POST":
            hdr.update(
                {"Origin": self.origin, "X-CSRF-Token": getattr(self, "csrf", "")}
            )
        hdr.update(headers or {})
        connection.request(method, path, body=data, headers=hdr)
        response = connection.getresponse()
        raw = response.read()
        try:
            result = json.loads(raw)
        except ValueError:
            result = raw.decode()
        answer = (response.status, result, response.getheaders())
        connection.close()
        return answer

    def test_csrf_required(self):
        status, body, _ = self.request(
            "POST",
            "/api/requests/REL-1042/reviews",
            {"expected_version": 1, "mode": "rules"},
            {"X-CSRF-Token": "wrong"},
        )
        self.assertEqual(403, status)
        self.assertEqual("csrf_denied", body["error"]["code"])

    def test_origin_required_even_for_demo_session(self):
        status, _, _ = self.request(
            "POST",
            "/api/session",
            {"role": "admin"},
            {"Origin": "https://evil.example"},
        )
        self.assertEqual(403, status)

    def test_host_rebinding_rejected(self):
        status, _, _ = self.request(
            "GET", "/api/bootstrap", headers={"Host": "evil.example"}
        )
        self.assertEqual(403, status)

    def test_body_limit(self):
        status, _, _ = self.request(
            "POST", "/api/session", {"role": "coordinator", "padding": "x" * 9000}
        )
        self.assertEqual(422, status)

    def test_request_body_types_are_validated(self):
        for body in [
            {"expected_version": 1, "mode": []},
            {"expected_version": True, "mode": "rules"},
            {"expected_version": "1", "mode": "rules"},
        ]:
            with self.subTest(body=body):
                status, _, _ = self.request(
                    "POST", "/api/requests/REL-1042/reviews", body
                )
                self.assertEqual(422, status)

    def test_actor_in_body_rejected(self):
        status, _, _ = self.request(
            "POST",
            "/api/requests/REL-1042/reviews",
            {"expected_version": 1, "mode": "rules", "actor": "admin"},
        )
        self.assertEqual(422, status)

    def test_cross_scope_http(self):
        status, _, _ = self.request("GET", "/api/requests/REL-2044")
        self.assertEqual(403, status)

    def test_review_confirm_and_audit(self):
        status, body, _ = self.request(
            "POST",
            "/api/requests/REL-1042/reviews",
            {"expected_version": 1, "mode": "rules"},
        )
        self.assertEqual(200, status)
        rid = body["review"]["id"]
        status, body, _ = self.request(
            "POST",
            f"/api/reviews/{rid}/confirm",
            {"expected_version": 1, "comment": "Уточните даты"},
        )
        self.assertEqual(200, status)
        self.assertEqual("confirmed", body["review"]["status"])
        status, body, _ = self.request("GET", "/api/requests/REL-1042")
        self.assertEqual("coordinator_document_review", body["request"]["status"])
        self.assertEqual(2, body["request"]["version"])
        self.assertEqual("Уточните даты", body["history"][0]["text"])
        status, body, _ = self.request("GET", "/api/audit")
        self.assertTrue(
            any(event["type"] == "comment_confirmed" for event in body["events"])
        )

    def test_all_nine_roles_and_admin_no_documents(self):
        status, body, _ = self.request("GET", "/api/bootstrap")
        self.assertEqual(9, len(body["roles"]))
        status, body, headers = self.request("POST", "/api/session", {"role": "admin"})
        self.assertEqual(200, status)
        self.assertEqual([], body["requests"])
        self.assertIn("HttpOnly", dict(headers)["Set-Cookie"])
        self.assertIn("SameSite=Strict", dict(headers)["Set-Cookie"])

    def test_static_index(self):
        status, body, _ = self.request("GET", "/")
        self.assertIn(status, [200, 404])

    def test_malformed_json_rejected(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        connection.request(
            "POST",
            "/api/session",
            body=b"{broken",
            headers={"Content-Type": "application/json", "Origin": self.origin},
        )
        response = connection.getresponse()
        self.assertEqual(422, response.status)
        response.read()
        connection.close()


if __name__ == "__main__":
    unittest.main()
