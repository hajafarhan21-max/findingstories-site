# Phase 2B workflow milestone

This draft covers lead stages, lead history, linked tasks and Dubai calendar views. It uses the existing signed cookie, active CRM accounts and database permissions. PROPERTY_ADVISOR is the agent role. MANAGER inherits reporting scope and can assign leads and manage tasks. Moving leads requires leads/edit, which managers do not have by default. ADMIN retains the existing global admin screens. The new workflow scopes ADMIN to its reporting hierarchy. Only SUPER_ADMIN sees unowned workflow leads. Use the owner picker in Sales Pipeline to grant access. The legacy free-text advisor field alone never grants access.

## Release procedure

1. Create an isolated Neon preview branch from the current schema with sanitized fixtures. Confirm CRM foundation 010, production flags, lead ownership and migrations through 021 are present. Confirm preview variables point only to this branch. DATABASE_URL takes precedence over PRODUCTION_DATABASE_URL. Do not print either value.
2. With the connection provided privately through the shell environment, run the following twice on preview. The migration owns its transaction.

       PGDATABASE="${DATABASE_URL:-$PRODUCTION_DATABASE_URL}" psql -X -v ON_ERROR_STOP=1 -f database/migrations/022_sales_workflow.sql

3. Compare lead and activity counts before and after. No backfill runs. Check crm_record_history on leads, the partial unique index crm_auto_follow, the new crm_tasks fields and the three priority rows. Adjust crm_follow_priorities through privileged SQL if needed. New or rescheduled automatic follow-ups use that mapping.
4. Verify a synthetic lead submission and qualification, login, assignment to two independent agents in sequence, denial for the former owner, a stale stage move, a lost reason, rescheduling across Dubai midnight, completion, and cancellation. Verify the timeline and the old admin forms. Check a non-admin deep link to /admin.html#pipeline. Confirm a disabled user loses workflow access. Never use real outreach for these checks.
5. Obtain production approval only after the preview passes. Confirm a recoverable Neon snapshot, apply 022 to production before switching application traffic, then repeat acceptance with controlled records. No production migration runs during this build.

## Rollback

On SQL error let the transaction roll back. After release, revert application traffic to the prior deployment. Preserve all added columns, tasks and history. If the trigger affects legacy writes, a DBA can run ALTER TABLE leads DISABLE TRIGGER crm_record_history in a maintenance window. Re-enable it with ALTER TABLE leads ENABLE TRIGGER crm_record_history after correction. Reapplying the migration replaces the trigger. Audit the affected interval for missed changes and reconcile from recorded evidence only. Never restore over newer production leads.

## Scope and limits

- The board maps converted to Closed won. Unknown legacy stages remain visible. Scheduling an activity does not assert a stage change, call, attendance or delivery. Calendar tasks are separate from the legacy single next meeting, visit and follow-up fields. Those fields appear once in the schedule. Automatic follow-ups reuse one row per lead. Completion writes a separate receipt.
- Workflow lists at most 500 recent leads, linked tasks from the earliest 1,000 visible manual tasks and 200 recent events per lead. Standalone and opportunity tasks remain in the existing API. Task visibility requires both lead and task scope. Assign tasks to the lead owner so the agent can see them. Lead reassignment does not transfer existing manual tasks.
- Audit starts at migration. Writes outside the audited routes may have no named actor. WhatsApp link clicks from the timeline are best-effort events only. No sending or external reminders occur.
- Pending work includes persistent notifications and a scheduled processor, full calendar sync, AI drafting, messaging templates, user administration and broader legacy session review, performance reporting and exports, and transaction fields. Future calendar sync should use per-user opt-in OAuth, encrypted server-side tokens and an idempotent outbox keyed by task ID and version. No Google permissions are needed here.
- Run npm ci, npm test, npm run typecheck, npm run lint, npm run build and git diff --check. Tests use PGlite and compile Neon query templates locally. A passing local suite cannot establish deployed database readiness.
