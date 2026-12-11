/**
 * Eigenes Konto: Name, Geburtstag und Mail-Einstellungen. Dazu das Abmelden von Mails per Link (ohne Anmeldung).
 * Passwort, E-Mail-Adresse und Abmelden auf anderen Geräten laufen über Better Auth (/api/auth/…).
 */
import { Hono } from "hono";
import { and, eq, isNotNull } from "drizzle-orm";
import { accountUpdateSchema, MAIL_SETTING_LABELS, MAIL_SETTINGS, type AccountDto, type UnsubscribePreviewDto } from "@wunschliste/shared";
import { db } from "../db/index.ts";
import { account, profile, user } from "../db/schema.ts";
import { requireUser, type AppEnv } from "../lib/context.ts";
import { notFound, parseJson } from "../lib/http.ts";
import { birthdayColumns, birthdayOf, getOwnProfile } from "../services/profiles.ts";
import { parseUnsubscribeToken } from "../services/unsubscribe.ts";

export const accountRoutes = new Hono<AppEnv>();

async function load(u: { id: string; name: string }): Promise<AccountDto> {
  const [row] = await db.select().from(user).where(eq(user.id, u.id));
  const own = await getOwnProfile(u);
  const [credential] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, u.id), eq(account.providerId, "credential"), isNotNull(account.password)));
  return {
    name: row!.name,
    email: row!.email,
    birthday: birthdayOf(own),
    emailNotifications: row!.emailNotifications,
    emailLowWishes: row!.emailLowWishes,
    emailBirthdayReminder: row!.emailBirthdayReminder,
    emailGroupBirthdays: row!.emailGroupBirthdays,
    emailEventReminders: row!.emailEventReminders,
    hasPassword: !!credential,
  };
}

accountRoutes.get("/account", async (c) => {
  const u = requireUser(c);
  return c.json(await load(u));
});

accountRoutes.patch("/account", async (c) => {
  const u = requireUser(c);
  const input = await parseJson(c, accountUpdateSchema);
  const userChanges: Partial<typeof user.$inferInsert> = {};
  if (input.name !== undefined) userChanges.name = input.name;
  for (const key of MAIL_SETTINGS) if (input[key] !== undefined) userChanges[key] = input[key];

  await getOwnProfile(u);
  await db.transaction(async (tx) => {
    if (Object.keys(userChanges).length > 0) await tx.update(user).set(userChanges).where(eq(user.id, u.id));
    // Der Name steht auch im eigenen Profil (den sehen die Gruppen) und muss gleich bleiben.
    const profileChanges = {
      ...(input.name !== undefined ? { displayName: input.name } : {}),
      ...(input.birthday !== undefined ? birthdayColumns(input.birthday) : {}),
    };
    if (Object.keys(profileChanges).length > 0) await tx.update(profile).set(profileChanges).where(eq(profile.userId, u.id));
  });
  return c.json(await load(u));
});

// ---------------------------------------------------------------------------
// Abmelden per Link aus der Mail
// ---------------------------------------------------------------------------

async function fromToken(token: string | undefined) {
  const parsed = token ? parseUnsubscribeToken(token) : null;
  if (!parsed) throw notFound("Der Abmelde-Link ist ungültig");
  const [row] = await db.select().from(user).where(eq(user.id, parsed.userId));
  if (!row) throw notFound("Der Abmelde-Link ist ungültig");
  return { row, setting: parsed.setting };
}

/** Was würde der Link abschalten? (für die Abmelde-Seite) */
accountRoutes.get("/unsubscribe", async (c) => {
  const { row, setting } = await fromToken(c.req.query("token"));
  const body: UnsubscribePreviewDto = {
    setting,
    label: MAIL_SETTING_LABELS[setting],
    email: row.email,
    disabled: !row[setting],
  };
  return c.json(body);
});

/**
 * Abschalten. Wird von der Abmelde-Seite aufgerufen und von Mailprogrammen direkt
 * (One-Click nach RFC 8058: POST mit „List-Unsubscribe=One-Click“ an die URL aus dem Header).
 */
accountRoutes.post("/unsubscribe", async (c) => {
  const { row, setting } = await fromToken(c.req.query("token"));
  await db.update(user).set({ [setting]: false }).where(eq(user.id, row.id));
  return c.json({ ok: true });
});
