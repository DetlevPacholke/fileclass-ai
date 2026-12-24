import { useEffect, useState } from "react";
import { CheckCircle2, CornerLeftUp, Folder, FolderSearch, Network, RefreshCw, Server, ShieldCheck, X } from "lucide-react";
import { type Scan, type State, api, message, number } from "./api";
import { ErrorLine } from "./parts";

type Listing = { path: string; parent: string | null; folders: { name: string; path: string }[] };

export function ScanDialog({ state, onClose, onDone }: { state: State; onClose: () => void; onDone: () => void }) {
  const [smb, setSmb] = useState(false);
  const [source, setSource] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [maxFiles, setMaxFiles] = useState("10000");
  const [hashFiles, setHashFiles] = useState(false);
  const [listing, setListing] = useState<Listing | null>(null);
  const [scan, setScan] = useState<Scan | null>(null);
  const [error, setError] = useState("");

  const browse = (path: string) => api<Listing>(`browse?path=${encodeURIComponent(path)}`).then((data) => { setListing(data); setError(""); if (data.path) setSource(data.path); }).catch((e) => setError(message(e)));
  useEffect(() => {
    browse("");
    api<Scan[]>("scans").then((list) => { if (list[0]?.status === "Läuft") setScan(list[0]); }).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (scan?.status !== "Läuft") return;
    const timer = window.setTimeout(() => api<Scan>(`scans/${scan.id}`).then((next) => { setScan({ ...next }); if (next.status !== "Läuft") onDone(); }).catch((e) => { setError(message(e)); setScan({ ...scan }); }), 800);
    return () => window.clearTimeout(timer);
  }, [scan, onDone]);

  async function start() {
    setError("");
    try {
      setScan(await api<Scan>("scans", "POST", { source, username: smb ? username : "", password: smb ? password : "", maxFiles, hashFiles }));
      setPassword("");
    } catch (e) { setError(message(e)); }
  }
  const running = scan?.status === "Läuft";

  return <div className="modal-backdrop"><div className="modal" role="dialog" aria-modal="true" aria-labelledby="scan-title" onKeyDown={(e) => e.key === "Escape" && onClose()}>
    <div className="modal-head"><div><p className="eyebrow">QUELLE</p><h2 id="scan-title">Dateibestand scannen</h2></div><button className="icon-button" onClick={onClose} aria-label="Schließen"><X size={18} /></button></div>
    {scan ? <>
      <div className="scan-progress" aria-live="polite"><span className={`scan-spinner ${running ? "" : "done"}`}>{scan.status === "Abgeschlossen" ? <CheckCircle2 /> : <RefreshCw />}</span><h3>{scan.status}</h3><strong>{number(scan.files_found)} Dateien</strong><p>{scan.message}{scan.errors ? ` · ${scan.errors} nicht lesbar` : ""}</p></div>
      <div className="modal-actions">{running ? <><button className="secondary-button" onClick={() => api(`scans/${scan.id}`, "DELETE").catch((e) => setError(message(e)))}>Scan abbrechen</button><button className="primary-button" onClick={onClose}>Im Hintergrund weiter</button></> : <><button className="secondary-button" onClick={() => setScan(null)}>Weitere Quelle</button><button className="primary-button" onClick={onClose}>Fertig</button></>}</div>
    </> : <>
      <div className="source-tabs">
        <button className={smb ? "" : "active"} onClick={() => setSmb(false)}><Server size={17} /> Lokal oder Cloud-Ordner</button>
        {state.windows && <button className={smb ? "active" : ""} onClick={() => { setSmb(true); setSource("\\\\"); }}><Network size={17} /> Netzwerkfreigabe</button>}
      </div>
      <label>Pfad<span>{smb ? "zum Beispiel \\\\server\\freigabe\\ordner" : "Ordner oder einzelne Datei auf dem Rechner, auf dem der Dienst läuft"}</span><input autoFocus value={source} onChange={(e) => setSource(e.target.value)} /></label>
      {!smb && listing && <div className="folder-list" aria-label="Ordner auswählen">
        {listing.parent !== null && <button onClick={() => browse(listing.parent || "")}><CornerLeftUp size={15} /> Eine Ebene höher</button>}
        {listing.folders.map((f) => <button key={f.path + f.name} onClick={() => browse(f.path)}><Folder size={15} /> {f.name}</button>)}
      </div>}
      {smb && <div className="form-row"><label>Benutzername<span>Leer lassen für das angemeldete Konto</span><input value={username} autoComplete="off" onChange={(e) => setUsername(e.target.value)} placeholder="DOMÄNE\benutzer" /></label><label>Kennwort<span>Wird nicht gespeichert</span><input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label></div>}
      <div className="form-row"><label>Höchstzahl Dateien<span>1 bis 500.000</span><input type="number" min="1" max="500000" value={maxFiles} onChange={(e) => setMaxFiles(e.target.value)} /></label><label className="check-label"><input type="checkbox" checked={hashFiles} onChange={(e) => setHashFiles(e.target.checked)} /><span><strong>Prüfsumme SHA-256</strong><small>Bis 50 MB je Datei, dauert länger</small></span></label></div>
      <div className="scan-note"><ShieldCheck size={17} /><p>Erfasst werden Dateidaten, Windows-Rechte, Autor und Vertraulichkeitslabel. Dateiinhalte werden beim Scan nicht gespeichert.</p></div>
      <ErrorLine text={error} />
      <div className="modal-actions"><button className="secondary-button" onClick={onClose}>Abbrechen</button><button className="primary-button" disabled={!source.trim()} onClick={start}><FolderSearch size={16} /> Scan starten</button></div>
    </>}
  </div></div>;
}
