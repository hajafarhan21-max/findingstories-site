export function downloads(ctx, data) {
  const { panel, api, use, esc } = ctx;
  if (!data.canExport) return;
  const root = panel.querySelector("#export-actions");
  root.innerHTML = `<div class="row">${["csv", "xlsx", "print"].map((kind) => `<button class="alt" data-do="export" data-type="${kind}">${kind === "print" ? "Print" : kind.toUpperCase()}</button>`).join("")}</div>
 <small>Current result · ${esc(data.filters.from)} through ${esc(data.filters.to)} · Dubai. Exports exclude client names, phone numbers, email and notes.</small>`;
  use("export", async (b) => {
    const format = b.dataset.type;
    const req = {
      filters: data.filters,
      format,
      fingerprint: data.fingerprint,
    };
    if (format === "print") {
      const receipt = await api("downloads", req);
      const area = panel.querySelector("#report");
      area.dataset.export = receipt.id;
      try {
        window.print();
      } finally {
        area.removeAttribute("data-export");
      }
      return;
    }
    const response = await fetch("/api/admin/leads?crm=downloads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    if (!response.ok)
      throw new Error((await response.json()).error || "Export denied.");
    const a = document.createElement("a");
    a.href = window.URL.createObjectURL(await response.blob());
    a.download =
      "sales-" + req.filters.from + "-" + req.filters.to + "." + format;
    a.click();
    window.setTimeout(() => window.URL.revokeObjectURL(a.href), 30000);
  });
}
