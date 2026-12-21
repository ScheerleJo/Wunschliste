import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogFooter } from "../components/Dialog.tsx";
import { Alert, Button, Chip, Field, Spinner } from "../components/ui.tsx";
import { WishlistManager } from "../components/WishlistManager.tsx";
import { childrenApi } from "../lib/api.ts";
import { useMe } from "../lib/use-me.ts";
import { Icon } from "../components/Icon.tsx";

/** Eigene Wunschliste und die der Kinder, die ich verwalte (Umschalter oben) */
export function HomePage() {
  const { data: me } = useMe();
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  if (!me) return <Spinner />;

  const selected = me.managedProfiles.find((p) => p.id === params.get("profil"));
  const tabs = [{ id: null as string | null, label: "Meine Liste" }, ...me.managedProfiles.map((p) => ({ id: p.id, label: p.displayName }))];

  return (
    <div className="space-y-4">
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {tabs.map((t) => {
          const active = (selected?.id ?? null) === t.id;
          return (
            <Chip key={t.id ?? "me"} active={active} onClick={() => setParams(t.id ? { profil: t.id } : {})}>
              {t.id && <Icon name="child" />}
              {t.label}
            </Chip>
          );
        })}
        <Chip dashed onClick={() => setCreating(true)}>
          <Icon name="add" />
          Kinderprofil
        </Chip>
      </div>

      {selected ? (
        <>
          <Alert kind="warning" icon="child">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <span>Du verwaltest diese Liste für {selected.displayName}.</span>
              <span className="flex gap-4">
                <Link to={`/liste/${selected.id}`} className="font-medium underline-offset-2 hover:underline">
                  <Icon name="reserve" className="mr-1" />Was ist reserviert?
                </Link>
                <Link to={`/kinder/${selected.id}`} className="font-medium underline-offset-2 hover:underline">
                  <Icon name="settings" className="mr-1" />Einstellungen
                </Link>
              </span>
            </div>
          </Alert>
          <WishlistManager key={selected.id} profileId={selected.id} ownerName={selected.displayName} />
        </>
      ) : (
        <WishlistManager key="me" profileId={me.profile.id} />
      )}

      <CreateChildDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

function CreateChildDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Bitte gib einen Namen an");
    setBusy(true);
    try {
      const child = await childrenApi.create(name.trim());
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      onClose();
      setName("");
      navigate(`/kinder/${child.id}?neu=1`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Kinderprofil anlegen">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-stone-600">
          Für Kinder ohne eigenes Konto: Du pflegst die Wunschliste, bis du sie irgendwann an dein Kind übergibst. Den anderen Elternteil
          kannst du danach als zweiten Verwalter hinzufügen.
        </p>
        {error && <Alert>{error}</Alert>}
        <Field label="Name des Kindes" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button type="submit" disabled={busy}>
            Anlegen
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
