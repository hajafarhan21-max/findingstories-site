import test from "node:test";
import assert from "node:assert/strict";
import Zip from "adm-zip";
import { fixture } from "./desk-db.mjs";
import { reportData, signatureOf } from "../api/_lib/crm/reports.js";
import { prepareExport } from "../api/_lib/crm/exports.js";
import { asCsv } from "../api/_lib/crm/report-files.js";

test("report parity, access, tamper detection, formula neutralization and audit", async (t) => {
  const { sql, lead, agent, other, actor, access } = await fixture(t, [
    "migrations/027_unit_transactions",
    "migrations/028_sales_reporting",
  ]);
  const filters = {
    from: "2026-12-01",
    to: "2027-01-02",
    source: "",
    campaign: "",
    team: null,
    user: null,
    format: "screen",
  };
  await sql`UPDATE leads SET captured_at='2026-12-30 21:00Z',utm_campaign='  =1+1',source='<test & "offer">' WHERE id=${lead.id}`;
  const screen = await reportData(access(actor), filters);
  assert.equal(screen.totals.count, 1);
  const request = { filters, format: "csv", fingerprint: signatureOf(screen) };
  assert.equal((await prepareExport(access(agent), request)).status, 403);
  assert.equal(
    (
      await prepareExport(access(actor), {
        ...request,
        filters: { ...filters, campaign: "missing" },
      })
    ).status,
    409,
  );
  assert.equal((await prepareExport(access(other), request)).status, 403);
  assert.equal(
    (await sql`SELECT id FROM crm_audit_logs WHERE action='report_export'`)
      .length,
    0,
  );
  const csv = await prepareExport(access(actor), request);
  assert.equal(csv.status, 200);
  assert.equal(csv.rows, screen.rows.length);
  assert.equal(csv.content.toString().split("\r\n").length, 4);
  assert.match(csv.content.toString(), /"' {2}=1\+1"/);
  for (const val of ["@", "+", "-", "\t=", "\uFEFF=", "\r\n+"])
    assert.ok(
      asCsv({ rows: [{ k: val }], columns: [["k", "Header"]], totals: {} })
        .toString()
        .includes("\n\"'"),
    );
  const x = await prepareExport(access(actor), { ...request, format: "xlsx" });
  const zip = new Zip(x.content);
  const sheet = zip.readAsText("xl/worksheets/sheet1.xml");
  assert.doesNotMatch(sheet, /<f[ >]|<hyperlink/);
  assert.match(sheet, /&lt;test &amp; &quot;offer&quot;&gt;/);
  assert.equal((sheet.match(/<row /g) || []).length, screen.rows.length + 2);
  assert.ok(sheet.includes(screen.totals.income));
  const print = await prepareExport(access(actor), {
    ...request,
    format: "print",
  });
  assert.equal(print.rows, screen.rows.length);
  const logs =
    await sql`SELECT actor_id,after_value FROM crm_audit_logs WHERE action='report_export'`;
  assert.equal(logs.length, 3);
  assert.ok(
    logs.every((u) => u.actor_id === actor.id && u.after_value.rows === 1),
  );
  assert.doesNotMatch(JSON.stringify(logs), /Synthetic|offer|phone|@example/);
});
