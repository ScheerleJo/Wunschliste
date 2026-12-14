import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { and, eq, isNull } from "drizzle-orm";
import type { MeDto } from "@wunschliste/shared";
import { auth } from "./auth.ts";
import { db } from "./db/index.ts";
import { profile, profileGuardian } from "./db/schema.ts";
import { requireUser, type AppEnv } from "./lib/context.ts";
import { groupRoutes } from "./routes/groups.ts";
import { inviteRoutes } from "./routes/invites.ts";
import { wishRoutes } from "./routes/wishes.ts";
import { reservationRoutes } from "./routes/reservations.ts";
import { imageRoutes } from "./routes/images.ts";
import { childRoutes } from "./routes/children.ts";
import { eventRoutes } from "./routes/events.ts";
import { shareRoutes } from "./routes/shares.ts";
import { notificationRoutes } from "./routes/notifications.ts";
import { adminRoutes } from "./routes/admin.ts";
import { accountRoutes } from "./routes/account.ts";
import { ideaRoutes } from "./routes/ideas.ts";
import { getOwnProfile } from "./services/profiles.ts";
import { env } from "./env.ts";

/** Lädt die Session (falls vorhanden) für alle API-Routen. */
const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const result = await auth.api.getSession({ headers: c.req.raw.headers });
  c.set("user", result?.user ?? null);
  c.set("session", result?.session ?? null);
  await next();
});

export const app = new Hono<AppEnv>().basePath("/api");

app.on(["GET", "POST"], "/auth/*", (c) => auth.handler(c.req.raw));

app.get("/health", (c) => c.json({ ok: true }));

/**
 * Schutz gegen CSRF: Ändernde Anfragen müssen von der App selbst kommen. Browser schicken bei solchen Anfragen
 * immer einen Origin-Header mit; fehlt er (z. B. One-Click-Abmeldung aus dem Mailprogramm), ist es kein Browser.
 * SameSite-Cookies allein reichen nicht, weil andere Dienste unter derselben Domain als „same site“ gelten.
 */
const appOrigin = new URL(env.appUrl).origin;
const originCheck = createMiddleware<AppEnv>(async (c, next) => {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    if (origin && origin !== appOrigin) throw new HTTPException(403, { message: "Ungültige Herkunft" });
  }
  await next();
});

app.use("*", originCheck);
app.use("*", sessionMiddleware);

app.get("/me", async (c) => {
  const user = requireUser(c);

  const own = await getOwnProfile(user);

  const managed = await db
    .select({ id: profile.id, displayName: profile.displayName })
    .from(profileGuardian)
    .innerJoin(profile, eq(profile.id, profileGuardian.profileId))
    .where(and(eq(profileGuardian.guardianUserId, user.id), isNull(profile.userId)));

  const body: MeDto = {
    user: { id: user.id, name: user.name, email: user.email },
    profile: { id: own.id, displayName: own.displayName, managed: false },
    managedProfiles: managed.map((p) => ({ ...p, managed: true })),
  };
  return c.json(body);
});

app.route("/groups", groupRoutes);
app.route("/", inviteRoutes);
app.route("/", wishRoutes);
app.route("/", reservationRoutes);
app.route("/", imageRoutes);
app.route("/", childRoutes);
app.route("/", eventRoutes);
app.route("/", shareRoutes);
app.route("/", notificationRoutes);
app.route("/", accountRoutes);
app.route("/", ideaRoutes);
app.route("/admin", adminRoutes);

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  console.error(err);
  return c.json({ error: "Interner Fehler" }, 500);
});
