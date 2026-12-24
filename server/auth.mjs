import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { product } from "./extension.mjs";

const scrypt = promisify(crypto.scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const RANK = { leser: 1, pruefer: 2, admin: 3 };
const HOURS = 10;
const sha = (value) => crypto.createHash("sha256").update(value).digest("hex");

export class Fehler extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("hex")}:${(await scrypt(password, salt, 32, COST)).toString("hex")}`;
}

async function checkPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  return crypto.timingSafeEqual(await scrypt(password, Buffer.from(salt, "hex"), 32, COST), Buffer.from(hash, "hex"));
}

function validName(name) {
  const value = String(name ?? "").trim();
  if (!/^[\p{L}\p{N}._@ -]{2,60}$/u.test(value)) throw new Fehler(400, "Name: 2 bis 60 Buchstaben, Ziffern, Leerzeichen oder . _ @ -");
  return value;
}

function validPassword(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 200) throw new Fehler(400, "Das Passwort braucht 12 bis 200 Zeichen.");
  return password;
}

export async function createAuth(store, { secureCookie }) {
  const cookieName = `${secureCookie ? "__Host-" : ""}${product.slug}-sitzung`;
  const codeFile = path.join(store.dataDir, "einrichtungscode.txt");
  const dummy = await hashPassword(crypto.randomUUID());
  const failures = new Map();
  const hasUsers = () => store.one("SELECT COUNT(*) n FROM users").n > 0;
  let setupCode = "";
  if (!hasUsers()) {
    setupCode = crypto.randomBytes(9).toString("base64url");
    fs.writeFileSync(codeFile, setupCode, { mode: 0o600 });
  }

  function current(req) {
    const raw = (req.headers.cookie || "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${cookieName}=`));
    if (!raw) return null;
    return store.one(`SELECT u.id, u.name, u.role, s.csrf, s.token FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token=? AND s.expires>? AND u.active=1`, sha(raw.slice(cookieName.length + 1)), Date.now()) || null;
  }

  function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString("base64url");
    store.run("DELETE FROM sessions WHERE expires<=?", Date.now());
    store.run("INSERT INTO sessions(token,user_id,csrf,expires) VALUES(?,?,?,?)", sha(token), userId, crypto.randomBytes(24).toString("base64url"), Date.now() + HOURS * 3600e3);
    res.setHeader("Set-Cookie", `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${HOURS * 3600}${secureCookie ? "; Secure" : ""}`);
  }

  const activeAdmins = () => store.one("SELECT COUNT(*) n FROM users WHERE role='admin' AND active=1").n;

  return {
    hasUsers, current,
    get setupCode() { return setupCode; },

    async setup(res, { name, passwort, code }) {
      if (hasUsers()) throw new Fehler(409, "Die Einrichtung ist bereits abgeschlossen.");
      const given = Buffer.from(sha(String(code ?? "").trim())), wanted = Buffer.from(sha(setupCode));
      if (!setupCode || !crypto.timingSafeEqual(given, wanted)) throw new Fehler(403, "Der Einrichtungscode stimmt nicht.");
      const user = validName(name), hash = await hashPassword(validPassword(passwort));
      if (hasUsers()) throw new Fehler(409, "Die Einrichtung ist bereits abgeschlossen.");
      const { lastInsertRowid } = store.run("INSERT INTO users(name,password,role) VALUES(?,?,'admin')", user, hash);
      setupCode = "";
      fs.rmSync(codeFile, { force: true });
      store.audit(user, "Ersteinrichtung");
      startSession(res, lastInsertRowid);
    },

    async login(res, { name, passwort }) {
      const key = String(name ?? "").trim().toLowerCase().slice(0, 60);
      const state = failures.get(key);
      if (state?.until > Date.now()) throw new Fehler(429, "Zu viele Fehlversuche. Bitte in fünf Minuten erneut versuchen.");
      const user = store.one("SELECT * FROM users WHERE name=? AND active=1", key);
      // Auch bei unbekanntem Namen rechnen, damit die Antwortzeit nichts verrät
      const ok = await checkPassword(String(passwort ?? "").slice(0, 200), user?.password || dummy);
      if (!user || !ok) {
        const count = (state && !state.until ? state.count : 0) + 1;
        if (failures.size > 5000) failures.clear();
        failures.set(key, { count, until: count >= 5 ? Date.now() + 5 * 60e3 : 0 });
        store.audit(user ? user.name : "Unbekannt", "Anmeldung fehlgeschlagen");
        throw new Fehler(401, "Name oder Passwort stimmt nicht.");
      }
      failures.delete(key);
      store.audit(user.name, "Angemeldet");
      startSession(res, user.id);
    },

    logout(req, res) {
      const user = current(req);
      if (user) store.run("DELETE FROM sessions WHERE token=?", user.token);
      res.setHeader("Set-Cookie", `${cookieName}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureCookie ? "; Secure" : ""}`);
    },

    async changePassword(user, { alt, neu }) {
      const row = store.one("SELECT password FROM users WHERE id=?", user.id);
      if (!await checkPassword(String(alt ?? "").slice(0, 200), row.password)) throw new Fehler(403, "Das bisherige Passwort stimmt nicht.");
      store.run("UPDATE users SET password=? WHERE id=?", await hashPassword(validPassword(neu)), user.id);
      store.run("DELETE FROM sessions WHERE user_id=? AND token<>?", user.id, user.token);
      store.audit(user.name, "Passwort geändert");
    },

    users: () => store.all("SELECT id,name,role,active FROM users ORDER BY name"),

    async addUser(actor, { name, passwort, rolle }) {
      if (!RANK[rolle]) throw new Fehler(400, "Unbekannte Rolle.");
      const user = validName(name), hash = await hashPassword(validPassword(passwort));
      if (store.one("SELECT id FROM users WHERE name=?", user)) throw new Fehler(409, "Diesen Namen gibt es schon.");
      store.run("INSERT INTO users(name,password,role) VALUES(?,?,?)", user, hash, rolle);
      store.audit(actor.name, "Benutzer angelegt", `${user} (${rolle})`);
    },

    async updateUser(actor, id, { rolle, aktiv, passwort }) {
      const user = store.one("SELECT * FROM users WHERE id=?", Number(id));
      if (!user) throw new Fehler(404, "Benutzer nicht gefunden.");
      const role = rolle ?? user.role, active = aktiv === undefined ? user.active : aktiv ? 1 : 0;
      if (!RANK[role]) throw new Fehler(400, "Unbekannte Rolle.");
      const hash = passwort ? await hashPassword(validPassword(passwort)) : user.password;
      if (user.role === "admin" && user.active && (role !== "admin" || !active) && activeAdmins() < 2) throw new Fehler(409, "Der letzte aktive Administrator muss bleiben.");
      store.run("UPDATE users SET role=?,active=?,password=? WHERE id=?", role, active, hash, user.id);
      if (!active || passwort) store.run("DELETE FROM sessions WHERE user_id=? AND token<>?", user.id, actor.token);
      store.audit(actor.name, "Benutzer geändert", `${user.name}: ${role}, ${active ? "aktiv" : "gesperrt"}${passwort ? ", neues Passwort" : ""}`);
    },
  };
}
