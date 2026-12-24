// Oberfläche der KI-Einschätzung. Alles, was von der KI stammt, ist violett gekennzeichnet.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Bot, KeyRound, Play, Square } from "lucide-react";
import { type FileRow, NONE, type PageProps, api, date, message, number, tone } from "./api";
import { ErrorLine, Heading, Metric } from "./parts";

export type Page = { id: string; label: string; icon: ReactNode; Page: (props: PageProps) => ReactNode };
type Config = { provider: "anthropic" | "openai"; baseUrl: string; model: string; effort: string; mask: boolean; allowStrict: boolean; maxChars: number; perRun: number; parallel: number; consent: { target: string; by: string; at: string } | null; local: boolean; keySource: string; canStoreKey: boolean; ready: boolean; missing: string };
type Run = { status: string; total: number; left: number; done: number; rated: number; unchanged: number; skipped: number; empty: number; errors: number; tokensIn: number; tokensOut: number; lastError: string; model: string; startedAt: string };
type Stats = Record<"total" | "normal" | "hoch" | "sehr_hoch" | "different" | "higher" | "stale", number>;
type Info = { config: Config; run: Run | null; stats: Stats };
type Plan = { open: number; now: number; reasons: Record<string, number>; target: string; model: string };
type AiRow = FileRow & { ai_status: string | null; ai_need: string; ai_level: string; ai_confidence: string; ai_reason: string; ai_data_types: string; ai_notes: string; ai_model: string; ai_error: string; ai_analyzed_at: string; ai_stale: number };

export const filters = [{ key: "ki", label: "KI", options: ["Schutzbedarf sehr hoch", "Schutzbedarf hoch", "Schutzbedarf normal", "Weicht ab", "KI höher als Klassifizierung", "Mit Hinweis", "Ohne Einschätzung", "Fehler"] }];
const Need = ({ value }: { value: string }) => <span className={`ki-need ${value.replace(" ", "-")}`}><Bot size={13} /> {value}</span>;

export const columns = [{
  title: "KI-Einschätzung",
  Cell: ({ file }: { file: FileRow }) => {
    const row = file as AiRow;
    if (!row.ai_need) return <span className="muted-text" title={row.ai_error || ""}>{row.ai_status || "—"}</span>;
    return <><Need value={row.ai_need} /><div className="owner-cell"><small>{row.ai_level}{row.ai_level !== row.classification && row.classification !== NONE ? " · weicht ab" : ""}{row.ai_stale ? " · veraltet" : ""}</small></div></>;
  },
}];

export function Overview({ stamp, go }: PageProps) {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => { api<Info>("ai").then((info) => setStats(info.stats)).catch(() => undefined); }, [stamp]);
  if (!stats) return null;
  const show = (ki: string) => () => go("inventory", { ki });
  const rated = stats.normal + stats.hoch + stats.sehr_hoch;
  return <section className="ki-panel"><div className="ki-head"><Bot size={18} /><strong>KI-Einschätzung zum Schutzbedarf</strong><span>Vorschlag einer KI, bitte prüfen</span></div>
    <div className="metric-grid">
      <Metric label="Sehr hoch" value={number(stats.sehr_hoch)} detail="Anzeigen" onClick={show("Schutzbedarf sehr hoch")} icon={<Bot />} tone="ki" />
      <Metric label="Hoch" value={number(stats.hoch)} detail="Anzeigen" onClick={show("Schutzbedarf hoch")} icon={<Bot />} tone="ki" />
      <Metric label="Normal" value={number(stats.normal)} detail="Anzeigen" onClick={show("Schutzbedarf normal")} icon={<Bot />} tone="ki" />
      <Metric label="Höher als klassifiziert" value={number(stats.higher)} detail="Anzeigen" onClick={show("KI höher als Klassifizierung")} icon={<AlertTriangle />} tone="ki" />
    </div><p className="note">{number(rated)} von {number(stats.total)} Dateien bewertet. <button className="link-button" onClick={() => go("ai")}>KI-Prüfung öffnen</button></p></section>;
}

