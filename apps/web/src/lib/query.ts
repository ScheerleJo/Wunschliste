import { ApiError } from "./api.ts";

/**
 * true nur, solange eine Query zum allerersten Mal lädt.
 *
 * Achtung bei `isPending`: Lädt React Query eine Abfrage ohne Daten neu (z. B. `/me` für nicht
 * angemeldete Benutzer beim Zurückkehren in den Tab), springt sie wieder auf „pending“. Wer dann
 * einen Spinner statt der Seite zeigt, wirft alle Eingaben in Formularen weg. Daher nur beim
 * ersten Laden warten, danach die Seite stehen lassen.
 */
export function isFirstLoad(q: { isPending: boolean; dataUpdatedAt: number; errorUpdatedAt: number }) {
  return q.isPending && q.dataUpdatedAt === 0 && q.errorUpdatedAt === 0;
}

/**
 * true, wenn statt der Seite eine Fehlermeldung gezeigt werden soll: keine Daten, oder der Server
 * sagt ausdrücklich, dass es die Sache nicht (mehr) gibt bzw. kein Zugriff besteht (4xx).
 * Ein kurzer Netzfehler beim Neuladen (z. B. nach dem Zurückkehren in die App) lässt die
 * vorhandene Seite samt Eingaben dagegen stehen.
 */
export function isGone(q: { data: unknown; error: unknown }) {
  return !q.data || (q.error instanceof ApiError && q.error.status >= 400 && q.error.status < 500);
}
