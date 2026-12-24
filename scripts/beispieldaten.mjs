// Legt einen kleinen, frei erfundenen Dateibestand zum Ausprobieren an.
// Aufruf: npm run beispiel -- C:\Pfad\zum\neuen\Ordner
import fs from "node:fs";
import path from "node:path";
import AdmZip from "adm-zip";

const target = process.argv[2];
if (!target) { console.error("Bitte einen neuen Ordner angeben."); process.exit(1); }
const root = path.resolve(target);
if (fs.existsSync(root)) { console.error("Der Ordner existiert bereits."); process.exit(1); }

const xml = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
function docx(file, author, paragraphs, label = "") {
  const zip = new AdmZip(), id = "11111111-2222-3333-4444-555555555555";
  zip.addFile("[Content_Types].xml", Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/></Types>'));
  zip.addFile("_rels/.rels", Buffer.from('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="r2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="r3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties" Target="docProps/custom.xml"/></Relationships>'));
  zip.addFile("docProps/core.xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>${xml(author)}</dc:creator></cp:coreProperties>`));
  const prop = (pid, name, value) => `<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="${pid}" name="${name}"><vt:lpwstr>${value}</vt:lpwstr></property>`;
  zip.addFile("docProps/custom.xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">${label ? prop(2, `MSIP_Label_${id}_Enabled`, "true") + prop(3, `MSIP_Label_${id}_Name`, xml(label)) : ""}</Properties>`));
  zip.addFile("word/document.xml", Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${xml(p)}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  zip.writeZip(file);
}
const put = (name, text) => { const file = path.join(root, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const doc = (name, ...rest) => docx(path.join(root, name), ...rest);

doc("Personal/Gehaltsliste 2026.docx", "Erika Beispiel", ["Gehaltsliste Januar 2026", "Max Muster, Personalnummer 1001, Grundgehalt 4.250 Euro, IBAN DE02 1203 0000 0000 2020 51", "Petra Probe, Personalnummer 1002, Grundgehalt 4.900 Euro"]);
doc("Personal/Vertrauliche Beurteilung.docx", "Erika Beispiel", ["Beurteilung Max Muster", "Die Zielvereinbarung wurde erfüllt. Ein Gespräch zu längeren Krankheitszeiten ist geplant."]);
doc("Geschäftsführung/Strategie 2027.docx", "Paul Beispiel", ["Geplante Übernahme der Beispiel GmbH", "Kaufpreisrahmen und Verhandlungsstand sind bis zur Unterzeichnung geheim zu halten."], "Streng vertraulich");
doc("Marketing/Öffentliche Pressemitteilung.docx", "Mia Muster", ["Neues Produkt vorgestellt", "Die Muster AG zeigt ihre neue Kaffeemaschine auf der Messe."]);
doc("Technik/Nicht-öffentliche Hinweise.docx", "Ole Probe", ["Hinweise für Mitarbeitende", "Die Wartung findet am ersten Montag im Monat statt."]);
put("Technik/Netzplan intern.txt", "Netzplan Standort Nord\nServer srv-01 im Netz 192.0.2.0/24, Verwaltung nur über das Wartungsnetz.\n");
put("Technik/Zugang Testsystem.txt", "Testsystem\nBenutzer: demo\nKennwort: Beispiel-Kennwort-123\n");
put("Vertrieb/Internet-Rechnung.csv", "Nummer;Betrag\n4711;39,90\n4712;39,90\n");
put("Vertrieb/Kundenliste.csv", "Name;E-Mail;Umsatz\nMuster AG;einkauf@muster.example;120000\nProbe GmbH;info@probe.example;80000\n");
put("Allgemein/Kantine.md", "# Speiseplan\n\nMontag: Gemüseeintopf\nDienstag: Nudeln\n");
put("Allgemein/Protokoll Teamrunde.txt", "Teilnehmende: Mia, Ole, Paul\nThema: Raumplanung im Frühjahr\n");
console.log(`Beispielbestand angelegt: ${root}`);
