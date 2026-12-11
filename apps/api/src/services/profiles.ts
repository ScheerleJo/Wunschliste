import { and, eq, isNull } from "drizzle-orm";
import type { BirthdayDto } from "@wunschliste/shared";
import { db } from "../db/index.ts";
import { profile, profileGuardian } from "../db/schema.ts";

/** Eigenes Profil des Benutzers (wird bei Bedarf angelegt). */
export async function getOwnProfile(user: { id: string; name: string }) {
  const [own] = await db.select().from(profile).where(eq(profile.userId, user.id));
  if (own) return own;
  const [created] = await db
    .insert(profile)
    .values({ displayName: user.name, userId: user.id })
    .onConflictDoNothing()
    .returning();
  if (created) return created;
  const [again] = await db.select().from(profile).where(eq(profile.userId, user.id));
  return again!;
}

/**
 * Wer bekommt Benachrichtigungen, die ein Profil betreffen (z. B. „Füll deine Liste auf“)?
 * Das eigene Konto, bei verwalteten Kinderprofilen die Erziehungsberechtigten.
 */
export async function recipientsForProfile(profileId: string): Promise<string[]> {
  const [p] = await db.select({ userId: profile.userId }).from(profile).where(eq(profile.id, profileId));
  if (!p) return [];
  if (p.userId) return [p.userId];
  const guardians = await db
    .select({ userId: profileGuardian.guardianUserId })
    .from(profileGuardian)
    .innerJoin(profile, eq(profile.id, profileGuardian.profileId))
    .where(and(eq(profileGuardian.profileId, profileId), isNull(profile.userId)));
  return guardians.map((g) => g.userId);
}

type BirthdayColumns = { birthDay: number | null; birthMonth: number | null; birthYear: number | null };

export const birthdayOf = (p: BirthdayColumns): BirthdayDto | null =>
  p.birthDay && p.birthMonth ? { day: p.birthDay, month: p.birthMonth, year: p.birthYear } : null;

export const birthdayColumns = (b: BirthdayDto | null): BirthdayColumns => ({
  birthDay: b?.day ?? null,
  birthMonth: b?.month ?? null,
  birthYear: b?.year ?? null,
});
