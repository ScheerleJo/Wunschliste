/**
 * Automatische Erinnerungen:
 *  - wenige freie Wünsche (direkt nach einer Reservierung, nur wer es eingeschaltet hat)
 *  - eigener Geburtstag (4 Wochen vorher: Liste füllen) und Geburtstage in den Gruppen (10 Tage vorher)
 *  - Events mit Erinnerungsdatum (ab diesem Tag, solange das Event noch bevorsteht)
 *
 * Geburtstage und Events prüft ein täglicher Job (startReminderScheduler). Jede Erinnerung wird vorher in
 * reminder_log eingetragen; der eindeutige Schlüssel sorgt dafür, dass sie nur einmal verschickt wird, auch wenn
 * der Job öfter läuft oder die App neu startet.
 */
import { and, desc, eq, gte, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { formatBirthday } from "@wunschliste/shared";
import { db } from "../db/index.ts";
import { event, eventParticipant, group, groupMember, profile, reminderLog, reservation, wish } from "../db/schema.ts";
import { env } from "../env.ts";
import { notify } from "./notifications.ts";
import { birthdayOf, recipientsForProfile } from "./profiles.ts";

/** Höchstens so viele freie Wünsche → Hinweis „Liste auffüllen“ */
const LOW_WISHES_THRESHOLD = 2;
/** Frühestens nach so vielen Tagen erneut */
const LOW_WISHES_PAUSE_DAYS = 14;
/** Erinnerung an das Geburtstagskind so viele Tage vorher */
const BIRTHDAY_SELF_DAYS = 28;
/** Hinweis an die Gruppen so viele Tage vorher */
const BIRTHDAY_GROUP_DAYS = 10;
/** Unter so vielen aktiven Wünschen heißt es „füll deine Liste auf“, sonst „schau, ob alles aktuell ist“ */
const WELL_FILLED = 5;
/** Ab dieser Uhrzeit (Ortszeit) verschickt der tägliche Job Erinnerungen */
const SEND_FROM_HOUR = 9;

const DAY = 24 * 60 * 60 * 1000;

/** Schlüssel in reminder_log belegen. true = neu (also jetzt verschicken), false = gab es schon. */
async function claim(kind: string, key: string, profileId: string | null) {
  const rows = await db.insert(reminderLog).values({ kind, key, profileId }).onConflictDoNothing().returning();
  return rows.length > 0;
}

/** Link zur eigenen Liste bzw. zur Liste eines verwalteten Kindes */
const ownListPath = (p: { id: string; userId: string | null }) => (p.userId ? "/liste" : `/liste?profil=${p.id}`);

// ---------------------------------------------------------------------------
// Wenige freie Wünsche
// ---------------------------------------------------------------------------

/**
 * Nach einer Reservierung: Sind auf der Liste höchstens LOW_WISHES_THRESHOLD Wünsche frei, bekommt der Besitzer
 * (bzw. bei Kindern die Erziehungsberechtigten) einen Hinweis, sofern er das eingeschaltet hat.
 * Ohne Zahlen, höchstens alle LOW_WISHES_PAUSE_DAYS Tage und erst wieder, wenn seit dem letzten Hinweis neue Wünsche
 * dazugekommen sind. Fehler werden nur protokolliert, die Reservierung selbst soll daran nicht scheitern.
 */
export async function checkLowWishes(profileId: string, now = new Date()) {
  try {
    const active = await db
      .select({ id: wish.id, createdAt: wish.createdAt })
      .from(wish)
      .where(and(eq(wish.profileId, profileId), eq(wish.status, "active")));
    if (active.length === 0) return;
    const reserved = await db
      .select({ id: reservation.wishId })
      .from(reservation)
      .where(inArray(reservation.wishId, active.map((w) => w.id)));
    if (active.length - reserved.length > LOW_WISHES_THRESHOLD) return;

    const [last] = await db
      .select({ createdAt: reminderLog.createdAt })
      .from(reminderLog)
      .where(and(eq(reminderLog.kind, "low_wishes"), eq(reminderLog.profileId, profileId)))
      .orderBy(desc(reminderLog.createdAt))
      .limit(1);
    if (last) {
      if (now.getTime() - last.createdAt.getTime() < LOW_WISHES_PAUSE_DAYS * DAY) return;
      if (!active.some((w) => w.createdAt > last.createdAt)) return;
    }

    const [p] = await db.select().from(profile).where(eq(profile.id, profileId));
    if (!p) return;
    const own = !!p.userId;
    const notified = await notify(
      await recipientsForProfile(profileId),
      {
        title: own ? "Deine Wunschliste braucht Nachschub" : `Die Wunschliste von ${p.displayName} braucht Nachschub`,
        body: own
          ? "Auf deiner Wunschliste sind nur noch wenige Wünsche frei. Die anderen freuen sich bestimmt, wenn du noch ein paar Ideen ergänzt, damit sie etwas zum Schenken finden."
          : `Auf der Wunschliste von ${p.displayName} sind nur noch wenige Wünsche frei. Die anderen freuen sich bestimmt über ein paar neue Ideen, damit sie etwas zum Schenken finden.`,
        linkPath: ownListPath(p),
        linkLabel: "Wünsche ergänzen",
      },
      { setting: "emailLowWishes", onlyIfEnabled: true },
    );
    if (notified.length > 0) {
      await db.insert(reminderLog).values({ kind: "low_wishes", key: `${profileId}:${now.getTime()}`, profileId, createdAt: now });
    }
  } catch (err) {
    console.error("Hinweis „wenige freie Wünsche“ fehlgeschlagen:", err);
  }
}

// ---------------------------------------------------------------------------
// Datum in der Zeitzone der App
// ---------------------------------------------------------------------------

interface Ymd {
  y: number;
  m: number;
  d: number;
}

export function localDate(now: Date, timeZone = env.timeZone): Ymd {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(now)
    .split("-")
    .map(Number);
  return { y: y!, m: m!, d: d! };
}

function localHour(now: Date, timeZone = env.timeZone): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(now));
}

