import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import AdmZip from "adm-zip";
import { classify, riskScore, DEFAULT_TERMS } from "./classify.mjs";
import { broadAccess, connectShare, readAcls } from "./windows.mjs";
import { Fehler } from "./auth.mjs";
import { now } from "./db.mjs";

const GROUPS = {
  Dokument: "doc docx odt rtf txt md", Tabelle: "xls xlsx xlsm ods csv", Präsentation: "ppt pptx odp", PDF: "pdf",
  Bild: "png jpg jpeg gif webp tif tiff bmp svg", Archiv: "zip 7z rar tar gz", Code: "js mjs cjs ts tsx jsx py java cs go rs sql ps1 sh",
  Audio: "mp3 wav flac m4a", Video: "mp4 mov avi mkv webm",
};
const CATEGORY = new Map(Object.entries(GROUPS).flatMap(([group, list]) => list.split(" ").map((ext) => [ext, group])));
export const CATEGORIES = [...Object.keys(GROUPS), "Sonstige"];
const SKIP = new Set(["$recycle.bin", "system volume information"]);
const MAX_OFFICE = 100 * 1024 * 1024, MAX_PART = 4 * 1024 * 1024, MAX_HASH = 50 * 1024 * 1024, BATCH = 250;
const norm = (value) => (process.platform === "win32" ? value.toLowerCase() : value);
export const fileId = (value) => crypto.createHash("sha256").update(norm(value)).digest("hex").slice(0, 32);

const xmlText = (value) => value.replace(/<[^>]*>/g, "").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&apos;", "'").replaceAll("&amp;", "&").trim().slice(0, 300);

export function officeMetadata(file) {
  const zip = new AdmZip(file);
  const part = (name) => {
    const entry = zip.getEntry(name);
    return entry && entry.header.size <= MAX_PART ? entry.getData().toString("utf8") : "";
  };
  const props = new Map();
  for (const chunk of part("docProps/custom.xml").split("<property ").slice(1)) {
    const name = chunk.match(/^[^>]*\bname="([^"]+)"/)?.[1];
    if (name) props.set(name, xmlText(chunk.slice(chunk.indexOf(">") + 1).split("</property>")[0]));
  }
  let label = "", labelId = "";
  for (const [name, value] of props) {
    const match = name.match(/^MSIP_Label_([0-9a-f-]{36})_Name$/i);
    if (match && props.get(`MSIP_Label_${match[1]}_Enabled`)?.toLowerCase() !== "false") { label = value; labelId = match[1].toLowerCase(); }
  }
  labelId ||= part("docMetadata/LabelInfo.xml").match(/<\w+:label\b[^>]*\bid="\{?([0-9a-f-]{36})\}?"/i)?.[1].toLowerCase() || "";
  return { author: xmlText(part("docProps/core.xml").match(/<dc:creator>([^<]*)</)?.[1] || ""), label, labelId };
}

// Gibt den bereinigten Pfad zurück und setzt die optionale Begrenzung FILECLASS_ROOTS durch
export async function allowedPath(input, roots) {
  const raw = String(input ?? "").trim();
  if (!raw || raw.includes("\0") || !path.isAbsolute(raw)) throw new Fehler(400, "Bitte einen vollständigen Pfad angeben.");
  if (/^\\\\[?.]\\/.test(raw)) throw new Fehler(400, "Gerätepfade sind nicht erlaubt.");
  const wanted = path.resolve(raw);
  if (!roots.length) return wanted;
  const real = await fsp.realpath(wanted).catch(() => wanted);
  if (!roots.some((root) => { const rel = path.relative(root, real); return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel)); })) throw new Fehler(403, "Dieser Ordner ist nicht zum Scannen freigegeben.");
  return real;
}

async function* walk(root, state) {
  if ((await fsp.lstat(root)).isFile()) { yield root; return; }
  const stack = [root];
  while (stack.length && !state.cancelled) {
    const current = stack.pop();
    let entries;
    try { entries = await fsp.readdir(current, { withFileTypes: true }); } catch (error) {
      if (current === root) throw error;
      state.errors += 1; state.incomplete = true;
      continue;
    }
    for (const entry of entries) { // Verknüpfungen werden nicht verfolgt
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) { if (!SKIP.has(entry.name.toLowerCase())) stack.push(full); } else if (entry.isFile()) yield full;
    }
  }
}

