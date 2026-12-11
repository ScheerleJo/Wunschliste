/**
 * Automatische Erinnerungen: wenige freie Wünsche, Geburtstage, Events.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.ts";
import { groupMember, notification, reminderLog, wish } from "../src/db/schema.ts";
import { outbox } from "../src/mail.ts";
import { localDate, nextBirthday, runDailyReminders } from "../src/services/reminders.ts";
import { call, createUser, resetDb, type TestUser } from "./helpers.ts";

let anna: TestUser, ben: TestUser, cara: TestUser, dora: TestUser;
let annaP: string, benP: string, familie: string;

const profileOf = async (u: TestUser) => (await call(u, "GET", "/me")).body.profile.id as string;
async function join(admin: TestUser, groupId: string, u: TestUser) {
  const inv = await call(admin, "POST", `/groups/${groupId}/invites`, {});
  await call(u, "POST", `/invites/${inv.body.url.split("/").pop()}/accept`);
}
const addWish = async (who: TestUser, profileId: string, title: string) =>
  (await call(who, "POST", `/profiles/${profileId}/wishes`, { title })).body.id as string;
const notificationsOf = async (u: TestUser) => (await db.select().from(notification).where(eq(notification.userId, u.id))).map((n) => n.title);
const mailsTo = (u: TestUser) => outbox.filter((m) => m.to === u.email).map((m) => m.subject);

beforeEach(async () => {
  await resetDb();
  outbox.length = 0;
  anna = await createUser("Anna");
  ben = await createUser("Ben");
  cara = await createUser("Cara");
  dora = await createUser("Dora");
  [annaP, benP] = await Promise.all([profileOf(anna), profileOf(ben)]);
  familie = (await call(anna, "POST", "/groups", { name: "Familie" })).body.id;
  await join(anna, familie, ben);
  await join(anna, familie, cara);
  const freunde = (await call(dora, "POST", "/groups", { name: "Freunde" })).body.id;
  await join(dora, freunde, anna);
});

describe("Hinweis: wenige freie Wünsche", () => {
  const TITLE = "Deine Wunschliste braucht Nachschub";

  it("kommt nur, wenn eingeschaltet, sobald höchstens 2 Wünsche frei sind, ohne Zahlen", async () => {
    const ids = [];
    for (const t of ["A", "B", "C", "D"]) ids.push(await addWish(anna, annaP, t));

    await call(ben, "POST", `/wishes/${ids[0]}/reserve`);
    await call(ben, "POST", `/wishes/${ids[1]}/reserve`);
    // ausgeschaltet (Standard): nichts, auch nicht in der App
    expect(await notificationsOf(anna)).toEqual([]);
    expect(mailsTo(anna)).toEqual([]);

    await call(anna, "PATCH", "/account", { emailLowWishes: true });
    await call(cara, "POST", `/wishes/${ids[2]}/reserve`);
    expect(await notificationsOf(anna)).toEqual([TITLE]);
    expect(mailsTo(anna)).toEqual([TITLE]);
    expect(outbox[0]!.text).not.toMatch(/\d+ Wünsche/);
    expect(outbox[0]!.headers?.["List-Unsubscribe"]).toContain("/api/unsubscribe?token=");
  });

  it("höchstens alle 14 Tage und erst wieder, wenn neue Wünsche dazugekommen sind", async () => {
    await call(anna, "PATCH", "/account", { emailLowWishes: true });
    const ids = [];
    for (const t of ["A", "B", "C"]) ids.push(await addWish(anna, annaP, t));
    await call(ben, "POST", `/wishes/${ids[0]}/reserve`);
    await call(ben, "POST", `/wishes/${ids[1]}/reserve`);
    expect(await notificationsOf(anna)).toHaveLength(1);

    // 15 Tage später, aber ohne neue Wünsche: kein erneuter Hinweis
    // Zeit vorspulen: letzter Hinweis vor 15 Tagen, alle bisherigen Wünsche noch älter
    const backdate = async () => {
      await db.update(wish).set({ createdAt: new Date(Date.now() - 16 * 86_400_000) }).where(eq(wish.profileId, annaP));
      await db.update(reminderLog).set({ createdAt: new Date(Date.now() - 15 * 86_400_000) }).where(eq(reminderLog.kind, "low_wishes"));
    };
    await backdate();
    await call(cara, "POST", `/wishes/${ids[2]}/reserve`);
    expect(await notificationsOf(anna)).toHaveLength(1);

    // Neuer Wunsch, aber innerhalb von 14 Tagen nach dem letzten Hinweis: nichts
    await db.update(reminderLog).set({ createdAt: new Date(Date.now() - 86_400_000) }).where(eq(reminderLog.kind, "low_wishes"));
    const d = await addWish(anna, annaP, "D");
    await call(cara, "POST", `/wishes/${d}/reserve`);
    expect(await notificationsOf(anna)).toHaveLength(1);

    // Neuer Wunsch und Pause vorbei: wieder ein Hinweis
    await call(cara, "DELETE", `/wishes/${d}/reserve`);
    await backdate();
    const e = await addWish(anna, annaP, "E");
    await call(cara, "POST", `/wishes/${e}/reserve`);
    expect(await notificationsOf(anna)).toHaveLength(2);
  });

  it("gilt auch für Reservierungen über einen geteilten Link", async () => {
    await call(anna, "PATCH", "/account", { emailLowWishes: true });
    const a = await addWish(anna, annaP, "A");
    const share = await call(anna, "POST", `/profiles/${annaP}/shares`, { label: "Onkel" });
    const token = share.body.url.split("/").pop();
    expect((await call(null, "POST", `/share/${token}/wishes/${a}/reserve`)).status).toBe(201);
    expect(await notificationsOf(anna)).toEqual([TITLE]);
  });

  it("Kinderprofil: Erziehungsberechtigte bekommen ihn, wenn sie ihn eingeschaltet haben", async () => {
    await call(anna, "PATCH", "/account", { emailLowWishes: true });
    const kid = (await call(anna, "POST", "/children", { displayName: "Mia" })).body.id as string;
    await db.insert(groupMember).values({ groupId: familie, profileId: kid });
    const w = await addWish(anna, kid, "Puppe");
    expect((await call(ben, "POST", `/wishes/${w}/reserve`)).status).toBe(201);
    expect(await notificationsOf(anna)).toEqual(["Die Wunschliste von Mia braucht Nachschub"]);
  });
});

describe("Geburtstage", () => {
  it("nächster Geburtstag, auch am 29. Februar", () => {
    expect(nextBirthday({ y: 2027, m: 3, d: 1 }, 3, 21)).toEqual({ y: 2027, m: 3, d: 21 });
    expect(nextBirthday({ y: 2027, m: 3, d: 22 }, 3, 21)).toEqual({ y: 2028, m: 3, d: 21 });
    expect(nextBirthday({ y: 2027, m: 1, d: 1 }, 2, 29)).toEqual({ y: 2027, m: 2, d: 28 });
    expect(nextBirthday({ y: 2028, m: 1, d: 1 }, 2, 29)).toEqual({ y: 2028, m: 2, d: 29 });
    expect(localDate(new Date("2027-03-01T23:30:00Z"), "Europe/Berlin")).toEqual({ y: 2027, m: 3, d: 2 });
  });

  it("4 Wochen vorher an das Geburtstagskind, 10 Tage vorher an die Gruppen, jeweils nur einmal", async () => {
    await call(ben, "PATCH", "/account", { birthday: { day: 21, month: 3, year: 1990 } });

    await runDailyReminders(new Date("2027-02-15T10:00:00Z")); // 34 Tage vorher: noch nichts
    expect(await notificationsOf(ben)).toEqual([]);

    await runDailyReminders(new Date("2027-03-01T10:00:00Z")); // 20 Tage vorher
    await runDailyReminders(new Date("2027-03-01T11:00:00Z"));
    expect(await notificationsOf(ben)).toEqual(["In 20 Tagen hast du Geburtstag 🎂"]);
    expect(await notificationsOf(anna)).toEqual([]);

    await runDailyReminders(new Date("2027-03-12T10:00:00Z")); // 9 Tage vorher
    await runDailyReminders(new Date("2027-03-13T10:00:00Z"));
    expect(await notificationsOf(anna)).toEqual(["Ben hat in 9 Tagen Geburtstag 🎂"]);
    expect(await notificationsOf(cara)).toEqual(["Ben hat in 9 Tagen Geburtstag 🎂"]);
    expect(await notificationsOf(dora)).toEqual([]); // keine gemeinsame Gruppe mit Ben
    expect(await notificationsOf(ben)).toHaveLength(1); // bekommt keinen Hinweis über sich selbst
    const [n] = await db.select().from(notification).where(eq(notification.userId, anna.id));
    expect(n!.body).toContain("wird 37");
    expect(n!.linkPath).toBe(`/liste/${benP}`);
  });

  it("Mail abschaltbar, in der App bleibt der Hinweis", async () => {
    await call(ben, "PATCH", "/account", { birthday: { day: 21, month: 3 } });
    await call(anna, "PATCH", "/account", { emailGroupBirthdays: false });
    await runDailyReminders(new Date("2027-03-15T10:00:00Z"));
    expect(await notificationsOf(anna)).toEqual(["Ben hat in 6 Tagen Geburtstag 🎂"]);
    expect(mailsTo(anna)).toEqual([]);
    expect(mailsTo(cara)).toEqual(["Ben hat in 6 Tagen Geburtstag 🎂"]);
  });

  it("alle in der Gruppe sehen den Geburtstag auf der Liste", async () => {
    await call(ben, "PATCH", "/account", { birthday: { day: 21, month: 3, year: 1990 } });
    expect((await call(anna, "GET", `/profiles/${benP}/list`)).body.profile.birthday).toEqual({ day: 21, month: 3, year: 1990 });
  });
});

describe("Event-Erinnerung", () => {
  it("ab dem Erinnerungsdatum an alle Teilnehmenden, einmal pro Person, Kinder gebündelt", async () => {
    const kid = (await call(anna, "POST", "/children", { displayName: "Mia", birthday: { day: 2, month: 5, year: 2020 } })).body.id as string;
    await db.insert(groupMember).values({ groupId: familie, profileId: kid });
    expect((await call(anna, "GET", `/children/${kid}`)).body.birthday).toEqual({ day: 2, month: 5, year: 2020 });

    const ev = await call(anna, "POST", `/groups/${familie}/events`, {
      type: "standard",
      name: "Weihnachten",
      date: "2027-12-24",
      reminderDate: "2027-12-04",
    });
    expect((await call(ben, "GET", `/events/${ev.body.id}`)).body.reminderDate).toBe("2027-12-04");

    await runDailyReminders(new Date("2027-12-01T10:00:00Z")); // 23 Tage vorher
    expect(await notificationsOf(ben)).toEqual([]);
    await runDailyReminders(new Date("2027-12-04T10:00:00Z")); // 20 Tage vorher
    await runDailyReminders(new Date("2027-12-05T10:00:00Z"));
    expect(await notificationsOf(ben)).toEqual(["Weihnachten: in 20 Tagen ist es so weit"]);
    expect(await notificationsOf(anna)).toEqual(["Weihnachten: in 20 Tagen ist es so weit"]);
    const [n] = await db.select().from(notification).where(eq(notification.userId, anna.id));
    expect(n!.body).toContain("deine Wunschliste und die von Mia");
    expect(await notificationsOf(dora)).toEqual([]);
  });

  it("ohne Erinnerung eingestellt: nichts; Organisatoren können sie ändern", async () => {
    const ev = await call(anna, "POST", `/groups/${familie}/events`, { type: "standard", name: "Party", date: "2027-12-24" });
    await runDailyReminders(new Date("2027-12-20T10:00:00Z"));
    expect(await notificationsOf(ben)).toEqual([]);

    await call(anna, "PATCH", `/events/${ev.body.id}`, { type: "standard", name: "Party", date: "2027-12-24", reminderDate: "2027-12-17" });
    await runDailyReminders(new Date("2027-12-20T10:00:00Z"));
    expect(await notificationsOf(ben)).toEqual(["Party: in 4 Tagen ist es so weit"]);
  });

  it("Erinnerung muss vor dem Event-Datum liegen und braucht ein Datum", async () => {
    const base = { type: "standard", name: "Party" };
    expect((await call(anna, "POST", `/groups/${familie}/events`, { ...base, date: "2027-12-24", reminderDate: "2027-12-24" })).status).toBe(400);
    expect((await call(anna, "POST", `/groups/${familie}/events`, { ...base, date: "2027-12-24", reminderDate: "2027-12-30" })).status).toBe(400);
    expect((await call(anna, "POST", `/groups/${familie}/events`, { ...base, reminderDate: "2027-12-20" })).status).toBe(400);

    // Datum später ohne reminderDate entfernt bzw. vorverlegt: Erinnerung fällt weg
    const ev = await call(anna, "POST", `/groups/${familie}/events`, { ...base, date: "2027-12-24", reminderDate: "2027-12-17" });
    await call(anna, "PATCH", `/events/${ev.body.id}`, { ...base, date: "2027-12-10" });
    expect((await call(anna, "GET", `/events/${ev.body.id}`)).body.reminderDate).toBeNull();
  });
});
