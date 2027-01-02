import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import { fixture } from "./desk-db.mjs";
import { issueSession, authenticate } from "../api/_lib/auth.js";
import { fillInbox, receipts } from "../api/_lib/crm/inbox.js";
import { draft } from "../api/_lib/crm/advisor.js";
import { whatsappAction } from "../api/_lib/crm/whatsapp.js";
import { saveDeal } from "../api/_lib/crm/deals.js";
import { reportData, signatureOf } from "../api/_lib/crm/reports.js";
import { prepareExport } from "../api/_lib/crm/exports.js";

test("Sales desk migration stack: legacy follow-up, draft isolation, verified AED and stale exports", async (t) => {
  const migrations = (await readdir("database/migrations"))
    .filter((p) => /^0(05|2[3-8])_.*\.sql$/.test(p))
    .sort()
    .map((p) => "migrations/" + p.slice(0, -4));
  assert.equal(migrations.length, 7);
  const saved = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = randomUUID();
  t.after(() => {
    if (saved === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = saved;
  });
  const { sql, actor, agent, other, lead, access } = await fixture(t, [
    ...migrations,
    ...migrations,
  ]);
  const token = await issueSession(sql, agent);
  const req = { headers: { cookie: "fs_admin=" + token } };
  assert.equal((await authenticate(req, sql)).id, agent.id);
  // The existing revenue workflow writes the execution and the lead's date.
  // Only the 022 task should feed the inbox, never a second message.
  await sql`INSERT INTO follow_up_executions(lead_id,recommendation_id,action_type,execution_status,snoozed_until,next_follow_up)
  VALUES(${lead.id},'fixture','follow_up','snoozed','2026-05-04 20:00Z','2026-05-04 20:00Z')`;
  await sql`UPDATE leads SET next_follow_up_at=(SELECT next_follow_up FROM follow_up_executions WHERE lead_id=${lead.id}),
  captured_at='2026-05-04 19:59Z',phone='+12025550131',consent=false WHERE id=${lead.id}`;
  assert.equal(
    await fillInbox(sql, agent.id, new Date("2026-05-04T20:00:00Z")),
    1,
  );
  assert.equal((await receipts(access(agent))).length, 1);
  assert.equal((await receipts(access(other))).length, 0);
  assert.ok(
    await draft(
      access(agent),
      { action: "draft", mode: "summary", lead: lead.id },
      async () => {
        throw Error("offline");
      },
    ),
  );
  assert.ok(
    !(await whatsappAction(access(agent), { lead: lead.id, action: "status" }))
      .permitted,
  );
  const admin = access(actor),
    filters = {
      from: "2026-05-04",
      to: "2026-05-06",
      user: null,
      team: null,
      source: "",
      campaign: "",
    };
  const original = await reportData(admin, filters);
  const exportRequest = {
    filters,
    format: "csv",
    fingerprint: signatureOf(original),
  };
  const base = {
    action: "save",
    lead: lead.id,
    project: "Synthetic",
    developer: "Test",
    unit: "DEMO-1",
    price: "1000000",
    deposit: "50000",
    commission: "18000.00",
    recognized: "0",
    eoi: "2026-05-04",
    paid: "2026-05-05",
    reserved: "2026-05-05",
    kyc: "2026-05-05",
    spa: null,
    recognized_on: null,
    state: "pending",
    reason: "Synthetic fixture",
  };
  const row = await saveDeal(access(agent), {
    ...base,
    id: null,
    version: 0,
    opportunity: null,
  });
  const verified = await saveDeal(admin, {
    ...base,
    id: row.id,
    version: 1,
    opportunity: row.opportunity_id,
    state: "verified",
    spa: "2026-05-06",
    recognized: "3000.01",
    recognized_on: "2026-05-06",
  });
  assert.equal(verified.version, 2);
  assert.equal((await prepareExport(admin, exportRequest)).status, 409);
  const current = await reportData(admin, filters);
  assert.equal(current.totals.verifiedLeads, 1);
  assert.equal(current.totals.income, "3000.01");
  const exported = await prepareExport(admin, {
    ...exportRequest,
    fingerprint: signatureOf(current),
  });
  assert.equal(exported.status, 200);
  assert.match(exported.content.toString(), /3000\.01/);
  assert.doesNotMatch(exported.content.toString(), /12025550131/);
  await sql`UPDATE crm_users SET active=false WHERE id=${agent.id}`;
  assert.equal(await authenticate(req, sql), null);
  assert.deepEqual(await receipts(access(agent)), []);
});
