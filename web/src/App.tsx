import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Database, FileText, Gauge, History, LockKeyhole, LogOut, Plus, RefreshCw, Search, Settings as Gear, ShieldCheck, SlidersHorizontal, Table2, Users, X } from "lucide-react";
import { type EventRow, type FileRow, type Filters, NONE, type PageProps, type Scan, type State, api, bytes, date, message, number, query, setCsrf, tone } from "./api";
import { Broad, Empty, ErrorLine, EventList, FileIcon, Heading, Metric, ReportLinks, Risk, Select, change } from "./parts";
import { Rules, Settings } from "./Settings";
import { ScanDialog } from "./ScanDialog";
import * as extension from "./extension";

const PAGES: extension.Page[] = [
  { id: "dashboard", label: "Übersicht", icon: <Gauge size={18} />, Page: Dashboard },
  { id: "inventory", label: "Bestand", icon: <Table2 size={18} />, Page: () => null },
  ...extension.pages,
  { id: "history", label: "Verlauf", icon: <History size={18} />, Page: Events },
  { id: "rules", label: "Regeln", icon: <SlidersHorizontal size={18} />, Page: Rules },
  { id: "settings", label: "Einstellungen", icon: <Gear size={18} />, Page: Settings },
];

export function App() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api<State>("state").then((next) => { setCsrf(next.csrf); document.title = next.product.name; setState(next); setError(""); }).catch((e) => setError(message(e))), []);
  useEffect(() => { load(); window.addEventListener("abgemeldet", load); return () => window.removeEventListener("abgemeldet", load); }, [load]);
  if (error && !state) return <main className="login"><form><h1>Keine Verbindung</h1><p>{error}</p><button type="button" className="primary-button" onClick={load}>Erneut versuchen</button></form></main>;
  if (!state) return null;
  return state.user ? <Workspace state={state} onLogout={load} /> : <Login state={state} onDone={load} />;
}

function Login({ state, onDone }: { state: State; onDone: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (state.setupNeeded && data.passwort !== data.nochmal) throw new Error("Die beiden Passwörter sind verschieden.");
      await api(state.setupNeeded ? "setup" : "login", "POST", data);
      onDone();
    } catch (e) { setError(message(e)); } finally { setBusy(false); }
  }
  return <main className="login"><form onSubmit={submit}>
    <div className="brand"><div className="brand-mark"><ShieldCheck size={22} /></div><div><strong>{state.product.name}</strong><span>Dateibestand klassifizieren</span></div></div>
    <h1>{state.setupNeeded ? "Ersteinrichtung" : "Anmelden"}</h1>
    {state.setupNeeded && <><p>Der Einrichtungscode steht im Startfenster des Dienstes und in der Datei „einrichtungscode.txt“ im Datenordner.</p><label className="field">Einrichtungscode<input name="code" autoComplete="off" required autoFocus /></label></>}
    <label className="field">Name<input name="name" autoComplete="username" required autoFocus={!state.setupNeeded} /></label>
    <label className="field">Passwort{state.setupNeeded && <small>Mindestens 12 Zeichen</small>}<input type="password" name="passwort" autoComplete={state.setupNeeded ? "new-password" : "current-password"} minLength={state.setupNeeded ? 12 : undefined} required /></label>
    {state.setupNeeded && <label className="field">Passwort wiederholen<input type="password" name="nochmal" autoComplete="new-password" required /></label>}
    <ErrorLine text={error} />
    <button className="primary-button" disabled={busy}>{state.setupNeeded ? "Administrator anlegen" : "Anmelden"}</button>
  </form></main>;
}

