import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, ButtonLink, Card, EmptyState, IconButton, PageHeader, Spinner } from "../components/ui.tsx";
import { confirmDialog } from "../components/Dialog.tsx";
import { notificationsApi } from "../lib/api.ts";
import { isFirstLoad } from "../lib/query.ts";

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["notifications"], queryFn: notificationsApi.list });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["notifications"] });
  const read = useMutation({ mutationFn: notificationsApi.read, onSuccess: refresh });
  const readAll = useMutation({ mutationFn: notificationsApi.readAll, onSuccess: refresh });
  const remove = useMutation({ mutationFn: notificationsApi.remove, onSuccess: refresh });
  const removeAll = useMutation({ mutationFn: notificationsApi.removeAll, onSuccess: refresh });

  if (isFirstLoad(list)) return <Spinner />;
  const items = list.data?.items ?? [];

  return (
    <div className="space-y-4">
      <PageHeader
        title="Benachrichtigungen"
        actions={
          <>
            {(list.data?.unread ?? 0) > 0 && (
              <Button variant="secondary" icon="check" onClick={() => readAll.mutate()}>
                Alle gelesen
              </Button>
            )}
            {items.length > 0 && (
              <Button
                variant="dangerGhost"
                icon="delete"
                disabled={removeAll.isPending}
                onClick={async () =>
                  (await confirmDialog({ title: "Alle Benachrichtigungen löschen?", confirmLabel: "Alle löschen", danger: true })) &&
                  removeAll.mutate()
                }
              >
                Alle löschen
              </Button>
            )}
          </>
        }
      />
      {items.length === 0 ? (
        <EmptyState icon="bell">Keine Benachrichtigungen.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {items.map((n) => (
            <li key={n.id}>
              <Card className={n.read ? "opacity-70" : ""}>
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-2 size-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-brand-600"}`}
                    aria-label={n.read ? undefined : "ungelesen"}
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="font-semibold">{n.title}</h2>
                    <p className="mt-1 text-sm text-stone-600">{n.body}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      {new Date(n.createdAt).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })}
                    </p>
                  </div>
                  <IconButton
                    icon="delete"
                    label="Benachrichtigung löschen"
                    tone="danger"
                    className="-mt-1.5 -mr-1.5"
                    disabled={remove.isPending && remove.variables === n.id}
                    onClick={() => remove.mutate(n.id)}
                  />
                </div>
                {(n.linkPath || !n.read) && (
                  <div className="mt-3 flex flex-wrap justify-end gap-1.5 border-t border-stone-100 pt-3">
                    {!n.read && (
                      <Button variant="ghost" size="sm" icon="check" onClick={() => read.mutate(n.id)}>
                        Gelesen
                      </Button>
                    )}
                    {n.linkPath && (
                      <ButtonLink to={n.linkPath} variant="secondary" size="sm" onClick={() => !n.read && read.mutate(n.id)}>
                        {n.linkLabel ?? "Öffnen"}
                      </ButtonLink>
                    )}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
