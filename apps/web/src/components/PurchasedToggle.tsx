import { Icon } from "./Icon.tsx";

/**
 * Schalter "gekauft" für eine eigene Reservierung. Nur der Reservierende sieht ihn (und den Status),
 * der Wünschende und andere Schenkende erfahren davon nichts.
 */
export function PurchasedToggle({
  purchasedAt,
  onChange,
  disabled,
}: {
  purchasedAt: string | null;
  onChange: (purchased: boolean) => void;
  disabled?: boolean;
}) {
  const purchased = purchasedAt !== null;
  return (
    <button
      type="button"
      aria-pressed={purchased}
      disabled={disabled}
      onClick={() => onChange(!purchased)}
      title={purchased ? "Klicken, um „gekauft“ zurückzunehmen" : "Nur du siehst diese Markierung"}
      className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
        purchased
          ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
          : "border-stone-300 bg-white text-stone-800 hover:bg-stone-100"
      }`}
    >
      <Icon name={purchased ? "check" : "purchased"} />
      {purchased ? `Gekauft am ${formatPurchaseDate(purchasedAt)}` : "Als gekauft markieren"}
    </button>
  );
}

export const formatPurchaseDate = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "numeric" });

/** Rückfrage beim Aufheben einer Reservierung; bei bereits gekauften Geschenken mit deutlicher Warnung */
export function confirmRelease(purchasedAt: string | null) {
  return confirm(
    purchasedAt
      ? "Achtung: Du hast dieses Geschenk schon als gekauft markiert.\n\nReservierung trotzdem aufheben? Die Markierung „gekauft“ wird dabei zurückgesetzt, und andere können den Wunsch wieder reservieren."
      : "Reservierung wirklich aufheben? Dann können andere den Wunsch wieder reservieren.",
  );
}

/** Zusatz für Hinweise (geändert, archiviert, gelöscht), wenn das Geschenk schon gekauft ist */
export const purchasedWarning = "Achtung, du hast das schon gekauft.";
