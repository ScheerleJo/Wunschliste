import { useState } from "react";
import { Link, Navigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatBirthday, formatBudget, type ViewWishDto } from "@wunschliste/shared";
import { ViewWishCard as WishCard } from "../components/ViewWishCard.tsx";
import { Alert, ButtonLink, Checkbox, EmptyState, PageHeader, Spinner } from "../components/ui.tsx";
import { eventsApi, reservationsApi } from "../lib/api.ts";
import { useMe } from "../lib/use-me.ts";
import { Icon } from "../components/Icon.tsx";
import { isFirstLoad, isGone } from "../lib/query.ts";

/** Wunschliste einer anderen Person aus Sicht der Schenkenden */
export function WishlistViewPage() {
  const { profileId = "" } = useParams();
  const { data: me } = useMe();
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  // Aufruf aus einem Event (?event=…): Budget anzeigen und teurere Wünsche markieren
  const [params] = useSearchParams();
  const eventId = params.get("event");
  const event = useQuery({ queryKey: ["event", eventId], queryFn: () => eventsApi.get(eventId!), enabled: !!eventId, retry: false });
  const budgetMax = event.data?.budgetMaxCents ?? null;
  const list = useQuery({
    queryKey: ["wishlist-view", profileId],
    queryFn: () => reservationsApi.view(profileId),
    retry: false,
    enabled: !!me && me.profile.id !== profileId,
  });

  // Die eigene Liste gibt es nur in der Besitzer-Sicht (ohne Reservierungen)
  if (me && me.profile.id === profileId) return <Navigate to="/liste" replace />;
  if (isFirstLoad(list)) return <Spinner />;
  if (isGone(list) || !list.data) {
    return (
      <EmptyState
        title="Liste nicht gefunden"
        action={
          <ButtonLink to="/gruppen" icon="back">
            Zu den Gruppen
          </ButtonLink>
        }
      >
        Diese Wunschliste gibt es nicht oder ihr seid in keiner gemeinsamen Gruppe.
      </EmptyState>
    );
  }

  const { profile, sharedGroups, wishes, myIdeaCount } = list.data;
  const shown = onlyAvailable ? wishes.filter((w) => w.reservation !== "reserved") : wishes;
  const availableCount = wishes.filter((w) => w.reservation === "available").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Wunschliste von ${profile.displayName}`}
        subtitle={
          <>
            Über {sharedGroups.map((g) => g.name).join(", ")} · {wishes.length} {wishes.length === 1 ? "Wunsch" : "Wünsche"},{" "}
            {availableCount} verfügbar
          </>
        }
      >
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {profile.birthday && (
            <span className="text-stone-600">
              <Icon name="birthday" className="mr-1 text-brand-700" />
              Geburtstag: {formatBirthday(profile.birthday)}
            </span>
          )}
          <Link to={`/konto?tab=ideen&person=${profile.id}`} className="font-medium text-brand-700 hover:underline" title="Nur du siehst deine Ideen">
            <Icon name="idea" className="mr-1" />
            Meine Ideen zu {profile.displayName}
            {myIdeaCount > 0 ? ` (${myIdeaCount})` : ""}
            <Icon name="private" className="ml-1.5 text-xs text-stone-400" label="nur für dich sichtbar" />
          </Link>
        </div>
      </PageHeader>

      {event.data && formatBudget(event.data.budgetMinCents, event.data.budgetMaxCents) && (
        <Alert kind="info" icon={event.data.type === "secret_santa" ? "secretSanta" : "gift"}>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span>
              {event.data.name}: Budget <b>{formatBudget(event.data.budgetMinCents, event.data.budgetMaxCents)}</b>
            </span>
            <Link to={`/events/${event.data.id}`} className="font-medium underline">
              Zum Event
            </Link>
          </div>
        </Alert>
      )}

      {profile.managed && (
        <Alert kind="info" icon="child">
          Diese Liste wird von den Eltern verwaltet. Eltern sehen hier, was reserviert ist, damit ihr euch abstimmen könnt.
        </Alert>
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
        <EmptyState icon="empty">{profile.displayName} hat noch keine Wünsche eingetragen.</EmptyState>
      ) : (
        <ul className="space-y-3">
          {shown.map((w) => (
            <li key={w.id}>
              <ViewWishCard wish={w} profileId={profileId} overBudget={budgetMax !== null && w.priceCents !== null && w.priceCents > budgetMax} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ViewWishCard({ wish, profileId, overBudget }: { wish: ViewWishDto; profileId: string; overBudget?: boolean }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["wishlist-view", profileId] }),
      queryClient.invalidateQueries({ queryKey: ["reservations"] }),
    ]);
  const onError = async (e: Error) => {
    setError(e.message);
    await refresh();
  };
  const reserve = useMutation({ mutationFn: () => reservationsApi.reserve(wish.id), onSuccess: refresh, onError });
  const release = useMutation({ mutationFn: () => reservationsApi.release(wish.id), onSuccess: refresh, onError });
  const ack = useMutation({ mutationFn: () => reservationsApi.acknowledge(wish.id), onSuccess: refresh, onError });
  const purchase = useMutation({ mutationFn: (purchased: boolean) => reservationsApi.setPurchased(wish.id, purchased), onSuccess: refresh, onError });

  return (
    <WishCard
      wish={wish}
      overBudget={overBudget}
      error={error}
      busy={reserve.isPending || release.isPending || purchase.isPending}
      onReserve={() => reserve.mutate()}
      onRelease={() => release.mutate()}
      onAcknowledge={() => ack.mutate()}
      onPurchased={(v) => purchase.mutate(v)}
    />
  );
}
