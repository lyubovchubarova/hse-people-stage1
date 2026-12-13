"""Wait for a real demo container and verify authentication, not only TCP readiness."""

import json, time, urllib.request, urllib.error, http.cookiejar

base = "http://127.0.0.1:8790"
for attempt in range(60):
    try:
        with urllib.request.urlopen(base + "/health/live", timeout=2) as r:
            if r.status == 200:
                break
    except (OSError, urllib.error.URLError):
        time.sleep(1)
else:
    raise SystemExit("container did not become healthy")
cookies = http.cookiejar.CookieJar()
client = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cookies))


def request(path, data=None, csrf=None):
    headers = {"Origin": base, "Content-Type": "application/json"}
    if csrf:
        headers["X-CSRF-Token"] = csrf
    req = urllib.request.Request(
        base + path,
        data=None if data is None else json.dumps(data).encode(),
        headers=headers,
    )
    with client.open(req, timeout=10) as r:
        return r.status, json.load(r)


status, session = request("/api/auth/session")
print("session", status)
assert isinstance(session.get("csrf_token"), str), "missing CSRF token"
# Credentials in this test are published synthetic demo fixtures, never user credentials.
status, login = request(
    "/api/auth/login",
    {"email": "emp-1@example.test", "password": "People-Demo-2027!"},
    session.get("csrf_token"),
)
status, state = request("/api/state")
assert status == 200 and state.get("user"), state
print("authenticated_state", status, state["user"]["role"])
status, workplace = request("/api/workplace")
assert status == 200 and workplace["environment"] == "synthetic-demo"
assert len(workplace["kinds"]) == 8 and len(workplace["courses"]) == 3
_, employee_session = request("/api/auth/session")
status, enrolled = request(
    "/api/workplace/courses/COURSE-SECURITY/enroll",
    {},
    employee_session["csrf_token"],
)
assert status in [200, 201] and enrolled["enrollment"]["employee_id"] == "emp-1"
print("container_workplace", "eight_kinds", "three_courses", "enrollment_saved")
# Verify the container's actual Python/MCP bridge and honest no-provider fallback.
status, current = request("/api/auth/session")
request("/api/auth/logout", {}, current["csrf_token"])
_, anonymous = request("/api/auth/session")
_, coordinator = request(
    "/api/auth/login",
    {"email": "coord-1@example.test", "password": "People-Demo-2027!"},
    anonymous["csrf_token"],
)
_, card = request("/api/requests/REL-1002")
status, created = request(
    "/api/requests/REL-1002/agent-reviews",
    {"expected_version": card["version"], "mode": "agent"},
    coordinator["csrf_token"],
)
assert status == 202
for attempt in range(100):
    _, result = request("/api/agent-reviews/" + created["job"]["id"])
    if result["job"]["status"] not in ["queued", "running"]:
        break
    time.sleep(0.2)
assert result["job"]["status"] == "proposed", result
assert result["job"]["review"]["mode"] == "rules_fallback", result
assert result["job"]["review"]["fallback_reason"] == "provider_unavailable", result
print("container_bridge", "rules_fallback", "provider_unavailable")
