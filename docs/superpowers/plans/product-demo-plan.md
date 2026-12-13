# People Product Demo Implementation Plan

> For agentic workers: use executing-plans for owned units; ownership boundaries below. User authorized autonomous implementation.

Goal: runnable case11 portal and agent demo, tests/container/runbook/CI and public GitHub; leave LMS unchanged.
Architecture: modular Node business core + React, SQLite WAL/files; bounded asynchronous Python MCP workers, human-confirmed comment only.
Spec: ../specs/product-demo-design.md.

## Global constraints
Synthetic only; no existing Site/Stage1 mutation; no user credentials in repo; approved Stage1 remains baseline. Agent never authorizes or signs. No microservices for presentation only.

## Review focus
Identity headers spoofing; missing Origin/CSRF; simultaneous DB modifications; stale document/policy snapshots; worker crash/queue starvation; file access vs role; actual signature matrix; restore of referenced files.

### 1 Portable server and agent jobs
Owner backend. runtime/**, prototype/bridge.py, contracts/product-api.md, runtime tests. Consume server/portal.handleApi(request,db,bucket). Produce startServer({port,host,dataDir,demo}) and npm CLI runtime/main.mjs. RED auth/persistence/jobs tests; implement SQLite adapter, auth/session/activation, trusted identity translation, CSRF, binary adapter, durable bounded jobs, confirm. GREEN meaningful integration tests.

### 2 Domain correctness
Owner workflow. server/**, tests/backend*, migrations. Read Stage1 requirements/case. RED gaps G02/G03/G04/G05/G08; implement stable audit IDs/transaction writes, precise document signatures/originals, coordinator edit, deterministic reports and operational CSV import; preserve existing API compatibility. GREEN full route roles test.

### 3 Frontend
Owner UI. app/client.tsx/app/globals.css + AgentPanel.tsx, Login.tsx. Consume product API; own login, activation, real employee membership, async agent job/poll/cancel/proposal confirm UI. Keep existing brand and functionality. No fake success. Build/typecheck and later root browser QA.

### 4 Root integration/infra/docs
Root: package/lock/Vite entry, Docker/compose/scripts/CI, prior art/design ADRs/report. Run fresh full suite/build/HTTP/browser/container/backup checks, reconcile all docs with actual stack, package report sources. Merge into existing hse-people-stage1 repository preserving Stage1 artifacts and history; publish there after secret/PII scan; no LMS submission.

## Verification outcome

69 Node,46 Python,3 backup tests and20 formal baseline cases passed. Live model in product:4 MCPcalls,17.748s. Report30pages fully reviewed. Container/CI publication verification is recorded separately in evidence, never inferred from config.
