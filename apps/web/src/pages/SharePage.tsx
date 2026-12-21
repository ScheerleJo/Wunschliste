import { useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { APP_NAME, shareImageUrl, type GuestReservationDto, type ViewWishDto } from "@wunschliste/shared";
import { Alert, Checkbox, EmptyState, PageHeader, Spinner, TextButton } from "../components/ui.tsx";
import { confirmRelease, purchasedWarning } from "../components/PurchasedToggle.tsx";
import { ViewWishCard } from "../components/ViewWishCard.tsx";
import { ApiError, guestApi } from "../lib/api.ts";
import { Icon, type IconName } from "../components/Icon.tsx";
import { isFirstLoad, isGone } from "../lib/query.ts";

/** Öffentliche Ansicht einer geteilten Wunschliste für Gäste ohne Konto */
export function SharePage() {
  const { token = "" } = useParams();
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const view = useQuery({ queryKey: ["share", token], queryFn: () => guestApi.view(token), retry: false });

  if (isFirstLoad(view)) return <Spinner />;
  if (isGone(view) || !view.data) {
    const msg = view.error instanceof ApiError && view.error.status === 403 ? view.error.message : "Dieser Link ist ungültig oder wurde zurückgezogen.";
    return (
      <Shell>
        <EmptyState icon="link" title="Link nicht gültig">
          {msg}
        </EmptyState>
      </Shell>
    );
  }

  const { profile, wishes, myReservations } = view.data;
  const shown = onlyAvailable ? wishes.filter((w) => w.reservation !== "reserved") : wishes;
  // "geändert" steht schon an der Karte; nur Wünsche, die nicht mehr in der Liste sind, hier extra zeigen
  const notices = myReservations.filter((r) => r.state !== "ok" && (r.state !== "changed" || !wishes.some((w) => w.id === r.wishId)));

  return (
    <Shell>
      <div className="space-y-4">
        <PageHeader
          title={`Wunschliste von ${profile.displayName}`}
          subtitle={
            <>
              Reserviere, was du schenken möchtest, damit nichts doppelt gekauft wird. {profile.displayName} sieht davon nichts.{" "}
              <Icon name="secret" className="ml-1" />
            </>
          }
        >
          <p className="mt-1 text-xs text-stone-500">
            Deine Reservierungen gehören zu diesem Link. Du siehst sie also auf jedem Gerät, auf dem du ihn öffnest. Gib den Link
            deshalb nicht weiter.
          </p>
        </PageHeader>

        {notices.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-semibold">Hinweise zu deinen Reservierungen</h2>
            {notices.map((r) => (
              <NoticeCard key={r.wishId} r={r} token={token} />
            ))}
          </section>
        )}

        {wishes.length > 0 && (
          <Checkbox
            className="text-sm text-stone-600"
            label="Bereits reservierte Wünsche ausblenden"
            checked={onlyAvailable}
            onChange={(e) => setOnlyAvailable(e.target.checked)}
          />
        )}

        {wishes.length === 0 ? (
          <EmptyState icon="empty">Hier stehen gerade keine Wünsche.</EmptyState>
        ) : (
          <ul className="space-y-3">
            {shown.map((w) => (
              <li key={w.id}>
                <GuestWishCard wish={w} token={token} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="border-b border-stone-200 bg-white pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl items-center gap-2 px-4 py-3 font-semibold">
          <img src="/favicon.svg" alt="" className="h-7 w-7" />
          {APP_NAME}
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
    </div>
  );
}

function GuestWishCard({ wish, token }: { wish: ViewWishDto; token: string }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["share", token] });
  const onError = async (e: Error) => {
    setError(e.message);
    await refresh();
  };
  const reserve = useMutation({ mutationFn: () => guestApi.reserve(token, wish.id), onSuccess: refresh, onError });
  const release = useMutation({ mutationFn: () => guestApi.release(token, wish.id), onSuccess: refresh, onError });
  const ack = useMutation({ mutationFn: () => guestApi.acknowledge(token, wish.id), onSuccess: refresh, onError });
  const purchase = useMutation({ mutationFn: (purchased: boolean) => guestApi.setPurchased(token, wish.id, purchased), onSuccess: refresh, onError });

  return (
    <ViewWishCard
      wish={wish}
      imageSrc={(id, size) => shareImageUrl(token, id, size)}
      error={error}
      busy={reserve.isPending || release.isPending || purchase.isPending}
      onReserve={() => reserve.mutate()}
      onRelease={() => release.mutate()}
      onAcknowledge={() => ack.mutate()}
      onPurchased={(v) => purchase.mutate(v)}
    />
  );
}

const noticeIcon: Record<Exclude<GuestReservationDto["state"], "ok">, IconName> = { changed: "edit", archived: "archive", deleted: "delete" };

const noticeText: Record<Exclude<GuestReservationDto["state"], "ok">, string> = {
  changed: "wurde seit deiner Reservierung geändert.",
  archived: "wurde archiviert, ist vielleicht schon erfüllt.",
  deleted: "wurde von der Liste entfernt.",
};

function NoticeCard({ r, token }: { r: GuestReservationDto; token: string }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["share", token] });
  const release = useMutation({ mutationFn: () => guestApi.release(token, r.wishId), onSuccess: refresh });
  const ack = useMutation({ mutationFn: () => guestApi.acknowledge(token, r.wishId), onSuccess: refresh });
  if (r.state === "ok") return null;
  return (
    <Alert kind="warning" icon={noticeIcon[r.state]}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <span>
          <b>{r.title}</b> {noticeText[r.state]}
          {r.purchasedAt && <b> {purchasedWarning}</b>}
        </span>
        {r.state === "changed" ? (
          <TextButton className="text-inherit! underline" onClick={() => ack.mutate()}>
            Gesehen
          </TextButton>
        ) : (
          <TextButton
            className="text-inherit! underline"
            onClick={async () => (r.state === "deleted" || (await confirmRelease(r.purchasedAt))) && release.mutate()}
          >
            {r.state === "deleted" ? "Entfernen" : "Reservierung aufheben"}
          </TextButton>
        )}
      </div>
    </Alert>
  );
}
