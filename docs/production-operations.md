# Production operations

The **Production Guardian** workflow runs after the repository's Production workflow succeeds and can also be dispatched manually. It checks `/api/health` and public event routes, then runs the authenticated production acceptance journey. The journey creates a uniquely identified synthetic RSVP under the reusable TEST event, verifies its CRM lead, idempotency, capacity, assignment, meeting, site visit, status, activity, report, and CSV export, and archives the synthetic RSVP in a `finally` block.

The acceptance API uses a dedicated machine secret rather than an administrator session. Every read and mutation is constrained by both TEST-event and TEST-RSVP predicates. Preparation archives active synthetic rows left by an interrupted run, repairs the TEST marker on their legacy linked leads, and reconciles every TEST slot to the authoritative count of non-archived confirmed RSVPs. Archival performs the same exact recount while explicitly excluding the row changed in its data-modifying CTE; this avoids PostgreSQL's shared-snapshot visibility trap and makes repeated preparation and cleanup drift-free. Genuine events, RSVPs, slots, and leads are never updated.

The Production and Production Guardian workflows share one concurrency lock. Guardian fails explicitly when its triggering Production workflow failed instead of appearing successful because its only job was skipped. The guardian stops before acceptance when health fails, preserves both logs as a 14-day artifact, and creates or updates one marker-identified GitHub incident with the failing stage and log tail. A later successful run comments on and closes the open incident.

## Operations-agent decision

An OpenAI Agents SDK layer is intentionally not installed. Health assertions, acceptance interpretation, incident classification, and recovery are deterministic and safer as versioned scripts and GitHub Actions. Adding an LLM would introduce a production secret, cost, latency, and nondeterministic incident handling without improving the constrained workflow. Remediation remains a reviewed code change; the guardian has no database credential, admin session, deployment permission, or unrestricted mutation tool. An advisory agent can be reconsidered if incident volume produces multiple recurring failure classes that cannot be classified deterministically.
# Campaign management deployment

Apply `database/migrations/017_campaign_management.sql` manually before deploying the campaign application code. It is additive and idempotent. It links the one requested DRAFT campaign to the existing, uniquely matched, active and verified production Azizi Florence project; if that exact project is absent or duplicated, the guarded insert safely creates no campaign. The migration does not create a project, lead, EOI, booking, revenue, or inventory record. Do not run it through automatic application startup.

Before merging the Azizi Florence acquisition funnel, manually apply `database/migrations/018_azizi_florence_funnel.sql`. It adds the preferred-contact field and permits the funnel's analytics event names. It creates no project, campaign, lead, meeting, site visit, EOI, booking, or analytics record. The existing **Azizi Florence — Pre-Launch EOI Campaign** must already have been explicitly activated in CRM; the public page fails closed unless that exact production campaign and its verified production project are active.

Before deploying the revenue-funnel fixes, manually apply `database/migrations/019_florence_revenue_funnel.sql`. It adds constrained conversion attribution to leads and acquisition events, preserves content/term UTMs on events, and updates the internal event allowlist. The migration is additive and creates no lead or conversion records. Verify the six form/WhatsApp conversion paths with an authenticated production CRM/database read-back after deployment.

## Assistant desk

- `CRON_SECRET`: required for the daily summary at `/api/acquisition?route=daily-summary`, which Vercel calls once a day between 7 and 8 AM Dubai time. It includes visitor, page view and WhatsApp tap counts for the last 24 hours. Without it the route refuses every request.
- `LEAD_AUTO_REPLY`: set to `on` to email each new enquirer one confirmation. Any other value keeps it off.
- Qualified means budget, cash or mortgage, and a call are confirmed, with a buying date within 30 days (`api/_lib/lead-readiness.js`).
