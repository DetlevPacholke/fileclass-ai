// Der API-Schlüssel liegt mit Windows DPAPI verschlüsselt im Datenordner und ist an die Adresse des Anbieters gebunden.
import fs from "node:fs";
import path from "node:path";
import { Fehler } from "../auth.mjs";
import { powershell } from "../windows.mjs";

const DPAPI = (method) => `Add-Type -AssemblyName System.Security;$b=[Security.Cryptography.ProtectedData]::${method}([Convert]::FromBase64String($in.data),[Text.Encoding]::UTF8.GetBytes($in.origin),[Security.Cryptography.DataProtectionScope]::CurrentUser);$out=[Convert]::ToBase64String($b);`;

export function createKeyStore(dataDir, env) {
  const file = path.join(dataDir, "ki-schluessel.json");
  const stored = () => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
  const envOrigin = () => new URL(env.FILECLASS_AI_URL || "https://api.anthropic.com").origin;
  const canStore = process.platform === "win32";
  return {
    canStore,
    source(origin) { return env.FILECLASS_AI_KEY && envOrigin() === origin ? "Umgebungsvariable" : stored()?.origin === origin ? "gespeichert" : ""; },
    async save(origin, key) {
      if (!canStore) throw new Fehler(409, "Schlüssel speichern geht nur unter Windows. Sonst die Umgebungsvariable FILECLASS_AI_KEY verwenden.");
      const data = await powershell(DPAPI("Protect"), { data: Buffer.from(key, "utf8").toString("base64"), origin });
      fs.writeFileSync(file, JSON.stringify({ origin, data }), { mode: 0o600 });
    },
    remove() { fs.rmSync(file, { force: true }); },
    async read(origin) {
      const from = this.source(origin);
      if (from === "Umgebungsvariable") return env.FILECLASS_AI_KEY;
      if (!from) return "";
      const plain = await powershell(DPAPI("Unprotect"), { data: stored().data, origin }).catch(() => { throw new Fehler(409, "Der gespeicherte Schlüssel ist mit diesem Windows-Konto nicht lesbar. Bitte neu eingeben."); });
      return Buffer.from(plain, "base64").toString("utf8");
    },
  };
}