function Workspace({ state, onLogout }: { state: State; onLogout: () => void }) {
  const [active, setActive] = useState("dashboard");
  const [filters, setFilters] = useState<Filters>({});
  const [selected, setSelected] = useState<FileRow | null>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [stamp, setStamp] = useState(0);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  const reload = useCallback(() => setStamp((n) => n + 1), []);
  const say = useCallback((text: string, bad = false) => setToast({ text, bad }), []);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 5000); return () => window.clearTimeout(timer); }, [toast]);
  const user = state.user!, admin = user.role === "admin";
  const page = PAGES.find((p) => p.id === active)!;
  const props: PageProps = { state, say, open: setSelected, stamp, reload, go: (id, next) => { if (next) setFilters(next); setActive(id); } };
  const scanButton = admin && <button className="primary-button" onClick={() => setScanOpen(true)}><Plus size={17} /> Quelle scannen</button>;

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><ShieldCheck size={22} /></div><div><strong>{state.product.name}</strong><span>Dateibestand</span></div></div>
      <nav aria-label="Bereiche">{PAGES.map((p) => <button key={p.id} className={active === p.id ? "active" : ""} aria-current={active === p.id ? "page" : undefined} title={p.label} onClick={() => setActive(p.id)}>{p.icon}<span>{p.label}</span></button>)}</nav>
      <div className="sidebar-bottom"><div className="user-card"><div className="avatar">{user.name.slice(0, 2).toUpperCase()}</div><div><strong>{user.name}</strong><small>{{ leser: "Leser", pruefer: "Prüfer", admin: "Administrator" }[user.role]}</small></div></div></div>
    </aside>
    <main className="main-area">
      <header className="topbar"><div className="breadcrumb">{state.product.name} <span>/</span> {page.label}</div><div className="top-actions">
        <button className="icon-button" aria-label="Aktualisieren" title="Aktualisieren" onClick={reload}><RefreshCw size={17} /></button>
        <button className="icon-button" aria-label="Abmelden" title="Abmelden" onClick={() => api("logout", "POST").then(onLogout).catch((e) => say(message(e), true))}><LogOut size={17} /></button>{scanButton}</div></header>
      <div className="content">{active === "inventory" ? <Inventory {...props} filters={filters} setFilters={setFilters} scanButton={scanButton} /> : <page.Page {...props} />}</div>
    </main>
    {scanOpen && <ScanDialog state={state} onClose={() => { setScanOpen(false); reload(); }} onDone={reload} />}
    {selected && <Drawer {...props} key={selected.id} id={selected.id} onClose={() => setSelected(null)} />}
    {toast && <div className={`toast ${toast.bad ? "bad" : ""}`} role="status">{toast.bad ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />} {toast.text}</div>}
  </div>;
}

type Board = { stats: Record<"total" | "bytes" | "unclassified" | "high" | "broad" | "unreadable" | "labeled", number>; categories: { label: string; value: number }[]; classifications: { label: string; value: number }[]; events: EventRow[]; scans: Scan[] };

