# Employee services implementation plan

Scope approved by the user: the eight service rows, excluding 1:1 meetings.
Specification: [design](../specs/employee-services-design.md).
API: [contract](../../../contracts/employee-services-api.md).

- [x] Add server-side requests, role-derived routing, transitions, vacation balance, privacy, audit and atomic asset issuance.
- [x] Add synthetic catalog seeding and an actual marked DEMO PDF, without changing existing records.
- [x] Add request forms, history and actions; personal/team calendar; equipment return; learning and saved progress.
- [x] Review role boundaries, validation, concurrency and rollback behavior; close reported form validation issues.
- [x] Run the complete Node suite, format check, TypeScript and production build.
- [x] Verify vacation through employee, manager and HR accounts in the browser; verify calendar, learning, certificate download and restart persistence.
- [x] Inspect desktop and 390px mobile layouts. Fix the visually hidden table label escaping its scroll container.
- [x] Render and inspect actual downloaded PDF and the long-input fixture.
- [x] Verify the 58 protected stage/report/baseline files remain byte-identical.
- [ ] Publish to the existing repository and verify the exact commit in GitHub Actions, including real container smoke.

No LMS submission, report rebuild or hosted-site deployment is part of this extension.
