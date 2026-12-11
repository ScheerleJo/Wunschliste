/**
 * Eigenes Konto: Name und Mail-Benachrichtigungen.
 * Passwort, E-Mail-Adresse und Abmelden auf anderen Geräten laufen über Better Auth (/api/auth/…).
 */
import { Hono } from "hono";
import { and, eq, isNotNull } from "drizzle-orm";
import { accountUpdateSchema, type AccountDto } from "@wunschliste/shared";
import { db } from "../db/index.ts";
import { account, profile, user } from "../db/schema.ts";
import { requireUser, type AppEnv } from "../lib/context.ts";
import { parseJson } from "../lib/http.ts";

export const accountRoutes = new Hono<AppEnv>();

async function load(userId: string): Promise<AccountDto> {
  const [u] = await db.select().from(user).where(eq(user.id, userId));
  const [credential] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, "credential"), isNotNull(account.password)));
  return { name: u!.name, email: u!.email, emailNotifications: u!.emailNotifications, hasPassword: !!credential };
}

accountRoutes.get("/account", async (c) => {
  const u = requireUser(c);
  return c.json(await load(u.id));
});

accountRoutes.patch("/account", async (c) => {
  const u = requireUser(c);
  const input = await parseJson(c, accountUpdateSchema);
  await db.transaction(async (tx) => {
    if (input.name !== undefined || input.emailNotifications !== undefined) {
      await tx
        .update(user)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.emailNotifications !== undefined ? { emailNotifications: input.emailNotifications } : {}),
        })
        .where(eq(user.id, u.id));
    }
    // Der Name steht auch im eigenen Profil (den sehen die Gruppen) und muss gleich bleiben.
    if (input.name !== undefined) await tx.update(profile).set({ displayName: input.name }).where(eq(profile.userId, u.id));
  });
  return c.json(await load(u.id));
});
