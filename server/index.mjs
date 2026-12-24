import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.mjs";
import { product } from "./extension.mjs";

const project = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
if (existsSync(path.join(project, ".env"))) process.loadEnvFile(path.join(project, ".env"));
if (!existsSync(path.join(project, "dist", "index.html"))) {
  console.error("Die Oberfläche fehlt. Bitte zuerst ausführen: npm ci und npm run build");
  process.exit(1);
}
const port = Number(process.env.FILECLASS_PORT || product.port);
const base = process.platform === "win32" ? process.env.LOCALAPPDATA || os.homedir() : process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");
const dataDir = path.resolve(process.env.FILECLASS_DATA || path.join(base, product.name));

const service = await createApp({ dataDir, port });
const server = service.app.listen(port, "127.0.0.1", (error) => {
  if (error) { console.error(`Port ${port} ist nicht verfügbar. Anderen Port mit FILECLASS_PORT wählen.`); process.exit(1); }
  console.log(`${product.name} läuft auf http://127.0.0.1:${port}`);
  if (service.auth.setupCode) console.log(`Ersteinrichtung im Browser mit diesem Code: ${service.auth.setupCode}`);
});
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => {
  if (stopping) return;
  stopping = true;
  server.close();
  server.closeAllConnections();
  await service.close();
  process.exit(0);
});
