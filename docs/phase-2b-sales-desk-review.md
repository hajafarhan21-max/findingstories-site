# Finding Stories — Sales Desk acceptance

This is a review candidate, not a production release. The final review branch contains all seven changes. Open /desk.html from the signed-in pipeline. Review deltas in order; do not merge a branch whose base is another open review branch as if it were main.

## Reproduce in isolation

1. Confirm the reviewed head and the actual field names on the target. Use a disposable, empty database through a restricted test role, not a production clone with customer records. Keep it inaccessible to public previews. Use only synthetic people. Do not inherit production secrets. Set a dedicated session secret on the protected preview. Keep email, calendar, external AI, outbound messaging and cron disabled. Do not hit the daily summary endpoint with real mail configured.
2. Start from the existing schema through 022. Apply 023–028 in numeric order as a migration owner, checking each transaction before continuing. They are separate migration files, not an application-start hook. The exports change has no additional migration. Check runtime grants, access revocation and valid reporting indexes. Pre-existing cookies no longer grant CRM access: sign in again.
3. After installing the locked dependencies, run the repository CI steps against the combined head. Run the focused synthetic suite separately if debugging:
   ~~~sh
   node --test --test-concurrency=1 tests/{desk-*,team-sessions,admin-login-page,agent-desk,password-change,project-source-files,sales-workflow,production-fixes,crm,crm-foundation}.test.js
   ~~~
   The integration fixture runs in PGlite, using the Neon SQL query builder without a remote connection. It exercises the legacy execution-to-task handoff, all six new migrations twice, server sessions, advisor visibility, consent, verification, stale export denial and redacted financial results. Local checks do not replace a protected preview or Neon acceptance.
4. On a protected preview check both advisor and administrator accounts, plus a second advisor with no access to the first advisor's records. Check mobile and desktop with a signed-out control. No bypass link, cookies, credentials, customer identifiers or full draft text should go into release evidence.

## Expected behavior

| Area | Acceptance check |
| --- | --- |
| Team | Accept one invite once; verify cycle rejection, last-admin protection and loss of access after logout, disablement or role change. Replay the old session against the protected API; expect denial. |
| Inbox | Use a Dubai midnight follow-up, reschedule it and mark it read. The existing execution workflow updates the lead date, 022 creates the task and 024 creates one in-app item per task, due time, user and channel. Repeated refreshes must not duplicate it. Read does not complete a task. The new sync uses the existing daily job and inbox refresh; it is not an instant push service. Test the mail path with a stub only. |
| Assistant | Open the correct lead, edit, regenerate and save an internal review using the offline fallback. Simulate model failure. An edited note must not send, book or publish anything. Test any paid provider separately only when authorized. |
| WhatsApp | Check eight versioned choices, suppression without consent, subsequent opt-out and permission re-check. Use no real number and no real send. A link request is not a send, delivery or read receipt. |
| Transactions | Record a pending unit, verify with supporting dates as an authorized reviewer and try a stale update. Use exact AED and separate deposits, price, commission and recognized revenue. Confirm the audit and cancellation results. |
| Reports | Compare distinct leads, completed visits and conversions across reopened leads, unknown sources, repeated events and the Dubai date boundary. Filters use current ownership and currently verified records. This is a lead-capture cohort, not a ledger of all cash received in the period. Earlier activity before 022 may be incomplete. |
| Exports | Require reporting scope and independent export permission. Compare CSV, XLSX and print counts and totals with screen data. Check a formula-like campaign and repeat after editing a deal: reject the stale request and rerun. Do not log contact details. An export audit records preparation, not delivery. |

## Release gate

No automatic merge. Rebase in sequence against current main, rerun full CI and verify checks on the exact integrated SHA. Check the protected deployment points only at its synthetic database before any write. Confirm a verified backup and recovery rehearsal, a rollback target, runtime permissions and the production change window. Obtain explicit production migration and deployment approval. Monitor login errors, capture, duplicate tasks and authorization failures at cutover, 15 minutes, one hour and one day. If a regression occurs, stop rollout, restore the previous verified application deployment and preserve all writes. Do not restore an old database over live data.