function Dashboard(props: PageProps) {
  const { state, say, go, stamp } = props;
  const [data, setData] = useState<Board | null>(null);
  useEffect(() => { api<Board>("dashboard").then(setData).catch((e) => say(message(e), true)); }, [stamp, say]);
  if (!data) return null;
  const { stats } = data, share = stats.total ? Math.round(((stats.total - stats.unclassified) / stats.total) * 100) : 0;
  const top = Math.max(1, ...data.categories.map((c) => c.value));
  return <>
    <Heading over="ÜBERSICHT" title="Dateibestand" text={data.scans[0] ? `Letzter Scan: ${date(data.scans[0].started_at)} · ${data.scans[0].source}` : "Noch kein Scan. Mit „Quelle scannen“ geht es los."} />
    <section className="metric-grid five">
      <Metric label="Dateien" value={number(stats.total)} detail={bytes(stats.bytes)} icon={<Database />} tone="green" />
      <Metric label="Nicht klassifiziert" value={number(stats.unclassified)} detail="Anzeigen" onClick={() => go("inventory", { classification: NONE })} icon={<FileText />} tone="amber" />
      <Metric label="Hohes Risiko" value={number(stats.high)} detail="Anzeigen" onClick={() => go("inventory", { risk: "Hoch" })} icon={<AlertTriangle />} tone="red" />
      <Metric label="Breite Rechte" value={number(stats.broad)} detail="Anzeigen" onClick={() => go("inventory", { broad: "1" })} icon={<Users />} tone="amber" />
      <Metric label="Mit Label" value={number(stats.labeled)} detail="aus Office-Dateien" icon={<ShieldCheck />} tone="blue" />
    </section>
    {extension.Overview && <extension.Overview {...props} />}
    <section className="dashboard-grid">
      <div className="panel"><div className="panel-head"><div><h2>Klassifizierung</h2><p>Verteilung nach Schutzstufe</p></div></div><div className="posture-layout">
        <div className="donut" style={{ "--pct": `${share}%` } as React.CSSProperties}><div><strong>{share}%</strong><span>klassifiziert</span></div></div>
        <div className="legend-list">{[...state.levels].reverse().concat(NONE).map((level) => <div key={level}><span className={`legend-dot ${tone(level)}`} /><button className="link-button" onClick={() => go("inventory", { classification: level })}>{level}</button><strong>{number(data.classifications.find((c) => c.label === level)?.value)}</strong></div>)}</div></div></div>
      <div className="panel"><div className="panel-head"><div><h2>Dateitypen</h2><p>Anzahl je Gruppe</p></div></div><div className="bar-list">{data.categories.slice(0, 7).map((c) => <div key={c.label}><div><span>{c.label}</span><strong>{number(c.value)}</strong></div><div className="bar-track"><span style={{ width: `${(c.value / top) * 100}%` }} /></div></div>)}{!data.categories.length && <div className="empty-compact">Noch keine Daten.</div>}</div></div>
    </section>
    <section className="dashboard-grid">
      <div className="panel"><div className="panel-head"><div><h2>Letzte Veränderungen</h2><p>Seit dem ersten Scan, höchstens 90 Tage</p></div><button className="text-button" onClick={() => go("history")}>Alle anzeigen</button></div><EventList events={data.events} /></div>
      <div className="panel"><div className="panel-head"><div><h2>Letzte Scans</h2><p>{stats.unreadable ? `Bei ${number(stats.unreadable)} Dateien waren die Rechte nicht lesbar` : stats.total ? "Rechte aller Dateien gelesen" : "Die fünf neuesten"}</p></div></div><div className="event-list">{data.scans.map((s) => <div key={s.id}><span className="event-icon"><Database size={15} /></span><div><strong title={s.source}>{s.source}</strong><small>{s.status} · {number(s.files_found)} Dateien{s.errors ? ` · ${s.errors} nicht lesbar` : ""}</small></div><time>{date(s.started_at)}</time></div>)}</div>{!data.scans.length && <div className="empty-compact">Noch kein Scan.</div>}</div>
    </section>
  </>;
}

