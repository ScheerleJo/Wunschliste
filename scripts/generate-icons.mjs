// Erzeugt die PNG-Icons für Homescreen (iPhone/Android) aus apps/web/public/favicon.svg.
// Aufruf im Projektordner:  node scripts/generate-icons.mjs
// (nutzt die Bildbibliothek sharp aus apps/api)
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const sharp = createRequire(`${root}apps/api/package.json`)("sharp");
const svg = readFileSync(`${root}apps/web/public/favicon.svg`);
const out = `${root}apps/web/public`;

/** Logo mittig auf weißem Quadrat; padding = Anteil Rand je Seite */
async function icon(file, size, padding) {
  const inner = Math.round(size * (1 - 2 * padding));
  const logo = await sharp(svg, { density: 1200 }).resize(inner, inner, { fit: "contain", background: "#ffffff00" }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: "#ffffff" } })
    .composite([{ input: logo, gravity: "center" }])
    .png({ compressionLevel: 9 })
    .toFile(`${out}/${file}`);
  console.log(`✓ ${file} (${size}×${size})`);
}

// iPhone: rundet die Ecken selbst ab, transparente Flächen würden schwarz → weißer Hintergrund
await icon("apple-touch-icon.png", 180, 0.12);
// Android / Manifest
await icon("icon-192.png", 192, 0.1);
await icon("icon-512.png", 512, 0.1);
// "maskable": Android schneidet ggf. einen Kreis aus → mehr Rand (sichere Zone 80 %)
await icon("icon-maskable-512.png", 512, 0.2);
