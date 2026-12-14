import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatPrice, type OwnWishDto, type WishInput } from "@wunschliste/shared";
import { wishesApi } from "../lib/api.ts";
import { confirmDialog, Dialog } from "./Dialog.tsx";
import { LinkChips } from "./LinkChips.tsx";
import { Alert, Badge, Button, Card, EmptyState, IconButton, PageHeader, Spinner, Tabs } from "./ui.tsx";
import { WishEditor, type ImageChanges } from "./WishEditor.tsx";
import { WishThumb } from "./WishThumb.tsx";
import { ShareDialog } from "./ShareDialog.tsx";
import { prepareImage } from "../lib/images.ts";

/**
 * Verwaltung einer Wunschliste (eigene oder später die eines Kindes).
 * Zeigt bewusst keinerlei Reservierungsstatus an.
 */
export function WishlistManager({ profileId, ownerName }: { profileId: string; ownerName?: string }) {
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [editing, setEditing] = useState<OwnWishDto | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const queryClient = useQueryClient();

  const active = useQuery({ queryKey: ["wishes", profileId, "active"], queryFn: () => wishesApi.list(profileId, "active") });
  const archived = useQuery({ queryKey: ["wishes", profileId, "archived"], queryFn: () => wishesApi.list(profileId, "archived") });
  const groups = useQuery({ queryKey: ["profile-groups", profileId], queryFn: () => wishesApi.groups(profileId) });
  const groupName = (id: string) => groups.data?.find((g) => g.id === id)?.name ?? "?";

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["wishes", profileId] });
  const onError = (e: Error) => setError(e.message);

  const [uploadInfo, setUploadInfo] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async ({ input, images }: { input: WishInput; images: ImageChanges }) => {
      const saved = editing === "new" || !editing ? await wishesApi.create(profileId, input) : await wishesApi.update(editing.id, input);
      // Nach dem Speichern: entfernte Bilder löschen, neue nacheinander hochladen
      for (const id of images.removedImageIds) await wishesApi.deleteImage(saved.id, id);
      const failed: string[] = [];
      for (const [i, file] of images.newFiles.entries()) {
        setUploadInfo(`Bild ${i + 1} von ${images.newFiles.length} wird hochgeladen …`);
        try {
          await wishesApi.uploadImage(saved.id, await prepareImage(file));
        } catch (e) {
          failed.push(`${file.name}: ${(e as Error).message}`);
        }
      }
      setUploadInfo(null);
      if (failed.length > 0) setError(`Gespeichert, aber nicht alle Bilder konnten hochgeladen werden. ${failed.join("; ")}`);
      return saved;
    },
    onSuccess: async () => {
      await invalidate();
      setEditing(null);
    },
    onError: (e) => {
      setUploadInfo(null);
      onError(e);
    },
  });
  const archive = useMutation({ mutationFn: wishesApi.archive, onSuccess: invalidate, onError });
  const restore = useMutation({ mutationFn: wishesApi.restore, onSuccess: invalidate, onError });
  const remove = useMutation({ mutationFn: wishesApi.remove, onSuccess: invalidate, onError });
  const reorder = useMutation({
    mutationFn: (ids: string[]) => wishesApi.reorder(profileId, ids),
    onMutate: (ids) => {
      // sofort umsortieren, nicht auf den Server warten
      queryClient.setQueryData<OwnWishDto[]>(["wishes", profileId, "active"], (old) =>
        old ? ids.map((id) => old.find((w) => w.id === id)!).filter(Boolean) : old,
      );
    },
    onSettled: invalidate,
    onError,
  });

  function move(index: number, delta: number) {
    const ids = active.data!.map((w) => w.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate(ids);
  }

  const wishes = tab === "active" ? active : archived;

  return (
    <div className="space-y-4">
      <PageHeader
        title={ownerName ? `Wunschliste von ${ownerName}` : "Meine Wunschliste"}
        actions={
          <>
            <Button variant="secondary" icon="share" onClick={() => setSharing(true)}>
              Teilen
            </Button>
            <Button icon="add" onClick={() => setEditing("new")}>
              Wunsch hinzufügen
            </Button>
          </>
        }
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "active", label: `Wünsche${active.data ? ` (${active.data.length})` : ""}` },
          { value: "archived", label: `Archiv${archived.data?.length ? ` (${archived.data.length})` : ""}` },
        ]}
      />

      {error && <Alert>{error}</Alert>}

      {wishes.isPending ? (
        <Spinner />
      ) : wishes.data?.length === 0 ? (
        tab === "active" ? (
          <EmptyState
            icon="gift"
            title="Noch keine Wünsche"
            action={
              <Button icon="add" onClick={() => setEditing("new")}>
                Ersten Wunsch hinzufügen
              </Button>
            }
          >
            Füge deinen ersten Wunsch hinzu, gerne mit Link zum Artikel.
          </EmptyState>
        ) : (
          <EmptyState>Das Archiv ist leer. Erfüllte Wünsche kannst du hierher verschieben, z. B. nach Weihnachten.</EmptyState>
        )
      ) : (
        <ul className="space-y-3">
          {wishes.data?.map((w, i) => (
            <li key={w.id}>
              <Card>
                <div className="flex gap-3">
                  <WishThumb images={w.images} title={w.title} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <h3 className="font-semibold break-words">{w.title}</h3>
                      {w.priceCents !== null && <span className="text-sm text-stone-600">ca. {formatPrice(w.priceCents)}</span>}
                    </div>
                    {w.description && <p className="mt-1 text-sm whitespace-pre-line text-stone-600">{w.description}</p>}
                    <LinkChips links={w.links} />
                    {!w.visibleInAllGroups && (
                      <div className="mt-2">
                        <Badge tone="warning" icon={w.groupIds.length === 0 ? "private" : "visibility"}>
                          {w.groupIds.length === 0 ? "Nur für dich sichtbar" : `Nur: ${w.groupIds.map(groupName).join(", ")}`}
                        </Badge>
                      </div>
                    )}
                  </div>
                  {tab === "active" && wishes.data!.length > 1 && (
                    <div className="-mt-1.5 -mr-2 flex shrink-0">
                      <IconButton icon="up" label="Nach oben" className="size-8!" disabled={i === 0} onClick={() => move(i, -1)} />
                      <IconButton icon="down" label="Nach unten" className="size-8!" disabled={i === wishes.data!.length - 1} onClick={() => move(i, 1)} />
                    </div>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-stone-100 pt-3">
                  {tab === "active" ? (
                    <>
                      <Button variant="ghost" size="sm" icon="edit" onClick={() => setEditing(w)}>
                        Bearbeiten
                      </Button>
                      <Button variant="ghost" size="sm" icon="archive" onClick={() => archive.mutate(w.id)}>
                        Archivieren
                      </Button>
                    </>
                  ) : (
                    <Button variant="ghost" size="sm" icon="restore" onClick={() => restore.mutate(w.id)}>
                      Wiederherstellen
                    </Button>
                  )}
                  <Button
                    variant="dangerGhost"
                    size="sm"
                    icon="delete"
                    onClick={async () =>
                      (await confirmDialog({
                        title: "Wunsch löschen?",
                        message: `„${w.title}“ wird endgültig gelöscht. Zum Aufheben für später gibt es „Archivieren“.`,
                        confirmLabel: "Löschen",
                        danger: true,
                      })) && remove.mutate(w.id)
                    }
                  >
                    Löschen
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <ShareDialog profileId={profileId} ownerName={ownerName} open={sharing} onClose={() => setSharing(false)} />

      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "Neuer Wunsch" : "Wunsch bearbeiten"}>
        {editing !== null && (
          <WishEditor
            key={editing === "new" ? "new" : editing.id}
            profileId={profileId}
            initial={editing === "new" ? undefined : editing}
            busy={save.isPending}
            busyText={uploadInfo}
            onSubmit={(input, images) => save.mutate({ input, images })}
            onCancel={() => setEditing(null)}
          />
        )}
      </Dialog>
    </div>
  );
}