function Inventory({ state, say, open, stamp, filters, setFilters, scanButton }: PageProps & { filters: Filters; setFilters: (f: Filters) => void; scanButton: React.ReactNode }) {
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; size: number; files: FileRow[] } | null>(null);
  const search = query(filters);
  useEffect(() => { setPage(0); }, [search]);
  useEffect(() => {
    let stale = false;
    const timer = window.setTimeout(() => api<{ total: number; size: number; files: FileRow[] }>(`files?${search}&page=${page}`).then((next) => { if (!stale) setData(next); }).catch((e) => say(message(e), true)), 200);
    return () => { stale = true; window.clearTimeout(timer); };
  }, [search, page, stamp, say]);
  const set = (key: string) => (value: string) => setFilters({ ...filters, [key]: value });
  const pages = data ? Math.ceil(data.total / data.size) : 0;
  return <>
    <Heading over="BESTAND" title="Dateien" text={data ? `${number(data.total)} Treffer. Berichte übernehmen die gesetzten Filter.` : "Wird geladen"}><ReportLinks filters={filters} /></Heading>
    <div className="filter-bar">
      <label className="search-box"><Search size={17} /><input aria-label="Suche" value={filters.q || ""} onChange={(e) => set("q")(e.target.value)} placeholder="Pfad, Autor, Eigentümer oder Label" /></label>
      <Select label="Typ" value={filters.category || "Alle"} onChange={set("category")} options={state.categories} />
      <Select label="Stufe" value={filters.classification || "Alle"} onChange={set("classification")} options={[...state.levels, NONE]} />
      <Select label="Risiko" value={filters.risk || "Alle"} onChange={set("risk")} options={["Hoch", "Mittel", "Niedrig"]} />
      <Select label="Rechte" value={filters.broad ? "Breite Rechte" : "Alle"} onChange={(v) => set("broad")(v === "Alle" ? "" : "1")} options={["Breite Rechte"]} />
      {extension.filters.map((f) => <Select key={f.key} label={f.label} value={filters[f.key] || "Alle"} onChange={set(f.key)} options={f.options} />)}
      <button className="icon-button filter-reset" aria-label="Filter zurücksetzen" title="Filter zurücksetzen" onClick={() => setFilters({})}><X size={16} /></button>
    </div>
    <div className="panel table-panel"><div className="table-wrap"><table><thead><tr><th>Datei</th><th>Klassifizierung</th>{extension.columns.map((c) => <th key={c.title}>{c.title}</th>)}<th>Breite Rechte</th><th>Eigentümer</th><th>Label</th><th>Risiko</th><th>Geändert</th></tr></thead><tbody>
      {data?.files.map((file) => <tr key={file.id}>
        <td><button className="file-cell" onClick={() => open(file)}><FileIcon category={file.category} /><span><strong>{file.name}</strong><small title={file.path}>{file.path} · {bytes(file.size)}</small></span></button></td>
        <td><span className={tone(file.classification)}><span className="class-dot" /></span> {file.classification}<div className="owner-cell"><small>{file.classification_source}</small></div></td>
        {extension.columns.map((c) => <td key={c.title}><c.Cell file={file} /></td>)}
        <td><Broad file={file} /></td><td><div className="owner-cell"><strong title={file.owner}>{file.owner || "—"}</strong></div></td>
        <td>{file.label || file.label_id ? <span className="aip-badge" title={file.label_id}>{file.label || "Label ohne Namen"}</span> : <span className="muted-text">—</span>}</td>
        <td><Risk value={file.risk_score} /></td><td>{date(file.modified_at)}</td></tr>)}</tbody></table>
      {data && !data.files.length && <Empty title="Keine Dateien gefunden" text="Filter ändern oder eine Quelle scannen." action={scanButton} />}</div>
      {pages > 1 && <div className="pager">Seite {page + 1} von {number(pages)}<button className="secondary-button" disabled={!page} onClick={() => setPage(page - 1)}>Zurück</button><button className="secondary-button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Weiter</button></div>}
    </div>
  </>;
}

function Events({ say, stamp }: PageProps) {
  const [data, setData] = useState<{ total: number; events: EventRow[] } | null>(null);
  useEffect(() => { api<{ total: number; events: EventRow[] }>("events").then(setData).catch((e) => say(message(e), true)); }, [stamp, say]);
  if (!data) return null;
  return <>
    <Heading over="VERLAUF" title="Veränderungen der letzten 90 Tage" text={data.total > data.events.length ? `Die neuesten ${data.events.length} von ${number(data.total)} Ereignissen.` : `${number(data.total)} Ereignisse.`} />
    <div className="panel timeline-panel">{data.events.map((e) => <div className="timeline-event" key={e.id}><span className="timeline-dot" /><div className="timeline-time">{date(e.occurred_at)}<small>{e.actor}</small></div><div className="timeline-content"><strong>{e.event_type}</strong><p>{e.path}</p>{change(e) && <span>{change(e)}</span>}</div></div>)}
      {!data.events.length && <Empty title="Noch kein Verlauf" text="Änderungen werden ab dem ersten Scan festgehalten." />}</div>
  </>;
}

