import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { PASSWORT, addUser, scan, setup, start } from "./hilfe.mjs";

test("Ohne Anmeldung ist nichts erreichbar", async (t) => {
  const ctx = await start(t);
  for (const url of ["dashboard", "files", "events", "scans", "rules", "users", "browse", "audit", "reports/csv", "reports/pdf"]) assert.equal((await ctx.admin.get(`/api/${url}`)).status, 401, url);
  assert.equal((await ctx.admin.post("/api/scans", { source: ctx.files })).status, 401);
});

test("Einrichtung nur mit Code und nur einmal", async (t) => {
  const ctx = await start(t), code = ctx.auth.setupCode, file = path.join(ctx.dir, "daten", "einrichtungscode.txt");
  assert.equal(fs.readFileSync(file, "utf8"), code);
  assert.equal((await ctx.admin.post("/api/setup", { name: "Chefin", passwort: PASSWORT, code: "falsch" })).status, 403);
  assert.equal((await ctx.admin.post("/api/setup", { name: "Chefin", passwort: "kurz", code })).status, 400);
  await setup(ctx);
  assert.equal(fs.existsSync(file), false);
  assert.equal((await ctx.client().post("/api/setup", { name: "Zweite", passwort: PASSWORT, code })).status, 409);
});

test("Anmeldung: Cookie, Sperre nach Fehlversuchen, Abmeldung", async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  const user = ctx.client();
  const ok = await user.post("/api/login", { name: "chefin", passwort: PASSWORT });
  assert.match(ok.setCookie, /HttpOnly; SameSite=Strict/);
  await user.refresh();
  assert.equal((await user.post("/api/logout")).status, 200);
  assert.equal((await user.get("/api/files")).status, 401);
  for (let i = 0; i < 5; i += 1) assert.equal((await user.post("/api/login", { name: "Chefin", passwort: "falsch" })).status, 401);
  assert.equal((await user.post("/api/login", { name: "Chefin", passwort: PASSWORT })).status, 429);
});

test("Fremde Adresse, fremde Herkunft, fehlender CSRF-Wert und falscher Inhaltstyp werden abgewiesen", async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  const status = await new Promise((resolve) => http.get({ host: "127.0.0.1", port: ctx.port, path: "/api/state", headers: { Host: "boese.example" } }, (res) => { res.resume(); resolve(res.statusCode); }));
  assert.equal(status, 421);
  assert.equal((await ctx.admin.post("/api/scans", { source: ctx.files }, { Origin: "https://boese.example" })).status, 403);
  assert.equal((await ctx.admin.post("/api/scans", { source: ctx.files }, { "X-CSRF": "" })).status, 403);
  assert.equal((await ctx.admin.post("/api/scans", "{}", { "Content-Type": "text/plain" })).status, 415);
  assert.equal((await ctx.admin.post("/api/scans", "{kaputt")).status, 400);
  assert.match((await ctx.admin.get("/api/state")).headers.get("content-security-policy"), /script-src 'self'/);
});

test("Rollen: Leser liest, Prüfer stuft ein, nur Admin scannt", async (t) => {
  const ctx = await start(t);
  await setup(ctx);
  fs.writeFileSync(path.join(ctx.files, "a.txt"), "x");
  await scan(ctx);
  const { id } = (await ctx.admin.get("/api/files")).data.files[0];
  const reader = await addUser(ctx, "Leser", "leser"), checker = await addUser(ctx, "Prüfer", "pruefer");
  assert.equal((await reader.get("/api/files")).status, 200);
  assert.equal((await reader.post(`/api/files/${id}/classification`, { classification: "Intern" })).status, 403);
  assert.equal((await checker.post(`/api/files/${id}/classification`, { classification: "Intern" })).status, 200);
  for (const user of [reader, checker]) for (const [method, url] of [["GET", "browse"], ["GET", "users"], ["GET", "audit"], ["POST", "scans"], ["POST", "users"], ["PUT", "rules"]]) assert.equal((await user.call(method, `/api/${url}`, method === "GET" ? undefined : {})).status, 403, url);
  const users = (await ctx.admin.get("/api/users")).data;
  const me = users.find((u) => u.role === "admin"), other = users.find((u) => u.role === "leser");
  assert.equal((await ctx.admin.call("PATCH", `/api/users/${me.id}`, { aktiv: false })).status, 409);
  assert.equal((await ctx.admin.call("PATCH", `/api/users/${other.id}`, { aktiv: false })).status, 200);
  assert.equal((await reader.get("/api/files")).status, 401);
});
