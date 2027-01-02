import { randomUUID } from "node:crypto";
import { z } from "zod";
import { hasPermission } from "../rbac.js";
import { digest } from "../auth.js";
import { json, method, parseJson } from "../http.js";
import {
  reportAccess,
  reportData,
  reportInput,
  signatureOf,
} from "./reports.js";
import { asWorkbook, asCsv } from "./report-files.js";
const command = z
  .object({
    filters: reportInput,
    format: z.enum(["csv", "xlsx", "print"]),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();

export async function prepareExport(a, raw) {
  const params = command.parse(raw);
  const { sql, identity } = a;
  if (!(await hasPermission(sql, identity, "exports", "export")))
    return { status: 403 };
  const { filters, format } = params;
  const data = await reportData(a, filters);
  if (!data) return { status: 403 };
  if (data.tooLarge) return { status: 413 };
  const hash = signatureOf(data);
  if (hash !== params.fingerprint) return { status: 409 };
  const content =
    format === "csv"
      ? asCsv(data)
      : format === "xlsx"
        ? asWorkbook(data)
        : null;
  if (content?.length > 3500000) return { status: 413 };
  const id = randomUUID();
  // Hash user-supplied filter values for traceability without storing search text.
  const audit = {
    format,
    rows: data.rows.length,
    from: filters.from,
    to: filters.to,
    team: filters.team,
    user: filters.user,
    filter: digest(JSON.stringify(filters)),
    fingerprint: hash,
    event: "prepared_not_delivered",
  };
  const logged =
    await sql`INSERT INTO crm_audit_logs(actor_id,action,entity_type,entity_id,after_value)
   SELECT ${identity.id},'report_export','sales_report',${id},${JSON.stringify(audit)}::jsonb
   FROM crm_users u WHERE u.id=${identity.id} AND u.active AND u.role=${identity.role}
   AND EXISTS(SELECT 1 FROM crm_role_permissions WHERE role=u.role AND resource='exports' AND action='export') RETURNING id`;
  if (!logged.length) return { status: 403 };
  return { status: 200, id, format, content, rows: data.rows.length };
}
export default async function exportsRoute(req, res) {
  if (!method(req, res, ["POST"])) return;
  try {
    const a = await reportAccess(req, res);
    if (!a) return;
    const r = await prepareExport(a, parseJson(req));
    if (r.status !== 200)
      return json(res, r.status, {
        error:
          r.status === 409
            ? "Report changed. Run it again before exporting."
            : r.status === 413
              ? "Narrow the date range."
              : "Export permission required.",
      });
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (r.format === "print") return json(res, 200, { id: r.id, rows: r.rows });
    const name = "sales-" + r.id + "." + r.format;
    res.setHeader("Content-Disposition", 'attachment; filename="' + name + '"');
    res.setHeader(
      "Content-Type",
      r.format === "csv"
        ? "text/csv; charset=utf-8"
        : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.statusCode = 200;
    res.end(r.content);
  } catch (e) {
    json(res, e instanceof z.ZodError ? 400 : 503, {
      error: "Report export was not completed.",
    });
  }
}
