import test from "node:test";
import assert from "node:assert/strict";
import { classify, riskScore } from "../server/classify.mjs";
import { broadAccess } from "../server/windows.mjs";
import { csv } from "../server/reports.mjs";

const level = (name, folders = []) => classify({ name, folders }).level;

test("Dateinamen werden wortgenau eingestuft", () => {
  const cases = {
    "Nicht-öffentlich.docx": "Intern", "nichtöffentlich.pdf": "Intern", "Öffentlicher Bericht.pdf": "Öffentlich", "oeffentlich_2026.txt": "Öffentlich",
    "Internet-Rechnung.pdf": "Nicht klassifiziert", "anstrengend.txt": "Nicht klassifiziert", "Secretary.docx": "Nicht klassifiziert", "Republic.pdf": "Nicht klassifiziert",
    "Unvertraulich.txt": "Nicht klassifiziert", "Nicht vertraulich.txt": "Nicht klassifiziert", "Vertrauliche Liste.xlsx": "Vertraulich", "Streng-vertraulich_Plan.docx": "Streng vertraulich",
    "strengVertraulich.docx": "Streng vertraulich", "Interne Notiz.md": "Intern", "TOP SECRET.txt": "Streng vertraulich", "Protokoll.docx": "Nicht klassifiziert", "Non-Public.txt": "Intern",
  };
  for (const [name, expected] of Object.entries(cases)) assert.equal(level(name), expected, name);
});

test("Zerlegte Umlaute werden erkannt", () => assert.equal(level("Öffentlich.txt".normalize("NFD")), "Öffentlich"));

test("Dateiname geht vor Ordner, näherer Ordner vor entferntem", () => {
  assert.equal(level("Plan.txt", ["Vertraulich"]), "Vertraulich");
  assert.equal(level("öffentlich.txt", ["Vertraulich"]), "Öffentlich");
  assert.equal(level("Plan.txt", ["Vertraulich", "Intern"]), "Intern");
});

test("Label hat Vorrang und kann zugeordnet werden", () => {
  assert.equal(classify({ name: "öffentlich.docx", label: "Vertraulich" }).level, "Vertraulich");
  assert.equal(classify({ name: "x.docx", label: "C3" }, { labels: { C3: "Streng vertraulich" } }).level, "Streng vertraulich");
  assert.deepEqual(classify({ name: "intern.docx", label: "Unbekanntes Label" }), { level: "Intern", source: "Regel: Dateiname" });
});

test("Breite Rechte werden über die Kennung erkannt", () => {
  const all = 0x1f01ff, read = 0x1200a9;
  assert.deepEqual(broadAccess([{ sid: "S-1-1-0", mask: all, allow: true }]), [{ group: "Jeder", wide: true, write: true }]);
  assert.deepEqual(broadAccess([{ sid: "S-1-5-32-545", mask: read, allow: true }]), [{ group: "Benutzer", wide: false, write: false }]);
  assert.deepEqual(broadAccess([{ sid: "S-1-1-0", mask: all, allow: false }, { sid: "S-1-1-0", mask: all, allow: true }]), []);
  assert.deepEqual(broadAccess([{ sid: "S-1-5-18", mask: all, allow: true }]), []);
});

test("Risiko steigt mit Schutzstufe und Rechten", () => {
  const everyone = [{ group: "Jeder", wide: true, write: true }];
  assert.equal(riskScore("Streng vertraulich", everyone), 100);
  assert.ok(riskScore("Vertraulich", everyone) > riskScore("Vertraulich"));
  assert.equal(riskScore("Öffentlich", [{ group: "Jeder", wide: true, write: false }]), riskScore("Öffentlich"));
});

test("CSV entschärft Formeln", () => {
  const text = csv([{ name: "=1+1.txt", path: "C:\\a\"b", broad: "[]", acl_state: "gelesen", risk_score: 5 }]);
  assert.match(text, /"'=1\+1\.txt"/);
  assert.match(text, /a""b/);
});
