/**
 * Obergrenzen für Mails, die Benutzer an beliebige Adressen auslösen können (Einladungen, Übergaben).
 * Schützt den Absender vor Spam-Verdacht, falls ein Konto missbraucht wird. Gezählt wird aus der Datenbank,
 * damit die Grenze auch nach einem Neustart gilt.
 */
import { and, count, eq, gt, isNotNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { db } from "../db/index.ts";
import { groupInvite, profileHandover } from "../db/schema.ts";

/** Höchstens so viele Einladungs-Mails pro Konto in 24 Stunden */
export const MAX_INVITE_MAILS_PER_DAY = 20;
/** Höchstens so viele Übergabe-Mails pro Konto in 24 Stunden */
export const MAX_HANDOVER_MAILS_PER_DAY = 10;

const since = () => new Date(Date.now() - 24 * 60 * 60 * 1000);
const tooMany = () =>
  new HTTPException(429, { message: "Du hast heute schon sehr viele Mails verschickt. Bitte versuche es morgen wieder." });

export async function requireInviteMailQuota(userId: string) {
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(groupInvite)
    .where(and(eq(groupInvite.createdByUserId, userId), isNotNull(groupInvite.email), gt(groupInvite.createdAt, since())));
  if (n >= MAX_INVITE_MAILS_PER_DAY) throw tooMany();
}

export async function requireHandoverMailQuota(userId: string) {
  const [{ n } = { n: 0 }] = await db
    .select({ n: count() })
    .from(profileHandover)
    .where(and(eq(profileHandover.createdByUserId, userId), gt(profileHandover.createdAt, since())));
  if (n >= MAX_HANDOVER_MAILS_PER_DAY) throw tooMany();
}
