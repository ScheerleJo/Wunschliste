/**
 * Startet die App im Container als Benutzer "node" statt als root.
 *
 * Der Container startet als root, damit Uploads aus älteren Versionen (damals als root gespeichert) einmalig an
 * "node" übergeben werden können. Danach gibt der Prozess die root-Rechte endgültig ab und lädt die App.
 */
import { chown, readdir, stat } from "node:fs/promises";
import path from "node:path";

const UID = 1000; // Benutzer "node" im offiziellen Node-Image
const GID = 1000;

async function handOver(dir) {
  const info = await stat(dir).catch(() => null);
  if (!info) return;
  if (info.uid !== UID) await chown(dir, UID, GID);
  if (!info.isDirectory()) return;
  for (const entry of await readdir(dir)) await handOver(path.join(dir, entry));
}

if (process.getuid?.() === 0) {
  await handOver(process.env.UPLOAD_DIR || "/data/uploads");
  process.setgroups([GID]);
  process.setgid(GID);
  process.setuid(UID);
}

const entry = process.argv[2];
if (!entry) throw new Error("Aufruf: node docker/start.mjs <Datei>");
await import(path.resolve(entry));