export function Details({ file, state, say, changed }: PageProps & { file: FileRow; changed: () => void }) {
  const row = file as AiRow, [busy, setBusy] = useState(false);
  const act = async (work: () => Promise<unknown>, done: string) => { setBusy(true); try { await work(); say(done); changed(); } catch (e) { say(message(e), true); } finally { setBusy(false); } };
  const check = () => act(async () => {
    await api("ai/run", "POST", { ids: [file.id], force: true });
    let run: Run;
    do { await new Promise((r) => setTimeout(r, 700)); run = (await api<Info>("ai")).run!; } while (run.status === "Läuft");
    if (run.errors) throw new Error(run.lastError);
    if (run.skipped) throw new Error("Die Datei wurde nach den Einstellungen nicht übertragen.");
  }, "KI-Prüfung beendet");
  const notes = JSON.parse(row.ai_notes || "[]") as string[], types = JSON.parse(row.ai_data_types || "[]") as string[];
  return <section className="ki-section"><p className="section-label"><Bot size={14} /> KI-EINSCHÄTZUNG</p>
    {row.ai_need ? <>
      <div className="ki-result"><div><small>Schutzbedarf</small><Need value={row.ai_need} /></div><div><small>Vorgeschlagene Stufe</small><span className={tone(row.ai_level)}><span className="class-dot" /></span> <strong>{row.ai_level}</strong></div><div><small>Sicherheit der KI</small><strong>{row.ai_confidence}</strong></div></div>
      <p>{row.ai_reason}</p>
      {types.length > 0 && <div>{types.map((t) => <span className="ki-chip" key={t}>{t}</span>)}</div>}
      {[...notes, ...(row.ai_stale ? ["Die Datei wurde seit dieser Einschätzung geändert"] : [])].map((n) => <div className="ki-note" key={n}><AlertTriangle size={14} /> {n}</div>)}
      <small className="source-hint">{row.ai_model} · {date(row.ai_analyzed_at)} · Vorschlag, kein Prüfergebnis</small>
    </> : <p className="note">{row.ai_status ? `${row.ai_status}${row.ai_error ? `: ${row.ai_error}` : ""}` : "Noch nicht geprüft."}</p>}
    <div className="actions">
      {state.user!.role !== "leser" && row.ai_need && row.ai_level !== row.classification && !row.ai_stale && <button className="secondary-button" disabled={busy} onClick={() => act(() => api(`ai/files/${file.id}/adopt`, "POST"), "Vorschlag übernommen")}>„{row.ai_level}“ übernehmen</button>}
      {state.user!.role === "admin" && <button className="secondary-button" disabled={busy} onClick={check}>{busy ? "Läuft" : "Mit KI prüfen"}</button>}
    </div></section>;
}

const PRESETS: Record<string, { provider: "anthropic" | "openai"; baseUrl: string; model: string }> = {
  "Anthropic (Claude)": { provider: "anthropic", baseUrl: "https://api.anthropic.com", model: "claude-opus-5-6" },
  OpenAI: { provider: "openai", baseUrl: "https://api.openai.com/v1", model: "" },
  Mistral: { provider: "openai", baseUrl: "https://api.mistral.ai/v1", model: "" },
  OpenRouter: { provider: "openai", baseUrl: "https://openrouter.ai/api/v1", model: "" },
  "Ollama (dieser Rechner)": { provider: "openai", baseUrl: "http://localhost:11434/v1", model: "" },
  "LM Studio (dieser Rechner)": { provider: "openai", baseUrl: "http://localhost:1234/v1", model: "" },
};

