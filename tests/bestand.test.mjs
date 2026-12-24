import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { office, scan, setup, start } from "./hilfe.mjs";

const windows = process.platform === "win32";
const write = (ctx, name, text = "x") => { const file = path.join(ctx.files, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const list = async (ctx, query = "") => (await ctx.admin.get(`/api/files${query}`)).data;

test("Scan: Einstufung, Label, manuelle Einstufung bleibt, Verlauf, verschwundene Dateien", async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  office(path.join(ctx.files, "Brief.docx"), { creator: "M &amp; K", label: "Vertraulich" });
  const gone = write(ctx, "Internet-Rechnung.pdf");
  write(ctx, "Intern/Plan.txt");
  write(ctx, "Defekt.docx", "kein Office");
  const first = await scan(ctx, { hashFiles: true });
  assert.deepEqual([first.status, first.files_found, first.errors], ["Abgeschlossen", 4, 0]);
  const by = Object.fromEntries((await list(ctx)).files.map((f) => [f.name, f]));
  assert.deepEqual([by["Brief.docx"].author, by["Brief.docx"].classification, by["Brief.docx"].classification_source], ["M & K", "Vertraulich", "Vertraulichkeitslabel"]);
  assert.equal(by["Internet-Rechnung.pdf"].classification, "Nicht klassifiziert");
  assert.equal(by["Plan.txt"].classification_source, "Regel: Ordner");
  assert.equal(by["Plan.txt"].hash.length, 64);
  await ctx.admin.post(`/api/files/${by["Plan.txt"].id}/classification`, { classification: "Streng vertraulich" });
  fs.rmSync(gone);
  await scan(ctx);
  const after = await list(ctx);
  assert.equal(after.total, 3);
  const plan = after.files.find((f) => f.name === "Plan.txt");
  assert.deepEqual([plan.classification, plan.hash.length], ["Streng vertraulich", 64]);
  assert.equal((await list(ctx, "?fehlend=1")).files[0].name, "Internet-Rechnung.pdf");
  const events = (await ctx.admin.get("/api/events")).data.events;
  assert.ok(events.some((e) => e.event_type === "Klassifiziert" && e.actor === "Chefin"));
  assert.ok(events.some((e) => e.event_type === "Nicht mehr gefunden"));
  await ctx.admin.post(`/api/files/${plan.id}/classification`, {});
  assert.equal((await list(ctx)).files.find((f) => f.name === "Plan.txt").classification, "Intern");
});

test("Unvollständiger Scan markiert nichts als verschwunden", async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  for (let i = 0; i < 5; i += 1) write(ctx, `d${i}.txt`);
  await scan(ctx);
  assert.match((await scan(ctx, { maxFiles: 2 })).message, /Obergrenze/);
  assert.equal((await list(ctx)).total, 5);
});

test("Echte Windows-Rechte erhöhen das Risiko", { skip: !windows }, async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  const open = write(ctx, "Vertraulich offen.txt"), closed = write(ctx, "Vertraulich zu ä €.txt");
  execFileSync("icacls", [open, "/grant", "*S-1-1-0:F"], { stdio: "ignore" });
  await scan(ctx);
  const files = Object.fromEntries((await list(ctx)).files.map((f) => [f.path, f]));
  assert.ok(JSON.parse(files[open].broad).some((b) => b.group === "Jeder" && b.write));
  assert.equal(files[closed].acl_state, "gelesen");
  assert.ok(files[closed].owner);
  assert.ok(files[open].risk_score > files[closed].risk_score);
  const acl = (await ctx.admin.get(`/api/files/${files[open].id}/acl`)).data;
  assert.ok(acl.ok && acl.entries.some((e) => e.sid === "S-1-1-0" && e.name && e.rights));
});