const sha256 = (file) => new Promise((resolve, reject) => {
  const hash = crypto.createHash("sha256");
  fs.createReadStream(file).on("error", reject).on("data", (chunk) => hash.update(chunk)).on("end", () => resolve(hash.digest("hex")));
});

export function createScanner(store, roots, aclReader = readAcls) {
  let active = null, finished = Promise.resolve();
  const rules = () => ({ terms: store.setting("terms", DEFAULT_TERMS), labels: store.setting("labels", {}) });

  async function inspect(file, state, options) {
    const stat = await fsp.stat(file);
    const extension = path.extname(file).slice(1).toLowerCase();
    let meta = { author: "", label: "", labelId: "" };
    if (["docx", "xlsx", "xlsm", "pptx"].includes(extension) && stat.size <= MAX_OFFICE) {
      try { meta = officeMetadata(file); } catch { /* beschädigt oder verschlüsselt: nur Dateisystemdaten */ }
    }
    return {
      id: fileId(file), path: file, name: path.basename(file), extension, category: CATEGORY.get(extension) || "Sonstige", size: stat.size,
      modified_at: stat.mtime.toISOString(), created_at: stat.birthtime.toISOString(), ...meta,
      hash: options.hashFiles && stat.size <= MAX_HASH ? await sha256(file) : "",
      folders: path.relative(state.base, path.dirname(file)).split(path.sep).filter(Boolean),
    };
  }

  function save(record, acl, state, actor) {
    const broad = acl.ok ? broadAccess(acl.entries) : [];
    const old = store.one("SELECT * FROM files WHERE id=?", record.id);
    const auto = classify(record, state.rules);
    const keep = old && old.classification_source.startsWith("Manuell");
    const level = keep ? old.classification : auto.level, source = keep ? old.classification_source : auto.source;
    const next = { modified_at: record.modified_at, size: String(record.size), owner: acl.owner, broad: JSON.stringify(broad), label: record.label, classification: level };
    if (!old) store.event(record, "Entdeckt", null, null, level, actor);
    else {
      if (!old.present) store.event(record, "Wieder gefunden", null, null, null, actor);
      for (const [field, value] of Object.entries(next)) {
        if (String(old[field] ?? "") !== String(value ?? "")) store.event(record, "Geändert", field, String(old[field] ?? ""), String(value ?? ""), actor);
      }
    }
    store.run(`INSERT INTO files(id,path,name,extension,category,size,modified_at,created_at,discovered_at,last_seen_at,scan_id,present,author,owner,broad,acl_state,label,label_id,classification,classification_source,risk_score,hash)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET path=excluded.path,name=excluded.name,extension=excluded.extension,category=excluded.category,size=excluded.size,modified_at=excluded.modified_at,
        created_at=excluded.created_at,last_seen_at=excluded.last_seen_at,scan_id=excluded.scan_id,present=1,author=excluded.author,owner=excluded.owner,broad=excluded.broad,acl_state=excluded.acl_state,
        label=excluded.label,label_id=excluded.label_id,classification=excluded.classification,classification_source=excluded.classification_source,risk_score=excluded.risk_score,
        hash=CASE WHEN excluded.hash<>'' THEN excluded.hash WHEN files.modified_at=excluded.modified_at AND files.size=excluded.size THEN files.hash ELSE '' END`,
      record.id, record.path, record.name, record.extension, record.category, record.size, record.modified_at, record.created_at, now(), now(), state.id,
      record.author, acl.owner, next.broad, acl.ok ? "gelesen" : "nicht lesbar", record.label, record.labelId, level, source, riskScore(level, broad), record.hash);
  }

  async function flush(batch, state, actor) {
    if (!batch.length) return;
    let acls;
    try { acls = await aclReader(batch.map((item) => item.path)); } catch { acls = batch.map(() => ({ ok: false, owner: "", entries: [] })); }
    store.transaction(() => batch.forEach((record, i) => save(record, acls[i], state, actor)));
    state.filesFound += batch.length;
    batch.length = 0;
  }

  function markMissing(state, actor) {
    const prefix = state.source.endsWith(path.sep) ? state.source : state.source + path.sep;
    const gone = store.all("SELECT id,path FROM files WHERE present=1 AND scan_id<>?", state.id).filter((file) => norm(file.path).startsWith(norm(prefix)) || norm(file.path) === norm(state.source));
    store.transaction(() => gone.forEach((file) => { store.run("UPDATE files SET present=0 WHERE id=?", file.id); store.event(file, "Nicht mehr gefunden", null, null, null, actor); }));
  }

  async function work(state, options, actor) {
    let release = async () => {};
    try {
      if (options.username) release = await connectShare(state.source, options.username, options.password);
      options.password = "";
      const root = await fsp.lstat(state.source);
      state.base = root.isFile() ? path.dirname(state.source) : state.source;
      const batch = [];
      let seen = 0;
      for await (const file of walk(state.source, state)) {
        if (state.cancelled) break;
        if (seen >= options.maxFiles) { state.incomplete = state.truncated = true; break; }
        seen += 1;
        try { batch.push(await inspect(file, state, options)); } catch { state.errors += 1; state.incomplete = true; }
        if (batch.length >= BATCH) await flush(batch, state, actor);
      }
      await flush(batch, state, actor);
      if (!state.cancelled && !state.incomplete) markMissing(state, actor);
      state.status = state.cancelled ? "Abgebrochen" : "Abgeschlossen";
      state.message = state.cancelled ? "Der Scan wurde abgebrochen" : state.truncated ? "Obergrenze erreicht, es gibt weitere Dateien" : state.errors ? "Abgeschlossen, einzelne Einträge waren nicht lesbar" : "Scan abgeschlossen";
    } catch {
      state.status = "Fehlgeschlagen";
      state.message = "Der Pfad oder die Freigabe ist nicht erreichbar.";
    } finally {
      await release();
      store.run("UPDATE scans SET status=?,finished_at=?,files_found=?,errors=?,message=? WHERE id=?", state.status, now(), state.filesFound, state.errors, state.message, state.id);
      active = null;
    }
  }

  return {
    async start(actor, body) {
      if (active) throw new Fehler(409, "Es läuft bereits ein Scan.");
      const source = await allowedPath(body.source, roots);
      if (active) throw new Fehler(409, "Es läuft bereits ein Scan.");
      const options = {
        username: String(body.username || "").slice(0, 200), password: String(body.password || "").slice(0, 500), hashFiles: body.hashFiles === true,
        maxFiles: Math.max(1, Math.min(Math.trunc(Number(body.maxFiles)) || 10000, 500000)),
      };
      const state = active = { id: crypto.randomUUID(), source, status: "Läuft", filesFound: 0, errors: 0, message: "Bestand wird erfasst", rules: rules() };
      store.run("INSERT INTO scans(id,source,status,started_at,message,actor) VALUES(?,?,?,?,?,?)", state.id, source, state.status, now(), state.message, actor);
      store.audit(actor, "Scan gestartet", source);
      finished = work(state, options, actor);
      return this.state(state.id);
    },
    state(id) {
      if (active?.id === id) return { id, source: active.source, status: active.status, files_found: active.filesFound, errors: active.errors, message: active.message };
      return store.one("SELECT * FROM scans WHERE id=?", id);
    },
    cancel(id) { if (active?.id === id) active.cancelled = true; },
    // Wendet geänderte Regeln auf den Bestand an, ohne die Dateien erneut zu lesen
    reclassify(actor) {
      const current = rules();
      const sources = store.all("SELECT DISTINCT source FROM scans").map((row) => row.source).sort((a, b) => b.length - a.length);
      let changed = 0;
      store.transaction(() => {
        for (const file of store.all("SELECT * FROM files WHERE present=1 AND classification_source NOT LIKE 'Manuell%'")) {
          const root = sources.find((item) => norm(file.path).startsWith(norm(item.endsWith(path.sep) ? item : item + path.sep))) || path.dirname(file.path);
          const { level, source } = classify({ name: file.name, label: file.label, labelId: file.label_id, folders: path.relative(root, path.dirname(file.path)).split(path.sep).filter(Boolean) }, current);
          if (level === file.classification && source === file.classification_source) continue;
          store.run("UPDATE files SET classification=?,classification_source=?,risk_score=? WHERE id=?", level, source, riskScore(level, JSON.parse(file.broad)), file.id);
          if (level !== file.classification) { store.event(file, "Klassifiziert", "classification", file.classification, level, actor); changed += 1; }
        }
      });
      return changed;
    },
    async close() { if (active) active.cancelled = true; await finished; },
  };
}