function AiPage({ state, say, go, stamp, reload }: PageProps) {
  const admin = state.user!.role === "admin";
  const [info, setInfo] = useState<Info | null>(null);
  const [form, setForm] = useState<Config | null>(null);
  const [consent, setConsent] = useState(false);
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [force, setForce] = useState(false);
  const load = useCallback(() => api<Info>("ai").then((next) => { setInfo(next); return next; }).catch((e) => { setError(message(e)); return null; }), []);
  useEffect(() => { load().then((next) => { if (next) { setForm((old) => old || next.config); setConsent((old) => old || Boolean(next.config.consent && next.config.consent.target === next.config.baseUrl)); } }); }, [load, stamp]);
  const running = info?.run?.status === "Läuft";
  useEffect(() => { if (!running) return; const timer = window.setInterval(() => load().then((next) => { if (next && next.run?.status !== "Läuft") reload(); }), 1000); return () => window.clearInterval(timer); }, [running, load, reload]);
  const ready = info?.config.ready;
  useEffect(() => { if (admin && ready && !running) api<Plan>("ai/plan", "POST", { force }).then(setPlan).catch(() => setPlan(null)); else setPlan(null); }, [admin, ready, running, force, stamp, info?.config]);
  if (!info || !form) return <ErrorLine text={error} />;

  const { config, run, stats } = info, set = (change: Partial<Config>) => setForm({ ...form, ...change });
  const work = async (name: string, task: () => Promise<void>) => { setBusy(name); setError(""); try { await task(); } catch (e) { setError(message(e)); } finally { setBusy(""); } };
  const save = (removeKey = false) => work("save", async () => {
    const saved = await api<Config>("ai/config", "PUT", { ...form, consent, key: key || undefined, removeKey });
    setForm(saved); setKey(""); setConsent(Boolean(saved.consent)); await load(); say("KI-Einstellungen gespeichert");
  });
  const test = () => work("test", async () => { const r = await api<{ model: string; need: string; level: string; tokens: number }>("ai/test", "POST"); say(`Verbindung in Ordnung: ${r.model} schätzt den Testtext als „${r.level}“ ein`); });
  const start = () => work("run", async () => { await api("ai/run", "POST", { force }); await load(); });
  const moved = form.baseUrl !== config.baseUrl;

  return <>
    <Heading over="KI-PRÜFUNG" title="Schutzbedarf einschätzen lassen" text="Eine KI Ihrer Wahl liest die Dateiinhalte und macht einen getrennt gekennzeichneten Vorschlag." />
    <section className="panel form-card ki-section"><h2>Prüfung</h2>
      {run && <><p><strong>{run.status}</strong> · {number(run.done)} von {number(run.total)} Dateien · begonnen {date(run.startedAt)}</p><div className="bar-track ki-bar"><span style={{ width: `${run.total ? (run.done / run.total) * 100 : 0}%` }} /></div>
        <p>{number(run.rated)} bewertet · {number(run.unchanged)} unverändert · {number(run.empty)} ohne Text · {number(run.skipped)} nicht übertragen · {number(run.errors)} Fehler · {number(run.tokensIn)} Token gesendet, {number(run.tokensOut)} erhalten</p>{run.lastError && <ErrorLine text={`Letzter Fehler: ${run.lastError}`} />}</>}
      {!ready && <p>{config.missing}{!admin && " Das erledigt ein Administrator."}</p>}
      {plan && <><p>{plan.open ? <>Offen sind <strong>{number(plan.open)}</strong> Dateien, dieser Lauf umfasst <strong>{number(plan.now)}</strong>. Ziel: <strong>{plan.target}</strong>, Modell <strong>{plan.model}</strong>.</> : "Es sind keine Dateien offen."}</p>
        {Object.entries(plan.reasons).map(([k, n]) => <span className="ki-chip" key={k}>{number(n)} × {k}</span>)}</>}
      {admin && ready && <div className="actions">{running ? <button className="secondary-button" onClick={() => work("stop", async () => { await api("ai/run", "DELETE"); })}><Square size={15} /> Anhalten</button> : <><button className="primary-button" disabled={!plan?.open || Boolean(busy)} onClick={start}><Play size={15} /> Prüfung starten</button><label className="inline-check"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> Bereits bewertete Dateien erneut prüfen</label></>}</div>}
      <p className="note">{number(stats.different)} bewertete Dateien sind anders oder noch gar nicht klassifiziert. <button className="link-button" onClick={() => go("inventory", { ki: "Weicht ab" })}>Anzeigen</button>{stats.stale > 0 && ` ${number(stats.stale)} sind veraltet, weil sich die Datei geändert hat.`}</p>
    </section>
    {admin && <div className="settings-grid ki-settings">
      <div className="panel form-card"><h2>Anbieter</h2>
        <label className="field">Vorlage<select value="" onChange={(e) => { const p = PRESETS[e.target.value]; if (p) { set(p); setConsent(false); } }}><option value="">Vorlage wählen</option>{Object.keys(PRESETS).map((p) => <option key={p}>{p}</option>)}</select></label>
        <label className="field">Schnittstelle<select value={form.provider} onChange={(e) => set({ provider: e.target.value as Config["provider"] })}><option value="anthropic">Anthropic</option><option value="openai">OpenAI-kompatibel</option></select></label>
        <label className="field">Adresse<input value={form.baseUrl} onChange={(e) => { set({ baseUrl: e.target.value }); setConsent(false); }} /></label>
        <label className="field">Modell<small>Bezeichnung laut Anbieter</small><input value={form.model} onChange={(e) => set({ model: e.target.value })} /></label>
        {form.provider === "anthropic" && <label className="field">Denkaufwand<select value={form.effort} onChange={(e) => set({ effort: e.target.value })}><option value="low">niedrig</option><option value="medium">mittel</option><option value="high">hoch</option></select></label>}</div>
      <div className="panel form-card"><h2><KeyRound size={16} /> API-Schlüssel</h2>
        <p>{config.keySource && !moved ? `Hinterlegt (${config.keySource}). Er wird nie angezeigt.` : moved ? "Bei neuer Adresse bitte den Schlüssel neu eingeben." : config.local ? "Für eine KI auf diesem Rechner meist nicht nötig." : "Noch nicht hinterlegt."}</p>
        {config.canStoreKey ? <label className="field">{config.keySource ? "Schlüssel ersetzen" : "Schlüssel"}<small>Wird mit dem Windows-Konto des Dienstes verschlüsselt gespeichert</small><input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} /></label> : <p>Auf diesem System bitte die Umgebungsvariable FILECLASS_AI_KEY verwenden.</p>}
        {config.keySource === "gespeichert" && <div className="actions"><button className="secondary-button" onClick={() => save(true)}>Schlüssel löschen</button></div>}
        <h2 className="spaced">Umfang und Kosten</h2>
        <div className="form-row"><label className="field">Dateien je Lauf<input type="number" value={form.perRun} onChange={(e) => set({ perRun: Number(e.target.value) })} /></label><label className="field">Zeichen je Datei<input type="number" value={form.maxChars} onChange={(e) => set({ maxChars: Number(e.target.value) })} /></label></div>
        <label className="field">Gleichzeitige Anfragen<input type="number" value={form.parallel} onChange={(e) => set({ parallel: Number(e.target.value) })} /></label></div>
      <div className="panel form-card wide"><h2>Datenschutz</h2>
        <label className="inline-check"><input type="checkbox" checked={form.mask} onChange={(e) => set({ mask: e.target.checked })} /><span><strong>IBAN, E-Mail-Adressen, Kartennummern und Zugangsdaten vor der Übertragung ersetzen</strong> Namen, Anschriften und Freitext werden nicht erkannt und bleiben im Text.</span></label>
        <label className="inline-check"><input type="checkbox" checked={form.allowStrict} onChange={(e) => set({ allowStrict: e.target.checked })} /><span><strong>Auch „Streng vertraulich“ eingestufte Dateien an fremde Anbieter übertragen</strong> Ohne Haken gehen sie nur an eine KI auf diesem Rechner.</span></label>
        <label className="inline-check consent"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span><strong>Dateiinhalte dürfen an {form.baseUrl || "diese Adresse"} übertragen werden</strong> Erst mit diesem Haken kann eine Prüfung starten. Bei personenbezogenen Daten sind vorher Rechtsgrundlage und Vertrag zur Auftragsverarbeitung zu klären.{config.consent && !moved && ` Freigegeben von ${config.consent.by} am ${date(config.consent.at)}.`}</span></label>
        <ErrorLine text={error} /><div className="actions"><button className="primary-button" disabled={Boolean(busy) || running} onClick={() => save()}>Speichern</button><button className="secondary-button" disabled={Boolean(busy) || (!config.keySource && !config.local)} onClick={test}>{busy === "test" ? "Wird getestet" : "Gespeicherte Verbindung testen"}</button><span className="muted-text">Der Test sendet nur einen erfundenen Speiseplan.</span></div></div>
    </div>}
  </>;
}
export const pages: Page[] = [{ id: "ai", label: "KI-Prüfung", icon: <Bot size={18} />, Page: AiPage }];
