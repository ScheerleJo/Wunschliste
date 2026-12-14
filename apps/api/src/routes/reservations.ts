import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  purchasedSchema,
  type MyReservationDto,
  type MyReservationState,
  type ReservationNoticesDto,
  type ViewWishDto,
  type WishlistViewDto,
} from "@wunschliste/shared";
import type { AuthUser } from "../auth.ts";
import { db } from "../db/index.ts";
import { profile, reservation, wish } from "../db/schema.ts";
import { requireUser, type AppEnv } from "../lib/context.ts";
import { notFound, parseJson } from "../lib/http.ts";
import { birthdayOf, getOwnProfile } from "../services/profiles.ts";
import { checkLowWishes } from "../services/reminders.ts";
import { openIdeaCount } from "./ideas.ts";
import { imagesFor, removeWishFiles } from "../services/images.ts";
import { linksFor } from "../services/wish-content.ts";
import { canViewWish, filterVisible, sharedGroups } from "../services/visibility.ts";

export const reservationRoutes = new Hono<AppEnv>();

type WishRow = typeof wish.$inferSelect;

/** Wurde der Wunsch nach der Reservierung (bzw. nach dem letzten "Gesehen") inhaltlich geändert? */
export function isChanged(w: { updatedAt: Date }, r: { createdAt: Date; acknowledgedAt: Date | null }) {
  const since = r.acknowledgedAt && r.acknowledgedAt > r.createdAt ? r.acknowledgedAt : r.createdAt;
  return w.updatedAt.getTime() > since.getTime();
}

/**
 * Wunschliste einer anderen Person aus Sicht eines Schenkenden.
 * Die eigene Liste ist hier bewusst nicht abrufbar (404), dafür gibt es die Besitzer-Sicht ohne Reservierungen.
 */
reservationRoutes.get("/profiles/:profileId/list", async (c) => {
  const u = requireUser(c);
  const me = await getOwnProfile(u);
  const profileId = c.req.param("profileId");

  const shared = await sharedGroups(me.id, profileId);
  if (shared.length === 0) throw notFound("Wunschliste nicht gefunden");
  const [p] = await db.select().from(profile).where(eq(profile.id, profileId));
  if (!p) throw notFound("Wunschliste nicht gefunden");

  const all = await db
    .select()
    .from(wish)
    .where(and(eq(wish.profileId, profileId), eq(wish.status, "active")))
    .orderBy(asc(wish.sortOrder), desc(wish.createdAt));
  const wishes = await filterVisible(all, shared.map((g) => g.id));
  const ids = wishes.map((w) => w.id);

  const [links, reservations, images] = await Promise.all([
    linksFor(ids),
    ids.length ? db.select().from(reservation).where(inArray(reservation.wishId, ids)) : Promise.resolve([]),
    imagesFor(ids),
  ]);

  const body: WishlistViewDto = {
    profile: { id: p.id, displayName: p.displayName, managed: p.userId === null, birthday: birthdayOf(p) },
    myIdeaCount: await openIdeaCount(u.id, p.id),
    sharedGroups: shared,
    wishes: wishes.map((w): ViewWishDto => {
      const r = reservations.find((x) => x.wishId === w.id);
      const mine = r?.reservedByUserId === u.id;
      return {
        id: w.id,
        title: w.title,
        description: w.description,
        priceCents: w.priceCents,
        links: links.filter((l) => l.wishId === w.id).map((l) => ({ id: l.id, url: l.url, label: l.label })),
        images: images.get(w.id) ?? [],
        reservation: !r ? "available" : mine ? "reserved_by_me" : "reserved",
        changedSinceReservation: mine ? isChanged(w, r) : false,
        purchasedAt: mine ? (r.purchasedAt?.toISOString() ?? null) : null,
      };
    }),
  };
  return c.json(body);
});

/** Wunsch reservieren */
reservationRoutes.post("/wishes/:wishId/reserve", async (c) => {
  const u = requireUser(c);
  const me = await getOwnProfile(u);
  const [w] = await db.select().from(wish).where(eq(wish.id, c.req.param("wishId")));
  if (!w || !(await canViewWish(me.id, w))) throw notFound("Wunsch nicht gefunden");

  const inserted = await db
    .insert(reservation)
    .values({ wishId: w.id, reservedByUserId: u.id })
    .onConflictDoNothing()
    .returning();
  if (inserted.length === 0) {
    const [existing] = await db.select().from(reservation).where(eq(reservation.wishId, w.id));
    if (existing?.reservedByUserId === u.id) return c.json({ ok: true });
    throw new HTTPException(409, { message: "Dieser Wunsch wurde gerade von jemand anderem reserviert" });
  }
  await checkLowWishes(w.profileId);
  return c.json({ ok: true }, 201);
});

/**
 * Eigene Reservierung aufheben. Funktioniert auch, wenn der Wunsch inzwischen archiviert, gelöscht oder
 * nicht mehr sichtbar ist. Ist der Wunsch gelöscht, wird er danach endgültig entfernt.
 */
