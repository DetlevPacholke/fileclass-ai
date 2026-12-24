// FileClassAI erweitert FileClass um eine KI-Einschätzung. Die Klassifizierung nach Regeln bleibt davon unberührt.
import { Fehler } from "./auth.mjs";
import { rank } from "./classify.mjs";
import { KiFehler, NEEDS, createProvider } from "./ai/anbieter.mjs";
import { buildPrompt, createRunner, isLocal } from "./ai/lauf.mjs";
import { createKeyStore } from "./ai/schluessel.mjs";

export const product = { name: "FileClassAI", slug: "fileclass-ai", port: 8791 };
export const schema = `CREATE TABLE IF NOT EXISTS ai_results(
  file_id TEXT PRIMARY KEY REFERENCES files(id) ON DELETE CASCADE, status TEXT NOT NULL, need TEXT, level TEXT, confidence TEXT, reason TEXT, data_types TEXT, notes TEXT,
  model TEXT, content_key TEXT, file_state TEXT, tokens_in INTEGER, tokens_out INTEGER, error TEXT, analyzed_at TEXT NOT NULL);`;
export const select = `, a.status ai_status, a.need ai_need, a.level ai_level, a.confidence ai_confidence, a.reason ai_reason, a.data_types ai_data_types, a.notes ai_notes, a.model ai_model, a.error ai_error, a.analyzed_at ai_analyzed_at,
  (a.file_state<>f.modified_at||'|'||f.size) ai_stale`;
export const join = "LEFT JOIN ai_results a ON a.file_id=f.id";

const RANK_SQL = (column) => `CASE ${column} WHEN 'Öffentlich' THEN 1 WHEN 'Intern' THEN 2 WHEN 'Vertraulich' THEN 3 WHEN 'Streng vertraulich' THEN 4 ELSE 0 END`;
const HIGHER = `(a.need<>'' AND ${RANK_SQL("a.level")}>${RANK_SQL("f.classification")})`, DIFFERENT = "(a.need<>'' AND a.level<>f.classification)";
const FILTERS = {
  "Schutzbedarf normal": "a.need='normal'", "Schutzbedarf hoch": "a.need='hoch'", "Schutzbedarf sehr hoch": "a.need='sehr hoch'", "Weicht ab": DIFFERENT, "KI höher als Klassifizierung": HIGHER,
  "Mit Hinweis": "(a.notes IS NOT NULL AND a.notes<>'[]')", "Ohne Einschätzung": "(a.need IS NULL OR a.need='')", Fehler: "a.status IN ('Fehler','Abgelehnt')",
};
export function filters(query, where) { if (Object.hasOwn(FILTERS, query.ki)) where.push(FILTERS[query.ki]); }

const list = (value) => JSON.parse(value || "[]").join("; ");
const rated = (file) => Boolean(file.ai_need);
export const reportColumns = [
  { title: "KI-Einschätzung: Schutzbedarf", value: (f) => (rated(f) ? f.ai_need : f.ai_status || "nicht geprüft") },
  { title: "KI-Einschätzung: Stufe", value: (f) => f.ai_level || "" },
  { title: "KI: Sicherheit", value: (f) => f.ai_confidence || "" },
  { title: "KI: Begründung", value: (f) => f.ai_reason || "" },
  { title: "KI: Datenarten", value: (f) => list(f.ai_data_types) },
  { title: "KI: Hinweise", value: (f) => [list(f.ai_notes), rated(f) && f.ai_stale ? "Datei seitdem geändert" : "", f.ai_error].filter(Boolean).join("; ") },
  { title: "KI: Modell", value: (f) => f.ai_model || "" },
];
export function summary(files) {
  const done = files.filter(rated), different = done.filter((f) => f.ai_level !== f.classification);
  const needs = [...NEEDS].reverse();
  different.sort((a, b) => needs.indexOf(a.ai_need) - needs.indexOf(b.ai_need) || (rank(b.ai_level) - rank(b.classification)) - (rank(a.ai_level) - rank(a.classification)));
  return [
    { kind: "ki", title: "KI-Einschätzung zum Schutzbedarf", note: "Automatisch erzeugter Vorschlag einer KI, kein Prüfergebnis. Er verändert die Klassifizierung nicht und kann falsch sein.", heads: ["Schutzbedarf laut KI", "Dateien"], rows: [...needs.map((n) => [n, done.filter((f) => f.ai_need === n).length]), ["ohne Einschätzung", files.length - done.length]] },
    { kind: "ki", title: "Abweichungen zwischen KI und Klassifizierung", note: "Diese Dateien zuerst prüfen.", heads: ["Datei", "Klassifizierung", "Stufe laut KI", "Schutzbedarf laut KI", "Sicherheit", "Begründung der KI"], rows: different.map((f) => [f.name, f.classification, f.ai_level, f.ai_need, f.ai_confidence, f.ai_reason]) },
  ];
}

