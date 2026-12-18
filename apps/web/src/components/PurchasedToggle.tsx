import { confirmDialog } from "./Dialog.tsx";
import { Button } from "./ui.tsx";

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
    <Button
      variant="secondary"
      size="sm"
      icon={purchased ? "check" : "purchased"}
      aria-pressed={purchased}
      disabled={disabled}
      onClick={() => onChange(!purchased)}
      title={purchased ? "Klicken, um „gekauft“ zurückzunehmen" : "Nur du siehst diese Markierung"}
      className={purchased ? "border-success-200! bg-success-50! text-success-800! hover:bg-success-50! [&_svg]:text-success-700!" : ""}
    >
      {purchased ? `Gekauft am ${formatPurchaseDate(purchasedAt)}` : "Als gekauft markieren"}
    </Button>
  );
}

/**
 * Einheitliche Aktionen einer eigenen Reservierung (fremde Liste, „Reserviert“, Gast-Link):
 * „Aufheben“ als leise Nebenaktion links, „Als gekauft markieren“ rechts.
 */
export function ReservationActions({
  purchasedAt,
  onPurchased,
  onRelease,
  busy,
  deleted,
}: {
  purchasedAt: string | null;
  onPurchased: (purchased: boolean) => void;
  onRelease: () => void;
  busy?: boolean;
  /** Wunsch wurde gelöscht: nur noch „Entfernen“ */
  deleted?: boolean;
}) {
  return (
    <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
      <Button
        variant="ghost"
        size="sm"
        disabled={busy}
        title={deleted ? undefined : "Reservierung aufheben"}
        onClick={async () => (deleted || (await confirmRelease(purchasedAt))) && onRelease()}
      >
        {deleted ? "Entfernen" : "Aufheben"}
      </Button>
      {!deleted && <PurchasedToggle purchasedAt={purchasedAt} onChange={onPurchased} disabled={busy} />}
    </div>
  );
}

const formatPurchaseDate = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "numeric" });

/** Rückfrage beim Aufheben einer Reservierung; bei bereits gekauften Geschenken mit deutlicher Warnung */
export function confirmRelease(purchasedAt: string | null) {
  return confirmDialog({
    title: "Reservierung aufheben?",
    message: purchasedAt
      ? "Achtung: Du hast dieses Geschenk schon als gekauft markiert. Die Markierung „gekauft“ wird dabei zurückgesetzt, und andere können den Wunsch wieder reservieren."
      : "Dann können andere den Wunsch wieder reservieren.",
    confirmLabel: "Aufheben",
    danger: !!purchasedAt,
  });
}

/** Zusatz für Hinweise (geändert, archiviert, gelöscht), wenn das Geschenk schon gekauft ist */
export const purchasedWarning = "Achtung, du hast das schon gekauft.";