const utc = (x: Ymd) => Date.UTC(x.y, x.m - 1, x.d);
const daysBetween = (from: Ymd, to: Ymd) => Math.round((utc(to) - utc(from)) / DAY);
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Nächster Geburtstag ab heute (heute zählt mit). Am 29. Februar geborene feiern in anderen Jahren am 28. */
export function nextBirthday(today: Ymd, month: number, day: number): Ymd {
  const inYear = (y: number): Ymd => ({ y, m: month, d: month === 2 && day === 29 && !isLeap(y) ? 28 : day });
  const thisYear = inYear(today.y);
  return daysBetween(today, thisYear) >= 0 ? thisYear : inYear(today.y + 1);
}

const inDays = (d: number) => (d === 1 ? "morgen" : `in ${d} Tagen`);
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------
// Tägliche Erinnerungen
// ---------------------------------------------------------------------------

async function activeWishCount(profileId: string) {
  return (await db.select({ id: wish.id }).from(wish).where(and(eq(wish.profileId, profileId), eq(wish.status, "active")))).length;
}

/** Benutzer aller Profile, die mit diesem Profil eine Gruppe teilen */
async function groupmateUsers(profileId: string): Promise<string[]> {
  const groups = await db.select({ id: groupMember.groupId }).from(groupMember).where(eq(groupMember.profileId, profileId));
  if (groups.length === 0) return [];
  const rows = await db
    .selectDistinct({ userId: profile.userId })
    .from(groupMember)
    .innerJoin(profile, eq(profile.id, groupMember.profileId))
    .where(and(inArray(groupMember.groupId, groups.map((g) => g.id)), ne(groupMember.profileId, profileId), isNotNull(profile.userId)));
  return rows.map((r) => r.userId!);
}

async function birthdayReminders(today: Ymd) {
  const people = await db.select().from(profile).where(isNotNull(profile.birthDay));
  for (const p of people) {
    const b = birthdayOf(p);
    if (!b) continue;
    const next = nextBirthday(today, b.month, b.day);
    const days = daysBetween(today, next);
    // Nur wenn bald eine Erinnerung fällig ist, weiter abfragen (der Job läuft stündlich für alle Profile)
    if (days < 1 || days > Math.max(BIRTHDAY_SELF_DAYS, BIRTHDAY_GROUP_DAYS)) continue;
    const own = !!p.userId;
    const date = formatBirthday({ ...b, year: null });
    // Geburtstagskind bzw. Erziehungsberechtigte: Liste füllen
    const self = await recipientsForProfile(p.id);
    if (days <= BIRTHDAY_SELF_DAYS && (await claim("birthday_self", `${p.id}:${next.y}`, p.id))) {
      const filled = (await activeWishCount(p.id)) >= WELL_FILLED;
      const when = capitalize(inDays(days));
      const list = own ? "deine Wunschliste" : `die Wunschliste von ${p.displayName}`;
      await notify(
        self,
        {
          title: own ? `${when} hast du Geburtstag 🎂` : `${when} hat ${p.displayName} Geburtstag 🎂`,
          body:
            (own ? `Am ${date} hast du Geburtstag. ` : `Am ${date} hat ${p.displayName} Geburtstag. `) +
            (filled
              ? `Schau doch kurz, ob ${list} noch aktuell ist, damit die anderen das Richtige finden.`
              : `Die anderen freuen sich bestimmt, wenn ${list} gut gefüllt ist und sie etwas zum Schenken finden.`),
          linkPath: ownListPath(p),
          linkLabel: own ? "Zu meiner Liste" : "Zur Liste",
        },
        { setting: "emailBirthdayReminder" },
      );
    }

    // Gruppen: Hinweis mit Link zur Liste (ein Hinweis pro Person, auch bei mehreren gemeinsamen Gruppen)
    if (days <= BIRTHDAY_GROUP_DAYS && (await claim("birthday_group", `${p.id}:${next.y}`, p.id))) {
      const recipients = (await groupmateUsers(p.id)).filter((id) => !self.includes(id));
      const age = b.year ? next.y - b.year : null;
      await notify(
        recipients,
        {
          title: `${p.displayName} hat ${inDays(days)} Geburtstag 🎂`,
          body: `${p.displayName} hat am ${date} Geburtstag${age ? ` und wird ${age}` : ""}. Auf der Wunschliste findest du Ideen für ein Geschenk.`,
          linkPath: `/liste/${p.id}`,
          linkLabel: "Zur Wunschliste",
        },
        { setting: "emailGroupBirthdays" },
      );
    }
  }
}

