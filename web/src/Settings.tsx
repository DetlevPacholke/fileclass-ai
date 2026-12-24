import { useEffect, useState, type FormEvent } from "react";
import { type PageProps, type Role, api, date, message } from "./api";
import { ErrorLine, Heading } from "./parts";

const ROLES: Record<Role, string> = { leser: "Leser", pruefer: "Prüfer", admin: "Administrator" };
type User = { id: number; name: string; role: Role; active: number };
type Rules = { terms: Record<string, string[]>; labels: Record<string, string>; changed?: number };
type Audit = { id: number; occurred_at: string; actor: string; action: string; detail: string };

export function Rules({ state, say, reload }: PageProps) {
  const admin = state.user?.role === "admin";
  const [terms, setTerms] = useState<Record<string, string>>({});
  const [labels, setLabels] = useState("");
  const [name, setName] = useState("");
  const [result, setResult] = useState<{ level: string; source: string } | null>(null);
  const [error, setError] = useState("");
  const fill = (r: Rules) => { setTerms(Object.fromEntries(Object.entries(r.terms).map(([k, v]) => [k, v.join("\n")]))); setLabels(Object.entries(r.labels).map(([k, v]) => `${k} = ${v}`).join("\n")); };
  useEffect(() => { api<Rules>("rules").then(fill).catch((e) => setError(message(e))); }, []);

  async function save() {
    setError("");
    try {
      const map: Record<string, string> = {};
      for (const line of labels.split("\n").filter((l) => l.trim())) {
        const at = line.lastIndexOf("=");
        if (at < 1) throw new Error(`Zeile „${line}“: Bitte „Label = Stufe“ schreiben.`);
        map[line.slice(0, at).trim()] = line.slice(at + 1).trim();
      }
      const saved = await api<Rules>("rules", "PUT", { terms: Object.fromEntries(state.levels.map((l) => [l, (terms[l] || "").split("\n").map((t) => t.trim()).filter(Boolean)])), labels: map });
      fill(saved); reload();
      say(`Regeln gespeichert, ${saved.changed} Dateien neu eingestuft`);
    } catch (e) { setError(message(e)); }
  }
  return <>
    <Heading over="REGELN" title="Klassifizierung" text="Begriffe werden als ganze Wörter im Datei- und Ordnernamen gesucht." />
    <div className="settings-grid">
      {[...state.levels].reverse().map((level) => <div className="panel form-card" key={level}><h2>{level}</h2><label className="field">Begriffe, einer je Zeile<textarea rows={6} readOnly={!admin} value={terms[level] || ""} onChange={(e) => setTerms({ ...terms, [level]: e.target.value })} /></label></div>)}
      <div className="panel form-card"><h2>Vertraulichkeitslabel zuordnen</h2><p>Für Label, deren Name die Stufe nicht nennt. Name oder Kennung, zum Beispiel „C3 = Vertraulich“.</p><label className="field">Zuordnungen, eine je Zeile<textarea rows={4} readOnly={!admin} value={labels} onChange={(e) => setLabels(e.target.value)} /></label></div>
      <div className="panel form-card"><h2>Gespeicherte Regeln ausprobieren</h2><p>Reihenfolge: Label, dann Dateiname, dann der nächstliegende Ordner. Manuelle Einstufungen bleiben erhalten.</p>
        <label className="field">Datei mit Ordner<input value={name} placeholder="Personal\Vertrauliche Liste.xlsx" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && test()} /></label>
        <div className="actions"><button className="secondary-button" disabled={!name} onClick={test}>Testen</button>{result && <strong>{result.level}</strong>}{result && <span className="muted-text">{result.source}</span>}</div></div>
      <div className="form-card wide">{admin ? <button className="primary-button" onClick={save}>Regeln speichern und anwenden</button> : <p>Ändern können nur Administratoren.</p>}<ErrorLine text={error} /></div>
    </div>
  </>;
  function test() { api<{ level: string; source: string }>("rules/test", "POST", { name }).then(setResult).catch((e) => setError(message(e))); }
}