const DEFAULTS = { provider: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-opus-5-6", effort: "low", mask: true, allowStrict: false, maxChars: 40000, perRun: 200, parallel: 2, consent: null };
const whole = (value, min, max, name) => { const n = Number(value); if (!Number.isInteger(n) || n < min || n > max) throw new Fehler(400, `${name}: ganze Zahl von ${min} bis ${max}.`); return n; };

export function checkConfig(body) {
  let url;
  try { url = new URL(String(body.baseUrl || "").trim()); } catch { throw new Fehler(400, "Die Adresse ist ungültig."); }
  if (url.username || url.password || url.search || url.hash) throw new Fehler(400, "Die Adresse darf keine Zugangsdaten oder Zusätze enthalten.");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal(url.href))) throw new Fehler(400, "Außerhalb dieses Rechners ist nur https erlaubt.");
  const model = String(body.model || "").trim();
  if (!/^[\w.:/@+-]{1,120}$/.test(model)) throw new Fehler(400, "Bitte einen gültigen Modellnamen angeben.");
  if (!["anthropic", "openai"].includes(body.provider)) throw new Fehler(400, "Unbekannte Anbieterart.");
  return {
    provider: body.provider, baseUrl: url.href.replace(/\/+$/, ""), model, effort: ["low", "medium", "high"].includes(body.effort) ? body.effort : "low", mask: body.mask !== false, allowStrict: body.allowStrict === true,
    maxChars: whole(body.maxChars, 1000, 400000, "Zeichen je Datei"), perRun: whole(body.perRun, 1, 10000, "Dateien je Lauf"), parallel: whole(body.parallel, 1, 8, "Gleichzeitige Anfragen"),
  };
}

export function routes(app, { store, need, getFile, listFiles, setClassification, env }) {
  const keys = createKeyStore(store.dataDir, env);
  const origin = (config) => new URL(config.baseUrl).origin;
  function getConfig() {
    const config = { ...DEFAULTS, ...store.setting("ai", {}) };
    const local = isLocal(config.baseUrl), keySource = keys.source(origin(config));
    const missing = !keySource && !(local && config.provider === "openai") ? "Es fehlt noch der API-Schlüssel." : config.consent?.target !== config.baseUrl ? "Die Übertragung von Dateiinhalten ist noch nicht freigegeben." : "";
    return { ...config, local, keySource, canStoreKey: keys.canStore, ready: !missing, missing };
  }
  const runner = createRunner(store, { getConfig, keys });

  app.get("/api/ai", (_req, res) => {
    res.json({
      config: getConfig(), run: runner.state(),
      stats: store.one(`SELECT COUNT(*) total, COALESCE(SUM(a.need='normal'),0) normal, COALESCE(SUM(a.need='hoch'),0) hoch, COALESCE(SUM(a.need='sehr hoch'),0) sehr_hoch, COALESCE(SUM(${DIFFERENT}),0) different, COALESCE(SUM(${HIGHER}),0) higher,
        COALESCE(SUM(a.need<>'' AND a.file_state<>f.modified_at||'|'||f.size),0) stale FROM files f ${join} WHERE f.present=1`),
    });
  });
  app.put("/api/ai/config", need("admin"), async (req, res) => {
    if (runner.state()?.status === "Läuft") throw new Fehler(409, "Bitte zuerst die laufende Prüfung beenden.");
    const config = checkConfig(req.body), before = getConfig();
    const key = typeof req.body.key === "string" ? req.body.key.trim() : "";
    if (key && !/^[\x21-\x7e]{8,500}$/.test(key)) throw new Fehler(400, "Der Schlüssel enthält unerlaubte Zeichen.");
    if (key) await keys.save(origin(config), key);
    else if (req.body.removeKey || origin(config) !== origin(before)) keys.remove(); // ein Schlüssel geht nie an eine andere Adresse
    config.consent = req.body.consent === true ? (before.consent?.target === config.baseUrl ? before.consent : { target: config.baseUrl, by: req.user.name, at: new Date().toISOString() }) : null;
    store.setSetting("ai", config);
    store.audit(req.user.name, "KI-Einstellungen geändert", `${config.baseUrl}, ${config.model}, Übertragung ${config.consent ? "freigegeben" : "nicht freigegeben"}, Maskierung ${config.mask ? "an" : "aus"}, Streng vertraulich ${config.allowStrict ? "erlaubt" : "gesperrt"}`);
    res.json(getConfig());
  });
  app.post("/api/ai/test", need("admin"), async (req, res) => {
    const config = getConfig();
    if (!config.keySource && !config.local) throw new Fehler(409, "Es fehlt noch der API-Schlüssel.");
    try {
      const answer = await createProvider(config, await keys.read(origin(config)))(buildPrompt("Speiseplan.txt", "Speiseplan der Kantine: Montag Gemüseeintopf, Dienstag Nudeln.", { partial: false }), AbortSignal.timeout(120000));
      res.json({ model: answer.model, need: answer.result.schutzbedarf, level: answer.result.stufe, tokens: answer.tokensIn + answer.tokensOut });
    } catch (error) { throw error instanceof KiFehler ? new Fehler(502, error.message) : error; }
  });
  const choose = (body) => (Array.isArray(body.ids) ? body.ids.slice(0, 1000).map((id) => getFile(String(id))) : listFiles(body.filters && typeof body.filters === "object" ? body.filters : {})).filter((f) => f.present);
  app.post("/api/ai/plan", need("admin"), (req, res) => {
    const config = getConfig(), { open, reasons } = runner.plan(choose(req.body), config, req.body.force === true);
    res.json({ open: open.length, now: Math.min(open.length, config.perRun), reasons, target: config.baseUrl, model: config.model });
  });
  app.post("/api/ai/run", need("admin"), async (req, res) => res.status(202).json(await runner.start(req.user.name, choose(req.body), req.body.force === true)));
  app.delete("/api/ai/run", need("admin"), (_req, res) => { runner.cancel(); res.json({ ok: true }); });
  app.post("/api/ai/files/:id/adopt", need("pruefer"), (req, res) => {
    const file = getFile(req.params.id);
    if (!rated(file)) throw new Fehler(409, "Für diese Datei gibt es keine KI-Einschätzung.");
    if (file.ai_stale) throw new Fehler(409, "Die Datei wurde seit der KI-Einschätzung geändert. Bitte neu prüfen.");
    res.json(setClassification(file.id, file.ai_level, "Manuell, KI-Vorschlag übernommen", req.user.name));
  });
  return () => runner.close();
}
