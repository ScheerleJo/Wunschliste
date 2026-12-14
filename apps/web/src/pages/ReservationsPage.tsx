import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatPrice, type MyReservationDto } from "@wunschliste/shared";
import { LinkChips } from "../components/LinkChips.tsx";
import { ReservationActions, purchasedWarning } from "../components/PurchasedToggle.tsx";
import { WishThumb } from "../components/WishThumb.tsx";
import { Alert, Card, EmptyState, PageHeader, Spinner, TextButton } from "../components/ui.tsx";
import { reservationsApi } from "../lib/api.ts";
import { Icon, type IconName } from "../components/Icon.tsx";
import { isFirstLoad } from "../lib/query.ts";

const notices: Record<Exclude<MyReservationDto["state"], "ok">, { icon: IconName; text: string; kind: "warning" | "info" | "error" }> = {
  changed: { icon: "edit", text: "Wurde seit deiner Reservierung geändert.", kind: "warning" },
  archived: { icon: "archive", text: "Hat der Wünschende archiviert, wahrscheinlich schon erfüllt.", kind: "info" },
  deleted: { icon: "delete", text: "Hat der Wünschende von der Liste gelöscht.", kind: "error" },
  no_access: { icon: "private", text: "Du siehst diese Liste nicht mehr (keine gemeinsame Gruppe).", kind: "info" },
};

/** "Was muss ich noch besorgen?" – alle eigenen Reservierungen, nach Person gruppiert */
export function ReservationsPage() {
  const list = useQuery({ queryKey: ["reservations"], queryFn: reservationsApi.mine });
  if (isFirstLoad(list)) return <Spinner />;

  const byPerson = new Map<string, { name: string; items: MyReservationDto[] }>();
  for (const r of list.data ?? []) {
    const entry = byPerson.get(r.profile.id) ?? { name: r.profile.displayName, items: [] };
    entry.items.push(r);
    byPerson.set(r.profile.id, entry);
  }
  const total = (list.data ?? []).filter((r) => r.state === "ok" || r.state === "changed").reduce((s, r) => s + (r.priceCents ?? 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Meine Reservierungen"
        subtitle={
          list.data &&
          list.data.length > 0 && (
            <>
              {list.data.length} {list.data.length === 1 ? "Geschenk" : "Geschenke"}
              {total > 0 && ` · zusammen ca. ${formatPrice(total)}`}
            </>
          )
        }
      />

      {list.data?.length === 0 ? (
        <EmptyState icon="reserve" title="Noch nichts reserviert">
          Schau dir in deinen <Link to="/gruppen" className="font-medium text-brand-700 hover:underline">Gruppen</Link> die Wunschlisten der
          anderen an und reserviere, was du schenken möchtest.
        </EmptyState>
      ) : (
        [...byPerson.entries()].map(([profileId, { name, items }]) => (
          <section key={profileId} className="space-y-2">
            <h2 className="flex items-baseline justify-between gap-3 pt-2 text-lg font-semibold">
              <span>Für {name}</span>
              <Link to={`/liste/${profileId}`} className="text-sm font-medium text-stone-500 hover:text-stone-900">
                Liste ansehen <Icon name="forward" className="ml-1" />
              </Link>
            </h2>
            <ul className="space-y-2">
              {items.map((r) => (
                <li key={r.wishId}>
                  <ReservationCard r={r} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

function ReservationCard({ r }: { r: MyReservationDto }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["reservations"] });
  const release = useMutation({ mutationFn: () => reservationsApi.release(r.wishId), onSuccess: refresh });
  const ack = useMutation({ mutationFn: () => reservationsApi.acknowledge(r.wishId), onSuccess: refresh });
  const purchase = useMutation({ mutationFn: (purchased: boolean) => reservationsApi.setPurchased(r.wishId, purchased), onSuccess: refresh });
  const notice = r.state !== "ok" ? notices[r.state] : null;

  return (
    <Card>
      <div className="flex gap-3">
        <WishThumb images={r.images} title={r.title} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h3 className={`font-semibold ${r.state === "deleted" ? "text-stone-500 line-through" : ""}`}>{r.title}</h3>
            {r.priceCents !== null && <span className="text-sm text-stone-600">ca. {formatPrice(r.priceCents)}</span>}
          </div>
          <LinkChips links={r.links} />
        </div>
      </div>
      {notice && (
        <Alert kind={notice.kind} icon={notice.icon} className="mt-3">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span>
              {r.purchasedAt && r.state !== "no_access" && <b>{purchasedWarning} </b>}
              {notice.text}
            </span>
            {r.state === "changed" && (
              <TextButton onClick={() => ack.mutate()} className="text-inherit! underline">
                Gesehen
              </TextButton>
            )}
          </div>
        </Alert>
      )}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100 pt-3">
        <span className="text-xs text-stone-500">reserviert am {new Date(r.reservedAt).toLocaleDateString("de-DE")}</span>
        <ReservationActions
          purchasedAt={r.purchasedAt}
          deleted={r.state === "deleted"}
          busy={purchase.isPending || release.isPending}
          onPurchased={(v) => purchase.mutate(v)}
          onRelease={() => release.mutate()}
        />
      </div>
    </Card>
  );
}
