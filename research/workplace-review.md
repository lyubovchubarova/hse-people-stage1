# Employee services correctness review

Reviewed the uncommitted employee-services implementation against
`docs/superpowers/specs/employee-services-design.md` and
`contracts/employee-services-api.md` on 2026-12-13. Scope: the new workplace
backend, synthetic seed/PDF generator, runtime integration, workplace React
components, native task/notification links, and workplace tests. No product
code was changed by this review.

## Findings

No unresolved material correctness defect was found in the reviewed scope.

During review the training form accepted an empty reason although the API
requires one, and several form limits exceeded the API limits (including the
action comment). These were reported to the coordinating agent and fixed
concurrently. The final source was reread: training/equipment reasons are
required, general reason/purpose/action comments are capped at 1000, and sick
notes at 500. These findings are closed.

## Evidence

- State transitions and server-derived actions distinguish assigned manager,
  assigned HR in the request department, owner, and admin. Own approval is
  excluded. Sick/certificate request details are available only to owner and
  assigned HR. Unknown write fields and inapplicable action fields are rejected.
- Mutations use synchronous `BEGIN IMMEDIATE` transactions, with request/asset
  compare-and-set versions. Asset issuance records both owner and request;
  return checks both before restoring availability. Audit and notification
  inserts share the domain transaction. Existing tests exercise competing
  approvals/issues and rollback on audit/notification failure.
- Vacation reservations include both pending stages; approved periods consume
  the balance. Rejection/cancellation release reservations. Non-sick active
  timed requests block overlaps; sick reporting does not automatically resolve
  other requests. Cross-year vacation is rejected.
- Team sick events contain generic type/label/status and an opaque derived ID,
  without source request ID, note, or comment. Manager sick notifications
  contain employee name/dates and link to calendar. Native notification/task
  paths are converted to the existing hash-shell routes by `localHref`.
- Paid enrollment requires an approved course-specific training request;
  enrollment is explicit and idempotent by employee/course. Progress checks
  owner, version, catalog lesson IDs, uniqueness, and monotonic completion.
- Seed checks the exact synthetic-demo marker, inserts only catalog records
  atomically with `INSERT OR IGNORE`, and does not reset existing assets or
  legacy records. PDF generation uses bounded escaped ASCII/transliterated
  strings, coherent object/xref lengths, and visible DEMO markings; artifact
  tests cover structure and hostile/long input.

## Additional verification

Ran a temporary Node 24 script against a fresh synthetic SQLite database using
the actual `employeeServices` handler, then removed that database. All assertions
passed:

1. Remote work and day off become final after assigned-manager approval;
   owner cancellation after approval is rejected with 403.
2. Business trip remains pending HR after manager approval, then becomes
   approved after assigned-HR approval.
3. A 28-day pending-HR vacation reserves all 28 days; one further nonoverlapping
   day is rejected with 422; owner cancellation restores all 28.
4. Sick reporting can overlap an approved remote/day-off period; a colleague's
   team event is generic, confirmed, and does not expose the request ID.
5. Repeated enrollment in the same free course returns the same enrollment ID.
6. A 1001-character action comment is rejected with 400, confirming the API
   limit now matched by the form.

HTTP/session/CSRF, browser, build, and the complete test-suite verification are
coordinated separately by the root agent. This review is limited to the approved
synthetic service scope and does not establish a production guarantee.