async function eventReminders(today: Ymd) {
  const todayIso = `${today.y}-${String(today.m).padStart(2, "0")}-${String(today.d).padStart(2, "0")}`;
  const events = await db
    .select({ e: event, groupName: group.name })
    .from(event)
    .innerJoin(group, eq(group.id, event.groupId))
    .where(and(isNotNull(event.reminderDate), isNotNull(event.date), gte(event.date, todayIso), lte(event.reminderDate, todayIso), ne(event.status, "closed")));
  for (const { e, groupName } of events) {
    const [y, m, d] = e.date!.split("-").map(Number);
    const days = daysBetween(today, { y: y!, m: m!, d: d! });
    if (days < 1) continue;
    if (!(await claim("event", `${e.id}:${e.date}`, null))) continue;

    // Pro Benutzer eine Erinnerung, auch wenn er mehrere Teilnehmende (z. B. seine Kinder) vertritt
    const participants = await db
      .select({ id: profile.id, displayName: profile.displayName, userId: profile.userId })
      .from(eventParticipant)
      .innerJoin(profile, eq(profile.id, eventParticipant.profileId))
      .where(eq(eventParticipant.eventId, e.id));
    const byUser = new Map<string, { self: boolean; kids: { id: string; name: string }[] }>();
    for (const p of participants) {
      for (const userId of await recipientsForProfile(p.id)) {
        const entry = byUser.get(userId) ?? { self: false, kids: [] };
        if (p.userId === userId) entry.self = true;
        else entry.kids.push({ id: p.id, name: p.displayName });
        byUser.set(userId, entry);
      }
    }
    const dateText = new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString("de-DE", { day: "numeric", month: "long", timeZone: "UTC" });
    for (const [userId, { self, kids }] of byUser) {
      const kidNames = kids.map((k) => k.name).join(" und ");
      const lists = self
        ? kids.length
          ? `deine Wunschliste und die von ${kidNames} gut gefüllt und aktuell sind`
          : "deine Wunschliste gut gefüllt und aktuell ist"
        : `die Wunschliste${kids.length > 1 ? "n" : ""} von ${kidNames} gut gefüllt und aktuell ${kids.length > 1 ? "sind" : "ist"}`;
      await notify(
        [userId],
        {
          title: `${e.name}: ${inDays(days)} ist es so weit`,
          body: `Am ${dateText} ist „${e.name}“ (${groupName}). Schau doch kurz, ob ${lists}, damit die anderen etwas zum Schenken finden.`,
          linkPath: !self && kids.length === 1 ? `/liste?profil=${kids[0]!.id}` : "/liste",
          linkLabel: self ? "Zu meiner Liste" : "Zur Liste",
        },
        { setting: "emailEventReminders" },
      );
    }
  }
}

/** Alle fälligen Geburtstags- und Event-Erinnerungen verschicken (idempotent) */
export async function runDailyReminders(now = new Date()) {
  const today = localDate(now);
  await birthdayReminders(today);
  await eventReminders(today);
}

/** Startet den stündlichen Check. Verschickt wird erst ab SEND_FROM_HOUR Uhr Ortszeit, damit niemand nachts Mails bekommt. */
export function startReminderScheduler() {
  const tick = async () => {
    if (localHour(new Date()) < SEND_FROM_HOUR) return;
    try {
      await runDailyReminders();
    } catch (err) {
      console.error("Tägliche Erinnerungen fehlgeschlagen:", err);
    }
  };
  setTimeout(() => void tick(), 60_000);
  setInterval(() => void tick(), 60 * 60 * 1000).unref();
}
