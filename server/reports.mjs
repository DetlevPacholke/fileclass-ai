import PDFDocument from "pdfkit";
import * as extension from "./extension.mjs";

export const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const day = (value) => (value ? new Date(value).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "");
export const broadText = (file) => JSON.parse(file.broad || "[]").map((item) => `${item.group} (${item.write ? "schreiben" : "lesen"})`).join(", ");
const HTML_LIMIT = 20000, PDF_LIMIT = 1000;

const columns = [
  { title: "Datei", value: (f) => f.name },
  { title: "Pfad", value: (f) => f.path },
  { title: "Klassifizierung", value: (f) => f.classification },
  { title: "Quelle", value: (f) => f.classification_source },
  { title: "Risiko", value: (f) => f.risk_score },
  { title: "Breite Rechte", value: (f) => (f.acl_state === "gelesen" ? broadText(f) || "keine" : "nicht lesbar") },
  { title: "Eigentümer", value: (f) => f.owner || "" },
  { title: "Autor", value: (f) => f.author || "" },
  { title: "Label", value: (f) => f.label || f.label_id || "" },
  { title: "Geändert", value: (f) => day(f.modified_at) },
  ...extension.reportColumns,
];

// Zellen, die eine Tabellenkalkulation als Formel ausführen würde, werden entschärft
const cell = (value) => {
  const text = String(value ?? "");
  return `"${(/^[\s]*[=+\-@]/.test(text) && typeof value !== "number" ? `'${text}` : text).replaceAll('"', '""')}"`;
};
export const csv = (files) => `\uFEFF${[columns.map((c) => cell(c.title)), ...files.map((f) => columns.map((c) => cell(c.value(f))))].map((row) => row.join(";")).join("\r\n")}\r\n`;

function overview(files) {
  const levels = new Map();
  for (const file of files) levels.set(file.classification, (levels.get(file.classification) || 0) + 1);
  return [
    ["Dateien", files.length], ["Hohes Risiko (ab 70)", files.filter((f) => f.risk_score >= 70).length],
    ["Rechte nicht lesbar", files.filter((f) => f.acl_state !== "gelesen").length], ...[...levels].sort(),
  ];
}

export function html(files, { filter, actor }) {
  const shown = files.slice(0, HTML_LIMIT), e = escapeHtml;
  const table = (heads, rows) => `<table><thead><tr>${heads.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v) => `<td>${e(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const extra = extension.summary(files).map((s) => `<section class="${e(s.kind || "")}"><h2>${e(s.title)}</h2>${s.note ? `<p>${e(s.note)}</p>` : ""}${s.rows.length ? table(s.heads, s.rows.slice(0, HTML_LIMIT)) : "<p>Keine Einträge.</p>"}</section>`).join("");
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${e(extension.product.name)}-Bericht</title><style>
body{font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:#14231f;margin:32px;background:#fff}h1{margin:0}h2{margin:32px 0 8px;font-size:18px}p{color:#50625c;max-width:80ch}
table{border-collapse:collapse;width:100%;font-size:12px}th,td{border:1px solid #dce5e1;padding:6px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#f0f5f3}
.zahlen{max-width:420px}.ki{border-left:5px solid #6a4fb0;padding-left:16px;background:#f7f4fd}@media print{body{margin:0}}</style></head><body>
<h1>${e(extension.product.name)}-Bericht</h1><p>Erstellt am ${e(day(new Date().toISOString()))} von ${e(actor)}. Filter: ${e(filter)}.</p>
<div class="zahlen">${table(["Kennzahl", "Wert"], overview(files))}</div>${extra}<h2>Dateien</h2>
${shown.length < files.length ? `<p>Gezeigt werden die ersten ${shown.length} von ${files.length} Dateien. Der CSV-Bericht enthält alle.</p>` : ""}
${table(columns.map((c) => c.title), shown.map((f) => columns.map((c) => c.value(f))))}</body></html>`;
}

// Die eingebauten PDF-Schriften kennen nur westeuropäische Zeichen
const latin = (value) => String(value ?? "").normalize("NFC").replace(/[^\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018-\u201e\u2022\u2026\u20ac\n]/gu, "?");

export function pdf(files, { filter, actor }, stream) {
  const doc = new PDFDocument({ size: "A4", margin: 42, bufferPages: true, info: { Title: `${extension.product.name}-Bericht` } });
  doc.pipe(stream);
  doc.font("Helvetica-Bold").fontSize(20).fillColor("#174d3d").text(`${extension.product.name}-Bericht`);
  doc.font("Helvetica").fontSize(9).fillColor("#50625c").text(latin(`Erstellt am ${day(new Date().toISOString())} von ${actor}. Filter: ${filter}.`)).moveDown();
  for (const [name, value] of overview(files)) doc.fontSize(10).fillColor("#14231f").text(latin(`${name}: ${value}`));
  for (const s of extension.summary(files)) {
    doc.moveDown().font("Helvetica-Bold").fontSize(13).fillColor(s.kind === "ki" ? "#6a4fb0" : "#174d3d").text(latin(s.title));
    doc.font("Helvetica").fontSize(8.5).fillColor("#50625c");
    if (s.note) doc.text(latin(s.note));
    doc.fillColor("#14231f");
    for (const row of s.rows.slice(0, 200)) doc.text(latin(`• ${row.map((v, i) => (i ? `${s.heads[i]}: ${v}` : v)).join(" · ")}`));
    if (s.rows.length > 200) doc.text(`Weitere ${s.rows.length - 200} Einträge stehen im HTML- und CSV-Bericht.`);
    if (!s.rows.length) doc.text("Keine Einträge.");
  }
  doc.moveDown().font("Helvetica-Bold").fontSize(13).fillColor("#174d3d").text("Dateien");
  if (files.length > PDF_LIMIT) doc.font("Helvetica").fontSize(8.5).fillColor("#50625c").text(`Gezeigt werden die ersten ${PDF_LIMIT} von ${files.length} Dateien. Der CSV-Bericht enthält alle.`);
  doc.moveDown(0.5);
  for (const file of files.slice(0, PDF_LIMIT)) {
    if (doc.y > 750) doc.addPage();
    doc.font("Helvetica-Bold").fontSize(9).fillColor("#14231f").text(latin(file.name));
    doc.font("Helvetica").fontSize(7.5).fillColor("#50625c").text(latin(file.path));
    doc.text(latin(columns.slice(2).map((c) => [c.title, c.value(file)]).filter(([, v]) => v !== "" && v !== null && v !== undefined).map(([t, v]) => `${t}: ${v}`).join(" · ")));
    doc.moveDown(0.6);
  }
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.fontSize(7.5).fillColor("#6e7d78").text(`Seite ${i + 1} von ${count}`, 42, 812, { align: "center", lineBreak: false });
  }
  doc.end();
}
