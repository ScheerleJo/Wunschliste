/**
 * Geschenkideen: private Notizen zu Personen aus meinen Gruppen. Nur der Verfasser sieht sie.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { call, createUser, resetDb, type TestUser } from "./helpers.ts";

let anna: TestUser, ben: TestUser, cara: TestUser, erik: TestUser;
let benP: string, caraP: string, erikP: string, familie: string;

const profileOf = async (u: TestUser) => (await call(u, "GET", "/me")).body.profile.id as string;
async function join(admin: TestUser, groupId: string, u: TestUser) {
  const inv = await call(admin, "POST", `/groups/${groupId}/invites`, {});
  await call(u, "POST", `/invites/${inv.body.url.split("/").pop()}/accept`);
}

beforeEach(async () => {
  await resetDb();
  anna = await createUser("Anna");
  ben = await createUser("Ben");
  cara = await createUser("Cara");
  erik = await createUser("Erik");
  [benP, caraP, erikP] = await Promise.all([profileOf(ben), profileOf(cara), profileOf(erik)]);
  familie = (await call(anna, "POST", "/groups", { name: "Familie" })).body.id;
  await join(anna, familie, ben);
  await join(anna, familie, cara);
});

describe("Geschenkideen", () => {
  it("anlegen, nach Person filtern, bearbeiten, als verschenkt abhaken, löschen", async () => {
    const a = await call(anna, "POST", "/ideas", { profileId: benP, text: "Kletterkurs", url: "example.com/klettern" });
    expect(a.status).toBe(201);
    expect(a.body).toMatchObject({ profile: { id: benP, displayName: "Ben" }, text: "Kletterkurs", url: "https://example.com/klettern", givenAt: null });
    await call(anna, "POST", "/ideas", { profileId: caraP, text: "Teeservice" });
    await call(anna, "POST", "/ideas", { profileId: benP, text: "Hörbuch" });

    expect((await call(anna, "GET", "/ideas")).body).toHaveLength(3);
    expect((await call(anna, "GET", `/ideas?profileId=${benP}`)).body.map((i: any) => i.text)).toEqual(["Hörbuch", "Kletterkurs"]);

    const done = await call(anna, "PATCH", `/ideas/${a.body.id}`, { given: true, text: "Kletterkurs (Gutschein)" });
    expect(done.body.givenAt).not.toBeNull();
    // Offene zuerst, verschenkte danach
    expect((await call(anna, "GET", `/ideas?profileId=${benP}`)).body.map((i: any) => i.text)).toEqual(["Hörbuch", "Kletterkurs (Gutschein)"]);
    expect((await call(anna, "PATCH", `/ideas/${a.body.id}`, { url: "" })).body.url).toBeNull();

    expect((await call(anna, "DELETE", `/ideas/${a.body.id}`)).status).toBe(200);
    expect((await call(anna, "GET", `/ideas?profileId=${benP}`)).body).toHaveLength(1);
  });

  it("niemand sonst sieht oder ändert meine Ideen, auch nicht die Person selbst", async () => {
    const a = await call(anna, "POST", "/ideas", { profileId: benP, text: "Geheim" });
    expect((await call(ben, "GET", "/ideas")).body).toEqual([]);
    expect((await call(ben, "GET", `/ideas?profileId=${benP}`)).body).toEqual([]);
    expect((await call(cara, "PATCH", `/ideas/${a.body.id}`, { text: "x" })).status).toBe(404);
    expect((await call(ben, "DELETE", `/ideas/${a.body.id}`)).status).toBe(404);
    expect((await call(null, "GET", "/ideas")).status).toBe(401);
    // Andere sehen auf Bens Liste nicht, dass Anna Ideen zu ihm hat
    expect((await call(cara, "GET", `/profiles/${benP}/list`)).body.myIdeaCount).toBe(0);
  });

  it("nur zu Personen aus meinen Gruppen, nicht zu mir selbst", async () => {
    expect((await call(anna, "POST", "/ideas", { profileId: erikP, text: "x" })).status).toBe(400);
    expect((await call(anna, "POST", "/ideas", { profileId: await profileOf(anna), text: "x" })).status).toBe(400);
    expect((await call(anna, "POST", "/ideas", { profileId: benP, text: "  " })).status).toBe(400);
  });

  it("Personenliste mit Anzahl offener Ideen; wer die Gruppe verlässt, bleibt mit seinen Ideen sichtbar", async () => {
    await call(anna, "POST", "/ideas", { profileId: benP, text: "Buch" });
    let people = (await call(anna, "GET", "/ideas/people")).body;
    expect(people.map((p: any) => [p.displayName, p.openCount, p.inMyGroups])).toEqual([
      ["Ben", 1, true],
      ["Cara", 0, true],
    ]);

    await call(anna, "DELETE", `/groups/${familie}/members/${benP}`);
    people = (await call(anna, "GET", "/ideas/people")).body;
    expect(people.map((p: any) => [p.displayName, p.openCount, p.inMyGroups])).toEqual([
      ["Ben", 1, false],
      ["Cara", 0, true],
    ]);
    expect((await call(anna, "GET", `/ideas?profileId=${benP}`)).body).toHaveLength(1);
    expect((await call(anna, "POST", "/ideas", { profileId: benP, text: "Neu" })).status).toBe(400);
  });

  it("die Wunschliste der Person zeigt mir die Anzahl meiner offenen Ideen", async () => {
    const a = await call(anna, "POST", "/ideas", { profileId: benP, text: "Buch" });
    await call(anna, "POST", "/ideas", { profileId: benP, text: "Socken" });
    expect((await call(anna, "GET", `/profiles/${benP}/list`)).body.myIdeaCount).toBe(2);
    await call(anna, "PATCH", `/ideas/${a.body.id}`, { given: true });
    expect((await call(anna, "GET", `/profiles/${benP}/list`)).body.myIdeaCount).toBe(1);
    expect((await call(cara, "GET", `/profiles/${benP}/list`)).body.myIdeaCount).toBe(0);
  });
});
