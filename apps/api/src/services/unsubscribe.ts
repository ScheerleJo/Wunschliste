/**
 * Abmelde-Links für Mails: signiertes Token aus Benutzer und Einstellung, ohne Anmeldung nutzbar.
 * Das Token läuft nicht ab und kann nur genau diese eine Einstellung abschalten.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { MAIL_SETTINGS, type MailSetting } from "@wunschliste/shared";
import { env } from "../env.ts";

const sign = (payload: string) => createHmac("sha256", `${env.authSecret}:unsubscribe`).update(payload).digest("base64url");

export function unsubscribeToken(userId: string, setting: MailSetting): string {
  const payload = Buffer.from(`${userId}:${setting}`).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function parseUnsubscribeToken(token: string): { userId: string; setting: MailSetting } | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [userId, setting] = Buffer.from(payload, "base64url").toString().split(":");
  if (!userId || !MAIL_SETTINGS.includes(setting as MailSetting)) return null;
  return { userId, setting: setting as MailSetting };
}

/** Link zur Abmelde-Seite (Web) bzw. für den One-Click-Header (API) */
export const unsubscribePageUrl = (userId: string, setting: MailSetting) =>
  `${env.appUrl}/abmelden?token=${unsubscribeToken(userId, setting)}`;
export const unsubscribeApiUrl = (userId: string, setting: MailSetting) =>
  `${env.appUrl}/api/unsubscribe?token=${unsubscribeToken(userId, setting)}`;
