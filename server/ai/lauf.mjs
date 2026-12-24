import crypto from "node:crypto";
import fs from "node:fs";
import { Fehler } from "../auth.mjs";
import { now } from "../db.mjs";
import { KiFehler, PROMPT_VERSION, createProvider } from "./anbieter.mjs";
import { MAX_FILE, kindOf, looksLikeInjection, mask, readText, shorten } from "./text.mjs";

export const isLocal = (url) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
export const fileState = (file) => `${file.modified_at}|${file.size}`;

export function buildPrompt(name, text, { partial }) {
  const mark = crypto.randomBytes(12).toString("hex");
  return `Dateiname: ${JSON.stringify(name)}\n${partial ? "Hinweis: Es liegt nur ein Teil des Inhalts vor.\n" : ""}Der Dokumentinhalt steht zwischen den beiden Zeilen mit der Kennung ${mark}.\n\n=== ANFANG ${mark} ===\n${text}\n=== ENDE ${mark} ===\n\nSchätze den Schutzbedarf ein.`;
}

export function createRunner(store, { getConfig, keys }) {
  let active = null, finished = Promise.resolve(), last = store.setting("ai-lauf", null);

  // Begründet, warum eine Datei nicht an die KI geht. Leer heißt: darf geprüft werden.
  function blocked(file, config) {
    if (!kindOf(file.extension)) return "Dateityp nicht unterstützt";
    if (file.size > MAX_FILE) return "Datei zu groß";
    if (file.classification === "Streng vertraulich" && !config.allowStrict && !isLocal(config.baseUrl)) return "Streng vertraulich, Übertragung gesperrt";
    return "";
  }

  function save(file, fields, actor) {
    const old = store.one("SELECT need,level FROM ai_results WHERE file_id=?", file.id);
    const row = { need: "", level: "", confidence: "", reason: "", data_types: "[]", notes: "[]", model: "", content_key: "", tokens_in: 0, tokens_out: 0, error: "", ...fields };
    store.run(`INSERT INTO ai_results(file_id,status,need,level,confidence,reason,data_types,notes,model,content_key,file_state,tokens_in,tokens_out,error,analyzed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(file_id) DO UPDATE SET status=excluded.status,need=excluded.need,level=excluded.level,confidence=excluded.confidence,reason=excluded.reason,data_types=excluded.data_types,notes=excluded.notes,model=excluded.model,
        content_key=excluded.content_key,file_state=excluded.file_state,tokens_in=excluded.tokens_in,tokens_out=excluded.tokens_out,error=excluded.error,analyzed_at=excluded.analyzed_at`,
      file.id, row.status, row.need, row.level, row.confidence, row.reason, row.data_types, row.notes, row.model, row.content_key, fileState(file), row.tokens_in, row.tokens_out, row.error, now());
    if (row.need && (old?.need !== row.need || old?.level !== row.level)) store.event(file, "KI-Einschätzung", "ki", old?.need ? `${old.need}, ${old.level}` : "", `${row.need}, ${row.level}`, `KI (${actor})`);
  }

  async function analyse(file, state, config, ask, actor) {
    const { signal } = state.abort;
    const stat = fs.statSync(file.path);
    file = { ...file, size: stat.size, modified_at: stat.mtime.toISOString() };
    const reason = blocked(file, config);
    if (reason) { state.skipped += 1; return; }
    const { text, incomplete } = await readText(file.path, kindOf(file.extension), signal);
    if (text.replace(/\s/g, "").length < 3) { save(file, { status: "Kein Text" }, actor); state.empty += 1; return; }
    const { text: safe, found } = config.mask ? mask(text) : { text, found: mask(text).found };
    const { text: part, cut } = shorten(safe, config.maxChars);
    const partial = incomplete || cut;
    const name = config.mask ? mask(file.name).text : file.name;
    const contentKey = crypto.createHash("sha256").update(JSON.stringify([PROMPT_VERSION, config.provider, config.baseUrl, config.model, config.effort, partial, name, part])).digest("hex");
    const old = store.one("SELECT content_key FROM ai_results WHERE file_id=? AND status='Bewertet'", file.id);
    if (!state.force && old?.content_key === contentKey) {
      store.run("UPDATE ai_results SET file_state=? WHERE file_id=?", fileState(file), file.id);
      state.unchanged += 1;
      return;
    }
    const { result, model, tokensIn, tokensOut } = await ask(buildPrompt(name, part, { partial }), signal);
    const notes = [];
    if (partial) notes.push("Nur ein Teil des Inhalts wurde bewertet");
    if (Object.keys(found).length) notes.push(`Im Text erkannt: ${Object.entries(found).map(([k, n]) => `${n}× ${k}`).join(", ")}${config.mask ? " (vor der Übertragung ersetzt)" : ""}`);
    if (result.anweisungen_im_dokument || looksLikeInjection(text)) notes.push("Das Dokument enthält möglicherweise Anweisungen an eine KI. Bitte selbst prüfen");
    if (result.stufe === "Öffentlich" && Object.keys(found).some((k) => k !== "E-Mail")) notes.push("Widerspruch: als öffentlich eingeschätzt, enthält aber erkannte Schutzdaten");
    save(file, {
      status: "Bewertet", need: result.schutzbedarf, level: result.stufe, confidence: result.sicherheit, reason: mask(result.begruendung).text, data_types: JSON.stringify(result.datenarten),
      notes: JSON.stringify(notes), model, content_key: contentKey, tokens_in: tokensIn, tokens_out: tokensOut,
    }, actor);
    state.rated += 1; state.tokensIn += tokensIn; state.tokensOut += tokensOut;
  }

  async function work(files, state, config, key, actor) {
    const ask = createProvider(config, key);
    let next = 0, failures = 0;
    const lane = async () => {
      while (next < files.length && !state.abort.signal.aborted) {
        const file = files[next];
        next += 1;
        try { await analyse(file, state, config, ask, actor); failures = 0; } catch (error) {
          if (state.abort.signal.aborted) return;
          const known = error instanceof KiFehler;
          const text = known ? error.message : error.code ? "Datei nicht lesbar" : error.message;
          state.errors += 1;
          // Eine frühere Bewertung bleibt bei einem Verbindungsfehler erhalten
          if (!store.one("SELECT 1 FROM ai_results WHERE file_id=? AND status='Bewertet'", file.id)) save(file, { status: known ? error.status : "Fehler", error: text }, actor);
          state.lastError = text;
          if (known) failures += 1;
          if (error.fatal || failures >= 5) { state.stopped = true; state.abort.abort(); return; }
        } finally { state.done += 1; }
      }
    };
    await Promise.all(Array.from({ length: config.parallel }, lane));
    state.status = state.stopped ? "Angehalten" : state.abort.signal.aborted ? "Abgebrochen" : "Abgeschlossen";
    state.finishedAt = now();
    last = publicState(state);
    store.setSetting("ai-lauf", last);
    store.audit(actor, "KI-Prüfung beendet", `${state.status}: ${state.rated} bewertet, ${state.unchanged} unverändert, ${state.errors} Fehler`);
    active = null;
  }

  const publicState = ({ abort, force, stopped, ...rest }) => rest;

  function plan(files, config, force) {
    const reasons = {}, open = [];
    for (const file of files) {
      const reason = blocked(file, config) || (!force && file.ai_status === "Bewertet" && !file.ai_stale ? "Bereits bewertet" : "");
      if (reason) reasons[reason] = (reasons[reason] || 0) + 1; else open.push(file);
    }
    return { open, reasons };
  }

  return {
    plan,
    state: () => (active ? publicState(active) : last),
    async start(actor, files, force) {
      if (active) throw new Fehler(409, "Es läuft bereits eine KI-Prüfung.");
      const config = getConfig();
      if (!config.ready) throw new Fehler(409, config.missing);
      const { open } = plan(files, config, force);
      if (!open.length) throw new Fehler(409, "Für diese Auswahl gibt es nichts zu prüfen.");
      const chosen = open.slice(0, config.perRun);
      const state = active = { id: crypto.randomUUID(), status: "Läuft", total: chosen.length, left: open.length - chosen.length, done: 0, rated: 0, unchanged: 0, skipped: 0, empty: 0, errors: 0, tokensIn: 0, tokensOut: 0, lastError: "", target: config.baseUrl, model: config.model, startedAt: now(), force, abort: new AbortController() };
      let key;
      try { key = await keys.read(new URL(config.baseUrl).origin); } catch (error) { active = null; throw error; }
      store.audit(actor, "KI-Prüfung gestartet", `${chosen.length} Dateien an ${config.baseUrl} (${config.model})`);
      finished = work(chosen, state, config, key, actor).catch((error) => { console.error("KI-Prüfung:", error); active = null; });
      return publicState(state);
    },
    cancel() { active?.abort.abort(); },
    async close() { active?.abort.abort(); await finished; },
  };
}
