import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { app as api } from "./app.ts";
import { runMigrations } from "./db/migrate.ts";
import { env } from "./env.ts";
import { checkMailSetup } from "./mail.ts";
import { startReminderScheduler } from "./services/reminders.ts";
import { APP_NAME } from "@wunschliste/shared";

try {
  await runMigrations();
} catch (err) {
  const code = (err as { code?: string; cause?: { code?: string } }).code ?? (err as { cause?: { code?: string } }).cause?.code;
  const shownUrl = env.databaseUrl.replace(/:[^:@/]+@/, ":***@");
  if (code === "28P01") {
    console.error(
      `\n❌ Datenbank-Passwort falsch (28P01): ${shownUrl}\n` +
        "   POSTGRES_PASSWORD passt nicht zu dem Passwort, mit dem die Datenbank beim ALLERERSTEN Start angelegt wurde.\n" +
        "   PostgreSQL übernimmt POSTGRES_PASSWORD nur, solange das Datenbank-Volume noch leer ist – spätere Änderungen\n" +
        "   wirken nicht. Entweder das alte Passwort wieder eintragen oder in der Datenbank ändern:\n" +
        "     docker compose exec db psql -U wunschliste -c \"ALTER USER wunschliste PASSWORD '<neues Passwort>'\"\n",
    );
  } else if (code === "ECONNREFUSED" || code === "ENOTFOUND" || code === "3D000") {
    console.error(
      `\n❌ Datenbank nicht erreichbar (${code}): ${shownUrl}\n` +
        (env.isProduction
          ? "   Läuft der db-Container? `docker compose ps` und `docker compose logs db` prüfen.\n"
          : "   Läuft PostgreSQL? Lokal: `docker compose -f docker-compose.dev.yml up -d` (Docker Desktop muss gestartet sein)\n" +
            "   und prüfen, ob DATABASE_URL in der .env stimmt.\n"),
    );
  } else {
    console.error("\n❌ Datenbank-Migration fehlgeschlagen:", err);
  }
  process.exit(1);
}

const server = new Hono();
// Logo und App-Icons dürfen auch von fremden Seiten geladen werden (z. B. als Icon in einem Dashboard wie Glance).
// Muss vor secureHeaders stehen, damit es dessen Standard „Cross-Origin-Resource-Policy: same-origin“ überschreibt.
const PUBLIC_ICONS = new Set(["/favicon.svg", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-touch-icon.png"]);
server.use("*", async (c, next) => {
  await next();
  if (PUBLIC_ICONS.has(c.req.path)) c.res.headers.set("Cross-Origin-Resource-Policy", "cross-origin");
});
// Sicherheits-Header für App und API: kein Einbetten in fremde Seiten (Clickjacking), keine fremden Skripte,
// keine Adressen mit Tokens im Referer an verlinkte Shops.
server.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
    referrerPolicy: "strict-origin-when-cross-origin",
    // HSTS nur bei https (lokal läuft die App über http)
    strictTransportSecurity: env.appUrl.startsWith("https://") ? "max-age=31536000" : false,
  }),
);
server.route("/", api);

// In Produktion liefert die API auch die gebaute Web-App aus (ein Container).
const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
if (existsSync(webDist)) {
  const indexHtml = await readFile(`${webDist}/index.html`, "utf8");
  // Gehashte Dateien unter /assets ändern sich nie; alles andere (v. a. index.html) immer neu prüfen,
  // damit Safari bzw. die Homescreen-App nach einem Deploy nicht mit einer alten Version weiterläuft.
  server.use("/*", async (c, next) => {
    await next();
    if (c.req.path.startsWith("/api/") || c.res.headers.has("Cache-Control")) return;
    c.res.headers.set("Cache-Control", c.req.path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
  });
  server.use("/*", serveStatic({ root: webDist }));
  // SPA-Fallback: alle unbekannten Pfade (außer /api) bekommen die index.html
  server.get("*", (c) => (c.req.path.startsWith("/api/") ? c.notFound() : c.html(indexHtml)));
}

void checkMailSetup();
startReminderScheduler();

serve({ fetch: server.fetch, port: env.port }, (info) => {
  console.log(`${APP_NAME}-API läuft auf http://localhost:${info.port}`);
});
