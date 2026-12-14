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
