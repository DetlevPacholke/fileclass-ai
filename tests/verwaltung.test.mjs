import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { scan, setup, start } from "./hilfe.mjs";

const write = (ctx, name, text = "x") => { const file = path.join(ctx.files, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const list = async (ctx, query = "") => (await ctx.admin.get(`/api/files${query}`)).data;

test("Begrenzung auf freigegebene Ordner", async (t) => {
  const root = fs.mkdtempSync(path.join(process.env.TEMP || "/tmp", "fc-wurzel-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ctx = await start(t, { FILECLASS_ROOTS: root });
  await setup(ctx);
  assert.equal((await ctx.admin.post("/api/scans", { source: ctx.files })).status, 403);
  assert.equal((await ctx.admin.get(`/api/browse?path=${encodeURIComponent(path.join(root, ".."))}`)).status, 403);
  assert.equal((await ctx.admin.get(`/api/browse?path=${encodeURIComponent(root)}`)).status, 200);
  assert.equal((await ctx.admin.post("/api/scans", { source: "relativ" })).status, 400);
  assert.equal((await ctx.admin.post("/api/scans", { source: root })).status, 202);
});

test("Regeln ändern wirkt auf den Bestand", async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  write(ctx, "Personalakte.txt");
  await scan(ctx);
  const { data: rules } = await ctx.admin.get("/api/rules");
  rules.terms.Vertraulich.push("Personalakte");
  const res = await ctx.admin.call("PUT", "/api/rules", rules);
  assert.equal(res.data.changed, 1);
  assert.equal((await list(ctx)).files[0].classification, "Vertraulich");
  assert.equal((await ctx.admin.call("PUT", "/api/rules", { terms: {} })).status, 400);
  assert.equal((await ctx.admin.post("/api/rules/test", { name: "HR\\Personalakte Müller.pdf" })).data.level, "Vertraulich");
});

test("Berichte in allen Formaten, Suche mit Sonderzeichen", async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  write(ctx, "100%_&_Größe.txt"); write(ctx, "normal.txt");
  await scan(ctx);
  assert.equal((await list(ctx, `?q=${encodeURIComponent("100%_")}`)).total, 1);
  const html = (await ctx.admin.get("/api/reports/html")).data.toString("utf8");
  assert.match(html, /100%_&amp;_Größe\.txt/);
  const pdf = await ctx.admin.get("/api/reports/pdf");
  assert.equal(pdf.data.subarray(0, 5).toString(), "%PDF-");
  assert.match(pdf.headers.get("content-disposition"), /fileclass.*-bericht-.*\.pdf/);
  assert.equal((await ctx.admin.get("/api/reports/csv")).data.toString("utf8").trim().split("\r\n").length, 3);
  assert.equal((await ctx.admin.get("/api/reports/exe")).status, 404);
});
