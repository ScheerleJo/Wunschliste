/**
 * Konto-Ansicht: Name, Passwort, E-Mail-Adresse, Abmelden auf anderen Geräten, Mail-Benachrichtigungen.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

const sent = vi.hoisted(() => [] as { to: string; subject: string; text: string }[]);
vi.mock("../src/mail.ts", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/mail.ts")>()),
  sendMail: vi.fn(async (mail: { to: string; subject: string; text: string }) => {
    sent.push(mail);
  }),
}));

import { app } from "../src/app.ts";
import { db } from "../src/db/index.ts";
import { notification, user } from "../src/db/schema.ts";
import { notify } from "../src/services/notifications.ts";
import { call, createUser, PASSWORD, resetDb, signIn, type TestUser } from "./helpers.ts";

let anna: TestUser, ben: TestUser;

beforeEach(async () => {
  await resetDb();
  sent.length = 0;
  anna = await createUser("Anna");
  ben = await createUser("Ben");
});

/** Link aus einer Mail (http://localhost:5173/api/auth/…) als Anfrage an die App */
async function followMailLink(text: string) {
  const url = new URL(text.match(/https?:\/\/\S+\/api\/auth\/verify-email\S+/)![0]);
  return app.request(url.pathname + url.search, { redirect: "manual" });
}

describe("Konto-Daten", () => {
  it("liefert Name, Adresse, Mail-Einstellung und ob ein Passwort gesetzt ist", async () => {
    const res = await call(anna, "GET", "/account");
    expect(res.body).toEqual({ name: "Anna", email: anna.email, emailNotifications: true, hasPassword: true });
    expect((await call(null, "GET", "/account")).status).toBe(401);
  });

  it("Namensänderung gilt auch für das Profil, das die Gruppen sehen", async () => {
    const res = await call(anna, "PATCH", "/account", { name: "  Anna Maria " });
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Anna Maria");
    const me = (await call(anna, "GET", "/me")).body;
    expect(me.user.name).toBe("Anna Maria");
    expect(me.profile.displayName).toBe("Anna Maria");
  });

  it("prüft den Namen (1 bis 50 Zeichen)", async () => {
    expect((await call(anna, "PATCH", "/account", { name: "  " })).status).toBe(400);
    expect((await call(anna, "PATCH", "/account", { name: "x".repeat(51) })).status).toBe(400);
    expect((await call(anna, "GET", "/account")).body.name).toBe("Anna");
  });

  it("der Name lässt sich nicht an der Konto-Ansicht vorbei über Better Auth ändern", async () => {
    const res = await call(anna, "POST", "/auth/update-user", { name: "Hacker" });
    expect(res.status).toBe(403);
    expect((await call(anna, "GET", "/me")).body.profile.displayName).toBe("Anna");
  });
});

describe("Passwort ändern", () => {
  it("braucht das aktuelle Passwort", async () => {
    const res = await call(anna, "POST", "/auth/change-password", { currentPassword: "falsch-falsch", newPassword: "ganz-neues-passwort" });
    expect(res.status).toBe(400);
    expect(sent).toHaveLength(0);
  });

  it("ändert das Passwort, schickt eine Sicherheits-Mail und meldet auf Wunsch andere Geräte ab", async () => {
    const otherDevice = { ...anna, cookie: await signIn(anna.email) };
    const res = await call(anna, "POST", "/auth/change-password", {
      currentPassword: PASSWORD,
      newPassword: "ganz-neues-passwort",
      revokeOtherSessions: true,
    });
    expect(res.status).toBe(200);
    expect(sent.map((m) => [m.to, m.subject])).toEqual([[anna.email, "Dein Passwort wurde geändert"]]);
    expect((await call(otherDevice, "GET", "/me")).status).toBe(401);
    await expect(signIn(anna.email)).rejects.toThrow();
    await expect(signIn(anna.email, "ganz-neues-passwort")).resolves.toBeTruthy();
  });
});

describe("Auf anderen Geräten abmelden", () => {
  it("beendet alle anderen Sitzungen, die aktuelle bleibt", async () => {
    const otherDevice = { ...anna, cookie: await signIn(anna.email) };
    expect((await call(anna, "POST", "/auth/revoke-other-sessions", {})).status).toBe(200);
    expect((await call(anna, "GET", "/me")).status).toBe(200);
    expect((await call(otherDevice, "GET", "/me")).status).toBe(401);
  });
});

describe("E-Mail-Adresse ändern", () => {
  it("erst bestätigt die alte Adresse, dann die neue; erst danach gilt sie", async () => {
    expect((await call(anna, "POST", "/auth/change-email", { newEmail: "Anna.Neu@example.com" })).status).toBe(200);
    expect(sent.map((m) => m.to)).toEqual([anna.email]);
    expect(sent[0]!.text).toContain("anna.neu@example.com");
    expect((await call(anna, "GET", "/account")).body.email).toBe(anna.email);

    await followMailLink(sent[0]!.text);
    expect(sent.map((m) => m.to)).toEqual([anna.email, "anna.neu@example.com"]);
    expect(sent[1]!.subject).toBe("Bitte bestätige deine neue E-Mail-Adresse");
    expect((await call(anna, "GET", "/account")).body.email).toBe(anna.email);

    await followMailLink(sent[1]!.text);
    const [row] = await db.select().from(user).where(eq(user.id, anna.id));
    expect(row!.email).toBe("anna.neu@example.com");
    expect(row!.emailVerified).toBe(true);
    await expect(signIn("anna.neu@example.com")).resolves.toBeTruthy();
  });

  it("verrät nicht, ob eine Adresse schon vergeben ist", async () => {
    const res = await call(anna, "POST", "/auth/change-email", { newEmail: ben.email });
    expect(res.status).toBe(200);
    expect(sent).toHaveLength(0);
    expect((await call(anna, "GET", "/account")).body.email).toBe(anna.email);
  });
});

describe("Mail-Benachrichtigungen", () => {
  it("abgeschaltet: Benachrichtigung nur in der App, keine Mail", async () => {
    const res = await call(anna, "PATCH", "/account", { emailNotifications: false });
    expect(res.body.emailNotifications).toBe(false);

    await notify([anna.id, ben.id], { title: "Neues Mitglied", body: "Test" });
    expect(sent.map((m) => m.to)).toEqual([ben.email]);
    expect(await db.select().from(notification).where(eq(notification.userId, anna.id))).toHaveLength(1);

    await call(anna, "PATCH", "/account", { emailNotifications: true });
    sent.length = 0;
    await notify([anna.id], { title: "Noch eine", body: "Test" });
    expect(sent.map((m) => m.to)).toEqual([anna.email]);
  });
});
