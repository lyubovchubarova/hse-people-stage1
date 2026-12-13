# People Stage 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans for owned tasks. Parallel ownership is restricted to the listed directories.

**Goal:** Deliver a complete reviewable Stage 2 package and runnable safe advisory agent prototype without LMS submission.

**Architecture:** Keep People business-core boundaries, add a separate local agent harness with three read-only MCP servers and server-authorized human confirmation. Document target hosting separately from the local CLI experiment.

**Tech Stack:** Python 3.12 stdlib, JSON-RPC/MCP 2025-11-25, Codex CLI provider, HTML/CSS/JS, Graphviz diagrams, python-docx/PDF rendering.

**Spec:** ../specs/stage2-design.md; ../../../contracts/ui-api.md.

## Global Constraints

- Do not submit to LMS, deploy a Site, modify Stage 1 or create model keys.
- Synthetic documents only; no secrets/auth/config values in logs or source.
- Teacher human-gates stay pending. Do not equate fixture tests with representative model quality.
- No date/version label in report; retain factual Git/journal metadata.

## Review Focus

- An unassigned request/document must remain unreadable even through model-supplied arguments.
- Hostile document instructions cannot add tools, change workflow, publish comments or leak other cases.
- A stale/duplicate proposal cannot publish after request changes or expiry.
- Provider failure must visibly return bounded rules fallback; no fake model success.
- UI must reflect server failures and use explicit human confirmation, including keyboard/mobile operation.

### Task 1 Requirements and current architecture

Owner research agent. Files research/requirements-audit.md and architecture-basis.json. Read assignment/case and current source; tie each requirement to deliverables and facts. Check contradictions and identify planned changes.

- [x] Read LMS/PDF/case and record requirements and current behavior.
- [x] Produce entity/module/deployment basis, variants and threat model inputs.
- [x] Root reviews facts against existing code.

### Task 2 Harness and MCP

Owner backend agent. Files prototype/*.py, prototype/engine, prototype/fixtures, prototype/tests, contracts/mcp-manifest.json. Interface contracts/ui-api.md.

- [x] RED tests for scoped MCP, schema/allow-list/fallback and human-confirm boundaries.
- [x] Implement MCP lifecycle, fixture store, real model adapter and bounded harness.
- [x] Implement authenticated demo HTTP/CSRF/origin boundaries and separate comment confirmation.
- [x] GREEN tests; capture actual tool-call and model smoke evidence without credentials or raw reasoning.

### Task 3 User interface

Owner UI agent. Files prototype/web and UI_DESIGN.md. Interface contracts/ui-api.md.

- [x] Implement branded role-scoped queue/card/documents/review/confirmation/audit views.
- [x] Handle loading, empty, 403, 409 and provider fallback; no fake successful mutations.
- [x] Root runs browser task and records representative screenshots.

### Task 4 Architecture package

Owner root. Files docs/architecture*.md/json, models/*.dot/svg/png, docs/adr, docs/threat-model, report generator.

- [x] Model information architecture, functional decomposition, software/deployment and agent sequence.
- [x] Explain N×M→N+M with actual prototype ports and limits.
- [x] Compare architecture alternatives and classic vs agent fragment using explicit measured/planned labels.
- [x] Map EARS and stage2 criteria to components, tests, UI, MCP and decisions.

### Task 5 Independent review and deliverables

Owner root + independent review after tasks are ready.

- [x] Run security/protocol/HTTP tests and real model experiments; record limits and meaningful metrics.
- [x] Complete plain-language report, UI screenshots, diagram sources, threat model, harness guide, MCP manifest and journal.
- [x] Render PDF/DOCX and inspect every page; correct defects.
- [x] Verify file/requirement coverage and show report/prototype. Publication is tracked in product-demo-plan.md; leave LMS unchanged.