export function Settings({ state, say }: PageProps) {
  const admin = state.user?.role === "admin";
  const [users, setUsers] = useState<User[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [errors, setErrors] = useState({ own: "", users: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (admin) { api<User[]>("users").then(setUsers).catch(() => undefined); api<Audit[]>("audit").then(setAudit).catch(() => undefined); } }, [admin]);

  const submit = (key: "own" | "users", work: (data: Record<string, string>) => Promise<void>) => async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    try { await work(Object.fromEntries(new FormData(form)) as Record<string, string>); form.reset(); setErrors({ ...errors, [key]: "" }); } catch (e) { setErrors({ ...errors, [key]: message(e) }); }
  };
  const update = (user: User, change: object) => api<User[]>(`users/${user.id}`, "PATCH", change).then((list) => { setUsers(list); setErrors({ ...errors, users: "" }); }).catch((e) => setErrors({ ...errors, users: message(e) }));
  async function sync() {
    setBusy(true);
    try { say(`${(await api<{ synced: number }>("cloud-search/sync", "POST")).synced} Datensätze abgeglichen`); } catch (e) { say(message(e), true); } finally { setBusy(false); }
  }

  return <>
    <Heading over="VERWALTUNG" title="Einstellungen" text="Konto, Benutzer und Protokoll." />
    <div className="settings-grid">
      <form className="panel form-card" onSubmit={submit("own", async (d) => { await api("password", "POST", d); say("Passwort geändert"); })}><h2>Eigenes Passwort</h2>
        <label className="field">Bisheriges Passwort<input type="password" name="alt" autoComplete="current-password" required /></label>
        <label className="field">Neues Passwort<small>Mindestens 12 Zeichen</small><input type="password" name="neu" autoComplete="new-password" minLength={12} required /></label>
        <ErrorLine text={errors.own} /><div className="actions"><button className="primary-button">Ändern</button></div></form>
      {admin && <form className="panel form-card" onSubmit={submit("users", async (d) => { setUsers(await api<User[]>("users", "POST", d)); say("Benutzer angelegt"); })}><h2>Benutzer anlegen</h2>
        <label className="field">Name<input name="name" autoComplete="off" required /></label>
        <label className="field">Startpasswort<small>Mindestens 12 Zeichen</small><input type="password" name="passwort" autoComplete="new-password" minLength={12} required /></label>
        <label className="field">Rolle<select name="rolle">{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <ErrorLine text={errors.users} /><div className="actions"><button className="primary-button">Anlegen</button></div></form>}
      {admin && <div className="panel form-card wide"><h2>Benutzer</h2><p>Leser sehen Bestand und Berichte. Prüfer dürfen zusätzlich einstufen. Administratoren scannen und verwalten.</p><table className="list-table"><thead><tr><th>Name</th><th>Rolle</th><th>Zustand</th></tr></thead><tbody>
        {users.map((u) => <tr key={u.id}><td>{u.name}</td><td><select aria-label={`Rolle von ${u.name}`} value={u.role} onChange={(e) => update(u, { rolle: e.target.value })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td><td>{u.active ? "aktiv" : "gesperrt"} · <button className="link-button" onClick={() => update(u, { aktiv: !u.active })}>{u.active ? "sperren" : "entsperren"}</button></td></tr>)}</tbody></table></div>}
      {admin && <div className="panel form-card wide"><h2>Azure AI Search</h2><p>Optional: überträgt Namen, Pfade, Autoren und Einstufungen an den eingerichteten Suchdienst, keine Inhalte. Einrichtung über die Umgebungsvariablen AZURE_SEARCH_ENDPOINT, AZURE_SEARCH_KEY und AZURE_SEARCH_INDEX.</p><div className="actions"><button className="secondary-button" disabled={!state.azure || busy} onClick={sync}>{state.azure ? "Metadaten jetzt übertragen" : "Nicht eingerichtet"}</button></div></div>}
      {admin && <div className="panel form-card wide"><h2>Protokoll</h2><div className="table-wrap"><table className="list-table"><thead><tr><th>Zeit</th><th>Wer</th><th>Aktion</th><th>Einzelheiten</th></tr></thead><tbody>{audit.slice(0, 60).map((a) => <tr key={a.id}><td>{date(a.occurred_at)}</td><td>{a.actor}</td><td>{a.action}</td><td>{a.detail}</td></tr>)}</tbody></table></div></div>}
    </div>
  </>;
}
