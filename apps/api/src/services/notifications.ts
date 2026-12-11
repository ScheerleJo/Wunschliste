import { inArray } from "drizzle-orm";
import { MAIL_SETTING_LABELS, type MailSetting } from "@wunschliste/shared";
import { db } from "../db/index.ts";
import { notification, user } from "../db/schema.ts";
import { env } from "../env.ts";
import { notificationMail, sendMail } from "../mail.ts";
import { unsubscribeApiUrl, unsubscribePageUrl } from "./unsubscribe.ts";

export interface NotifyInput {
  title: string;
  body: string;
  /** App-interner Pfad, z. B. /events/123 */
  linkPath?: string;
  linkLabel?: string;
}

export interface NotifyOptions {
  /** Welche Mail-Einstellung über den Mailversand entscheidet (Standard: allgemeine Benachrichtigungen) */
  setting?: MailSetting;
  /** true = auch die Benachrichtigung in der App nur, wenn die Einstellung an ist (z. B. „wenige Wünsche frei“) */
  onlyIfEnabled?: boolean;
}

/** Spalte in der user-Tabelle zu jeder Mail-Einstellung */
export const settingColumn = {
  emailNotifications: user.emailNotifications,
  emailLowWishes: user.emailLowWishes,
  emailBirthdayReminder: user.emailBirthdayReminder,
  emailGroupBirthdays: user.emailGroupBirthdays,
  emailEventReminders: user.emailEventReminders,
} satisfies Record<MailSetting, unknown>;

/**
 * Benachrichtigung in der App anlegen und zusätzlich per Mail schicken (außer der Empfänger hat das abgeschaltet).
 * Jede Mail hat einen Abmelde-Link für genau diese Art von Mail.
 * Mailfehler werden nur protokolliert: Die eigentliche Aktion (z. B. ein Gruppenbeitritt) soll daran nicht scheitern.
 * Gibt die Benutzer zurück, die benachrichtigt wurden.
 */
export async function notify(userIds: string[], input: NotifyInput, opts: NotifyOptions = {}): Promise<string[]> {
  const setting = opts.setting ?? "emailNotifications";
  let ids = [...new Set(userIds)];
  if (ids.length === 0) return [];

  const users = await db
    .select({ id: user.id, email: user.email, enabled: settingColumn[setting] })
    .from(user)
    .where(inArray(user.id, ids));
  if (opts.onlyIfEnabled) ids = users.filter((u) => u.enabled).map((u) => u.id);
  if (ids.length === 0) return [];

  await db.insert(notification).values(
    ids.map((userId) => ({
      userId,
      title: input.title,
      body: input.body,
      linkPath: input.linkPath ?? null,
      linkLabel: input.linkLabel ?? null,
    })),
  );
  // Mail nur an alle, die diese Mails nicht abgeschaltet haben (in der App gibt es sie immer)
  await Promise.all(
    users
      .filter((u) => u.enabled && ids.includes(u.id))
      .map((u) =>
        sendMail(
          notificationMail({
            to: u.email,
            subject: input.title,
            intro: input.body,
            button: input.linkPath ? { text: input.linkLabel ?? "Öffnen", url: `${env.appUrl}${input.linkPath}` } : undefined,
            unsubscribe: {
              pageUrl: unsubscribePageUrl(u.id, setting),
              oneClickUrl: unsubscribeApiUrl(u.id, setting),
              label: MAIL_SETTING_LABELS[setting],
            },
          }),
        ).catch(() => {}),
      ),
  );
  return ids;
}
