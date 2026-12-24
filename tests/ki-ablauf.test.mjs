import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { scan } from "./hilfe.mjs";
import { mock, prepare } from "./ki-hilfe.mjs";

test("Ablauf: bewerten, getrennt ausweisen, übernehmen, berichten", async (t) => {
  const ai = await mock(t), ctx = await prepare(t, ai);
  ctx.put("Liste.txt", "Gehalt Max Muster 4250 Euro, IBAN DE02 1203 0000 0000 2020 51, max@muster.example");
  await scan(ctx);
  const run = await ctx.run();
  assert.deepEqual([run.status, run.rated, run.errors, run.tokensIn], ["Abgeschlossen", 1, 0, 10]);
  const sent = JSON.stringify(ai.requests[0].body);
  assert.ok(sent.includes("4250") && sent.includes("[IBAN]") && sent.includes("[E-MAIL]"));
  assert.ok(!sent.includes("2020 51") && !sent.includes("max@muster") && !sent.includes(path.basename(ctx.dir)), "Pfad und maskierte Angaben dürfen nicht übertragen werden");
  assert.equal(ai.requests[0].headers.authorization, undefined);
  const file = (await ctx.list())["Liste.txt"];
  assert.deepEqual([file.classification, file.ai_need, file.ai_level], ["Nicht klassifiziert", "hoch", "Vertraulich"]);
  assert.equal(Object.keys(await ctx.list("?ki=Weicht%20ab")).length, 1);
  const html = (await ctx.admin.get("/api/reports/html")).data.toString();
  assert.match(html, /Abweichungen zwischen KI und Klassifizierung/);
  assert.match(html, /Enthält Gehaltsangaben/);
  assert.match((await ctx.admin.get("/api/reports/csv")).data.toString(), /KI-Einschätzung: Schutzbedarf/);
  assert.equal((await ctx.admin.get("/api/reports/pdf")).data.subarray(0, 5).toString(), "%PDF-");
  const adopted = await ctx.admin.post(`/api/ai/files/${file.id}/adopt`);
  assert.deepEqual([adopted.data.classification, adopted.data.classification_source], ["Vertraulich", "Manuell, KI-Vorschlag übernommen"]);
  await scan(ctx);
  assert.equal((await ctx.list())["Liste.txt"].classification, "Vertraulich");
});

test("Unveränderte Dateien werden nicht erneut übertragen, geänderte schon", async (t) => {
  const ai = await mock(t), ctx = await prepare(t, ai);
  ctx.put("a.txt", "erster Inhalt");
  await scan(ctx); await ctx.run();
  assert.equal((await ctx.run()).status, 409);
  ctx.put("a.txt", "zweiter, längerer Inhalt");
  await scan(ctx);
  const file = (await ctx.list())["a.txt"];
  assert.equal(file.ai_stale, 1);
  assert.equal((await ctx.admin.post(`/api/ai/files/${file.id}/adopt`)).status, 409);
  await ctx.run();
  assert.equal(ai.requests.length, 2);
  fs.utimesSync(path.join(ctx.files, "a.txt"), new Date(), new Date(Date.now() + 5000));
  await scan(ctx);
  assert.equal((await ctx.run()).unchanged, 1);
  assert.equal(ai.requests.length, 2);
  await ctx.run({ force: true });
  assert.equal(ai.requests.length, 3);
});

test("Ohne Freigabe wird nichts übertragen", async (t) => {
  const ai = await mock(t), ctx = await prepare(t, ai, { consent: false });
  ctx.put("a.txt", "Inhalt");
  await scan(ctx);
  const res = await ctx.run();
  assert.equal(res.status, 409);
  assert.match(res.data.error, /nicht freigegeben/);
  assert.equal(ai.requests.length, 0);
});
