import AdmZip from "adm-zip";

// Strip XML-forbidden control characters from untrusted CRM text.
const text = (v) =>
  String(v ?? "Unknown")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\uFFFE\uFFFF]/gu, " ")
    .slice(0, 500);
const xml = (s) =>
  text(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
const csv = (v) => {
  const cell = text(v);
  const safe =
    /^[\s\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]*[=+@\-＝＋－＠]/u.test(
      cell,
    )
      ? "'" + cell
      : cell;
  return '"' + safe.replaceAll('"', '""') + '"';
};
export function sheetData(data) {
  const header = data.columns.map(([, label]) => label);
  const rows = data.rows.map((r) => data.columns.map(([key]) => r[key]));
  const totals = data.columns.map(([key], i) =>
    i === 0 ? "Total" : (data.totals[key] ?? ""),
  );
  return [header, ...rows, totals];
}
export const asCsv = (data) =>
  Buffer.from(
    "\uFEFF" +
      sheetData(data)
        .map((row) => row.map(csv).join(","))
        .join("\r\n") +
      "\r\n",
    "utf8",
  );

export function asWorkbook(data) {
  const zip = new AdmZip(),
    base = "http://schemas.openxmlformats.org/";
  const pkg = base + "package/2006/",
    rel = base + "officeDocument/2006/relationships",
    sheet = base + "spreadsheetml/2006/main";
  const add = (path, body) =>
    zip.addFile(
      path,
      Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + body,
      ),
    );
  const rels = (type, to) =>
    `<Relationships xmlns="${pkg}relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${to}"/></Relationships>`;
  add(
    "[Content_Types].xml",
    `<Types xmlns="${pkg}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
  );
  add("_rels/.rels", rels("officeDocument", "xl/workbook.xml"));
  add(
    "xl/workbook.xml",
    `<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="Sales cohort" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  add("xl/_rels/workbook.xml.rels", rels("worksheet", "worksheets/sheet1.xml"));
  const rows = sheetData(data);
  // Inline strings, never formulas, even for hostile campaign names. Keep
  // identifiers and money beyond Excel's 15 significant digits as exact text.
  const body = rows
    .map(
      (r, i) =>
        `<row r="${i + 1}">${r
          .map((v, j) => {
            const coord = String.fromCharCode(65 + j) + (i + 1);
            const numeric =
              j >= 7 && /^\d{1,13}(?:\.\d{1,2})?$/.test(String(v));
            return numeric
              ? `<c r="${coord}" t="n"><v>${v}</v></c>`
              : `<c r="${coord}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
          })
          .join("")}</row>`,
    )
    .join("");
  const last = String.fromCharCode(64 + data.columns.length);
  add(
    "xl/worksheets/sheet1.xml",
    `<worksheet xmlns="${sheet}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="19" width="23" customWidth="1"/></cols><sheetData>${body}</sheetData><autoFilter ref="A1:${last}${rows.length - 1}"/></worksheet>`,
  );
  return zip.toBuffer();
}