reservationRoutes.delete("/wishes/:wishId/reserve", async (c) => {
  const u = requireUser(c);
  const wishId = c.req.param("wishId");
  const deleted = await db
    .delete(reservation)
    .where(and(eq(reservation.wishId, wishId), eq(reservation.reservedByUserId, u.id)))
    .returning();
  if (deleted.length === 0) throw notFound("Reservierung nicht gefunden");
  const gone = await db
    .delete(wish)
    .where(and(eq(wish.id, wishId), eq(wish.status, "deleted")))
    .returning({ id: wish.id });
  if (gone.length > 0) await removeWishFiles(wishId);
  return c.json({ ok: true });
});

/** Hinweis "wurde geändert" als gesehen markieren */
reservationRoutes.post("/reservations/:wishId/acknowledge", async (c) => {
  const u = requireUser(c);
  const updated = await db
    .update(reservation)
    .set({ acknowledgedAt: new Date() })
    .where(and(eq(reservation.wishId, c.req.param("wishId")), eq(reservation.reservedByUserId, u.id)))
    .returning();
  if (updated.length === 0) throw notFound("Reservierung nicht gefunden");
  return c.json({ ok: true });
});

/**
 * Eigene Reservierung als gekauft markieren bzw. zurücknehmen. Nur für den Reservierenden selbst sichtbar.
 * Funktioniert auch bei archivierten, gelöschten oder nicht mehr sichtbaren Wünschen.
 */
reservationRoutes.put("/reservations/:wishId/purchased", async (c) => {
  const u = requireUser(c);
  const { purchased } = await parseJson(c, purchasedSchema);
  const updated = await db
    .update(reservation)
    .set({ purchasedAt: purchased ? sql`coalesce(${reservation.purchasedAt}, now())` : null })
    .where(and(eq(reservation.wishId, c.req.param("wishId")), eq(reservation.reservedByUserId, u.id)))
    .returning();
  if (updated.length === 0) throw notFound("Reservierung nicht gefunden");
  return c.json({ ok: true });
});

/**
 * Meine Reservierungen mit Zustand. Die Sichtbarkeit wird pro beschenkter Person einmal gesammelt geprüft,
 * nicht für jeden Wunsch einzeln (sonst mehrere Abfragen pro Reservierung).
 */
async function myReservationsWithState(u: AuthUser) {
  const me = await getOwnProfile(u);
  const rows = await db
    .select({ r: reservation, w: wish, p: { id: profile.id, displayName: profile.displayName } })
    .from(reservation)
    .innerJoin(wish, eq(wish.id, reservation.wishId))
    .innerJoin(profile, eq(profile.id, wish.profileId))
    .where(eq(reservation.reservedByUserId, u.id))
    .orderBy(asc(profile.displayName), asc(reservation.createdAt));

  const activeByProfile = new Map<string, WishRow[]>();
  for (const { w } of rows) {
    if (w.status === "active") activeByProfile.set(w.profileId, [...(activeByProfile.get(w.profileId) ?? []), w]);
  }
  const visible = new Set<string>();
  await Promise.all(
    [...activeByProfile].map(async ([profileId, wishes]) => {
      const shared = await sharedGroups(me.id, profileId);
      for (const w of await filterVisible(wishes, shared.map((g) => g.id))) visible.add(w.id);
    }),
  );

  return rows.map(({ r, w, p }) => {
    let state: MyReservationState;
    if (w.status === "deleted") state = "deleted";
    else if (w.status === "archived") state = "archived";
    else if (!visible.has(w.id)) state = "no_access";
    else state = isChanged(w, r) ? "changed" : "ok";
    return { r, w, p, state };
  });
}

/** Alle meine Reservierungen ("Was muss ich noch besorgen?") */
reservationRoutes.get("/reservations", async (c) => {
  const u = requireUser(c);
  const rows = await myReservationsWithState(u);
  const ids = rows.map((x) => x.w.id);
  const [links, images] = await Promise.all([linksFor(ids), imagesFor(ids)]);
  const body: MyReservationDto[] = rows.map(({ r, w, p, state }) => ({
    wishId: w.id,
    title: w.title,
    priceCents: w.priceCents,
    links: links.filter((l) => l.wishId === w.id).map((l) => ({ id: l.id, url: l.url, label: l.label })),
    images: images.get(w.id) ?? [],
    profile: p,
    reservedAt: r.createdAt.toISOString(),
    purchasedAt: r.purchasedAt?.toISOString() ?? null,
    state,
  }));
  return c.json(body);
});

/** Nur die Anzahl der Reservierungen mit Hinweis (für das Badge in der Navigation, wird regelmäßig abgefragt) */
reservationRoutes.get("/reservations/notices", async (c) => {
  const rows = await myReservationsWithState(requireUser(c));
  return c.json({ count: rows.filter((x) => x.state !== "ok").length } satisfies ReservationNoticesDto);
});
