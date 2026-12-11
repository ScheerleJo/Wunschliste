/**
 * Geschenkideen: private Notizen zu Personen aus meinen Gruppen.
 * Nur der Verfasser sieht sie, für alle anderen existieren sie nicht (404).
 */
import { Hono } from "hono";
import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { giftIdeaInputSchema, giftIdeaUpdateSchema, type GiftIdeaDto, type IdeaPersonDto } from "@wunschliste/shared";
import { db } from "../db/index.ts";
import { giftIdea, groupMember, profile } from "../db/schema.ts";
import { requireUser, type AppEnv } from "../lib/context.ts";
import { badRequest, notFound, parseJson } from "../lib/http.ts";
import { birthdayOf, getOwnProfile } from "../services/profiles.ts";

export const ideaRoutes = new Hono<AppEnv>();

/** Alle Profile, mit denen ich eine Gruppe teile (ohne mich selbst) */
async function peopleInMyGroups(myProfileId: string) {
  const mine = alias(groupMember, "mine");
  const rows = await db
    .selectDistinct({ id: profile.id, displayName: profile.displayName, birthDay: profile.birthDay, birthMonth: profile.birthMonth, birthYear: profile.birthYear })
    .from(mine)
    .innerJoin(groupMember, and(eq(groupMember.groupId, mine.groupId), ne(groupMember.profileId, myProfileId)))
    .innerJoin(profile, eq(profile.id, groupMember.profileId))
    .where(eq(mine.profileId, myProfileId));
  return rows;
}

function toDto(i: typeof giftIdea.$inferSelect, displayName: string): GiftIdeaDto {
  return {
    id: i.id,
    profile: { id: i.profileId, displayName },
    text: i.text,
    url: i.url,
    givenAt: i.givenAt?.toISOString() ?? null,
    createdAt: i.createdAt.toISOString(),
    updatedAt: i.updatedAt.toISOString(),
  };
}

async function loadOwnIdea(userId: string, ideaId: string) {
  const [row] = await db.select().from(giftIdea).where(and(eq(giftIdea.id, ideaId), eq(giftIdea.authorUserId, userId)));
  if (!row) throw notFound("Idee nicht gefunden");
  return row;
}

/** Personen zur Auswahl bzw. zum Filtern: alle aus meinen Gruppen und alle, zu denen ich schon Ideen habe */
ideaRoutes.get("/ideas/people", async (c) => {
  const u = requireUser(c);
  const me = await getOwnProfile(u);
  const inGroups = await peopleInMyGroups(me.id);
  const counts = await db
    .select({ profileId: giftIdea.profileId, givenAt: giftIdea.givenAt })
    .from(giftIdea)
    .where(eq(giftIdea.authorUserId, u.id));
  const groupIds = new Set(inGroups.map((p) => p.id));
  const extraIds = [...new Set(counts.map((x) => x.profileId))].filter((id) => !groupIds.has(id));
  const extra = extraIds.length
    ? await db
        .select({ id: profile.id, displayName: profile.displayName, birthDay: profile.birthDay, birthMonth: profile.birthMonth, birthYear: profile.birthYear })
        .from(profile)
        .where(inArray(profile.id, extraIds))
    : [];
  const body: IdeaPersonDto[] = [...inGroups, ...extra]
    .map((p) => ({
      profileId: p.id,
      displayName: p.displayName,
      birthday: birthdayOf(p),
      openCount: counts.filter((x) => x.profileId === p.id && !x.givenAt).length,
      inMyGroups: groupIds.has(p.id),
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "de"));
  return c.json(body);
});

/** Meine Ideen, optional nur zu einer Person (?profileId=…). Offene zuerst, neueste oben. */
ideaRoutes.get("/ideas", async (c) => {
  const u = requireUser(c);
  const profileId = c.req.query("profileId");
  const rows = await db
    .select({ i: giftIdea, displayName: profile.displayName })
    .from(giftIdea)
    .innerJoin(profile, eq(profile.id, giftIdea.profileId))
    .where(and(eq(giftIdea.authorUserId, u.id), profileId ? eq(giftIdea.profileId, profileId) : undefined))
    .orderBy(desc(giftIdea.createdAt));
  const open = rows.filter((r) => !r.i.givenAt);
  const given = rows.filter((r) => r.i.givenAt);
  return c.json([...open, ...given].map((r) => toDto(r.i, r.displayName)));
});

ideaRoutes.post("/ideas", async (c) => {
  const u = requireUser(c);
  const me = await getOwnProfile(u);
  const input = await parseJson(c, giftIdeaInputSchema);
  const people = await peopleInMyGroups(me.id);
  const person = people.find((p) => p.id === input.profileId);
  if (!person) throw badRequest("Ideen kannst du nur zu Personen aus deinen Gruppen notieren");
  const [created] = await db
    .insert(giftIdea)
    .values({ authorUserId: u.id, profileId: person.id, text: input.text, url: input.url ?? null })
    .returning();
  return c.json(toDto(created!, person.displayName), 201);
});

ideaRoutes.patch("/ideas/:id", async (c) => {
  const u = requireUser(c);
  const idea = await loadOwnIdea(u.id, c.req.param("id"));
  const input = await parseJson(c, giftIdeaUpdateSchema);
  const [updated] = await db
    .update(giftIdea)
    .set({
      ...(input.text !== undefined ? { text: input.text } : {}),
      ...(input.url !== undefined ? { url: input.url } : {}),
      ...(input.given !== undefined ? { givenAt: input.given ? (idea.givenAt ?? new Date()) : null } : {}),
    })
    .where(eq(giftIdea.id, idea.id))
    .returning();
  const [p] = await db.select({ displayName: profile.displayName }).from(profile).where(eq(profile.id, idea.profileId));
  return c.json(toDto(updated!, p?.displayName ?? ""));
});

ideaRoutes.delete("/ideas/:id", async (c) => {
  const u = requireUser(c);
  const idea = await loadOwnIdea(u.id, c.req.param("id"));
  await db.delete(giftIdea).where(eq(giftIdea.id, idea.id));
  return c.json({ ok: true });
});

/** Anzahl meiner offenen Ideen zu einer Person (für den Link auf deren Wunschliste) */
export async function openIdeaCount(userId: string, profileId: string) {
  const rows = await db
    .select({ id: giftIdea.id })
    .from(giftIdea)
    .where(and(eq(giftIdea.authorUserId, userId), eq(giftIdea.profileId, profileId), isNull(giftIdea.givenAt)));
  return rows.length;
}
