function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) throw new Error(`Umgebungsvariable ${name} fehlt (siehe .env.example)`);
  return value;
}

const isProduction = process.env.NODE_ENV === "production";

/**
 * Datenbank-Adresse: entweder fertig als DATABASE_URL (lokale Entwicklung) oder – wie in der
 * docker-compose.yml – aus DATABASE_HOST und POSTGRES_PASSWORD zusammengesetzt. Das Passwort wird dabei
 * URL-kodiert, damit Sonderzeichen wie / + = @ die Adresse nicht zerstören.
 */
function databaseUrl(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (url) return url;
  const host = process.env.DATABASE_HOST?.trim();
  const password = process.env.POSTGRES_PASSWORD;
  if (host && password) {
    return `postgres://wunschliste:${encodeURIComponent(password)}@${host}:5432/wunschliste`;
  }
  return required(
    "DATABASE_URL",
    isProduction ? undefined : "postgres://wunschliste:wunschliste@localhost:5432/wunschliste",
  );
}

export const env = {
  isProduction,
  isTest: process.env.NODE_ENV === "test",
  /** Zeitzone für Geburtstage, Event-Daten und die Uhrzeit der täglichen Erinnerungen */
  timeZone: process.env.APP_TIMEZONE?.trim() || "Europe/Berlin",
  port: Number(process.env.PORT ?? 3000),
  appUrl: required("APP_URL", isProduction ? undefined : "http://localhost:5173"),
  databaseUrl: databaseUrl(),
  authSecret: required("BETTER_AUTH_SECRET", isProduction ? undefined : "dev-secret-nicht-in-produktion-verwenden"),
  smtp: {
    host: process.env.SMTP_HOST || undefined,
    port: Number(process.env.SMTP_PORT ?? 1025),
    user: process.env.SMTP_USER || undefined,
    pass: process.env.SMTP_PASS || undefined,
  },
  /** Absender. Leer = Login-Adresse (SMTP_USER) mit dem App-Namen, siehe mail.ts */
  mailFrom: process.env.MAIL_FROM?.trim() || undefined,
  uploadDir: process.env.UPLOAD_DIR ?? "./data/uploads",
  /**
   * Header mit der echten Besucher-IP (für die Login-Begrenzung), z. B. "cf-connecting-ip" hinter Cloudflare.
   * Nur Header eintragen, die dein Proxy setzt, sonst können Besucher ihn fälschen.
   */
  ipHeaders: (process.env.IP_HEADERS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
};
