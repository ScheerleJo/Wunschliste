/** Gemeinsame Bausteine für die Anzeige von Wünschen (Links, Bilder) in App- und Gast-Ansicht. */
import { readFile } from "node:fs/promises";
import type { Context } from "hono";
import { asc, inArray } from "drizzle-orm";
import { db } from "../db/index.ts";
import { wishImage, wishLink } from "../db/schema.ts";
import { notFound } from "../lib/http.ts";
import { resolveUpload } from "./images.ts";

/** Links zu mehreren Wünschen in einer Abfrage */
export async function linksFor(wishIds: string[]) {
  if (wishIds.length === 0) return [];
  return db.select().from(wishLink).where(inArray(wishLink.wishId, wishIds)).orderBy(asc(wishLink.sortOrder));
}

/** Gespeichertes Bild ausliefern (Zugriff muss vorher geprüft sein) */
export async function sendImage(c: Context, img: typeof wishImage.$inferSelect, size: "full" | "thumb") {
  const data = await readFile(resolveUpload(size === "thumb" ? img.thumbPath : img.filePath)).catch(() => null);
  if (!data) throw notFound("Bild nicht gefunden");
  return c.body(data, 200, {
    "Content-Type": "image/webp",
    // privat: nur im Browser des Benutzers zwischenspeichern, Bilder ändern sich nie (neue ID bei neuem Bild)
    "Cache-Control": "private, max-age=604800, immutable",
    "X-Content-Type-Options": "nosniff",
  });
}
