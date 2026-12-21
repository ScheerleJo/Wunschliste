import { formatPrice, type ViewWishDto } from "@wunschliste/shared";
import { LinkChips } from "./LinkChips.tsx";
import { ReservationActions, purchasedWarning } from "./PurchasedToggle.tsx";
import { WishThumb } from "./WishThumb.tsx";
import { Alert, Badge, Button, Card, TextButton } from "./ui.tsx";

const statusBadge = {
  available: <Badge tone="success">Verfügbar</Badge>,
  reserved: <Badge tone="brand">Reserviert</Badge>,
  reserved_by_me: (
    <Badge tone="mine" icon="check">
      Von dir reserviert
    </Badge>
  ),
};

/**
 * Wunsch aus Sicht der Schenkenden (fremde Liste mit Konto und Gast-Link): gleiche Karte, gleiche Aktionen.
 * Die Seiten liefern nur die passenden API-Aufrufe.
 */
export function ViewWishCard({
  wish,
  imageSrc,
  overBudget,
  error,
  busy,
  onReserve,
  onRelease,
  onAcknowledge,
  onPurchased,
}: {
  wish: ViewWishDto;
  imageSrc?: (imageId: string, size?: "thumb" | "full") => string;
  overBudget?: boolean;
  error?: string | null;
  busy?: boolean;
  onReserve: () => void;
  onRelease: () => void;
  onAcknowledge: () => void;
  onPurchased: (purchased: boolean) => void;
}) {
  const takenByOther = wish.reservation === "reserved";
  const mine = wish.reservation === "reserved_by_me";

  return (
    <Card className={`${takenByOther ? "bg-stone-50 opacity-70" : ""} ${mine ? "border-orange-200!" : ""}`}>
      <div className="flex gap-3">
        <WishThumb images={wish.images} title={wish.title} src={imageSrc} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className={`font-semibold break-words ${takenByOther ? "text-stone-500" : ""}`}>{wish.title}</h3>
              {wish.priceCents !== null && <span className="text-sm text-stone-600">ca. {formatPrice(wish.priceCents)}</span>}
              {overBudget && <Badge tone="warning">über Budget</Badge>}
            </div>
            {statusBadge[wish.reservation]}
          </div>
          {wish.description && <p className="mt-1 text-sm whitespace-pre-line text-stone-600">{wish.description}</p>}
          <LinkChips links={wish.links} />
        </div>
      </div>

      {wish.changedSinceReservation && (
        <Alert kind="warning" icon="edit" className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span>
              {wish.purchasedAt && <b>{purchasedWarning} </b>}Dieser Wunsch wurde seit deiner Reservierung geändert.
            </span>
            <TextButton onClick={onAcknowledge} className="text-inherit! underline">
              Gesehen
            </TextButton>
          </div>
        </Alert>
      )}
      {error && <Alert className="mt-3">{error}</Alert>}

      {!takenByOther && (
        <div key={wish.reservation} className="mt-3 border-t border-stone-100 pt-3">
          {wish.reservation === "available" ? (
            <div className="flex justify-end">
              <Button icon="reserve" onClick={onReserve} disabled={busy}>
                Reservieren
              </Button>
            </div>
          ) : (
            <ReservationActions purchasedAt={wish.purchasedAt} busy={busy} onPurchased={onPurchased} onRelease={onRelease} />
          )}
        </div>
      )}
    </Card>
  );
}