type Acl = { ok: boolean; owner?: string; entries?: { sid: string; name: string; rights: string; allow: boolean; inherited: boolean }[] };

function Drawer(props: PageProps & { id: string; onClose: () => void }) {
  const { state, say, id, onClose, reload } = props;
  const [file, setFile] = useState<FileRow | null>(null);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [acl, setAcl] = useState<Acl | null>(null);
  const load = useCallback(() => api<{ file: FileRow; events: EventRow[] }>(`files/${id}`).then((d) => { setFile(d.file); setEvents(d.events); }).catch((e) => { say(message(e), true); onClose(); }), [id, say]); // eslint-disable-line
  useEffect(() => { load(); api<Acl>(`files/${id}/acl`).then(setAcl).catch(() => setAcl({ ok: false })); }, [id, load]);
  useEffect(() => { const key = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key); }, [onClose]);
  if (!file) return null;
  const mayRate = state.user!.role !== "leser";
  const changed = () => { load(); reload(); };
  const rate = (classification?: string) => api(`files/${id}/classification`, "POST", { classification }).then(changed).catch((e) => say(message(e), true));
  const rows: [string, string][] = [["Typ", `${file.category} · .${file.extension}`], ["Größe", bytes(file.size)], ["Autor", file.author || "—"], ["Erstellt", date(file.created_at)], ["Geändert", date(file.modified_at)], ["Label", file.label || file.label_id || "—"], ["SHA-256", file.hash || "nicht berechnet"]];
  return <div className="drawer-backdrop" onMouseDown={onClose}><aside className="drawer" role="dialog" aria-modal="true" aria-label={file.name} onMouseDown={(e) => e.stopPropagation()}>
    <div className="drawer-head"><FileIcon category={file.category} /><div><h2 title={file.name}>{file.name}</h2><p title={file.path}>{file.path}</p></div><button className="icon-button" autoFocus onClick={onClose} aria-label="Schließen"><X size={18} /></button></div>
    <div className="risk-banner"><div><span>Risikowert aus Schutzstufe und breiten Rechten</span><strong>{file.risk_score}/100</strong></div><div className="risk-track"><span style={{ width: `${file.risk_score}%` }} /></div></div>
    <section><p className="section-label">KLASSIFIZIERUNG</p><div className="four-levels">{state.levels.map((level) => <button key={level} disabled={!mayRate} aria-pressed={file.classification === level} className={`${tone(level)} ${file.classification === level ? "selected" : ""}`} onClick={() => rate(level)}><span className="class-dot" />{level}</button>)}</div>
      <small className="source-hint">Quelle: {file.classification_source}{mayRate && file.classification_source.startsWith("Manuell") && <> · <button className="link-button" onClick={() => rate()}>automatisch einstufen</button></>}</small></section>
    {extension.Details && <extension.Details {...props} file={file} changed={changed} />}
    <section><p className="section-label">DATEI</p><dl className="detail-list">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
    <section><p className="section-label">WINDOWS-RECHTE</p>{!acl ? <div className="acl-loading"><RefreshCw className="spin" size={17} /> Wird gelesen</div> : !acl.ok ? <p className="note">Die Rechte sind nicht lesbar.</p> : <><div className="acl-owner"><LockKeyhole size={16} /><span>Eigentümer</span><strong>{acl.owner}</strong></div><div className="acl-list">{acl.entries!.map((e, i) => <div key={i}><span className={`access-type ${e.allow ? "" : "deny"}`}>{e.allow ? "Ja" : "Nein"}</span><div><strong>{e.name}</strong><small>{e.rights} · {e.inherited ? "geerbt" : "direkt"}</small></div></div>)}</div></>}</section>
    <section><p className="section-label">VERLAUF</p><EventList events={events} /></section>
  </aside></div>;
}
