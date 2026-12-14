import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Badge, Button, ButtonLink, Card, EmptyState, Field, PageHeader, SectionTitle, Select, Spinner, TextButton } from "../components/ui.tsx";
import { confirmDialog } from "../components/Dialog.tsx";
import { childrenApi, groupsApi } from "../lib/api.ts";
import { BirthdayEditor } from "../components/BirthdayEditor.tsx";
import type { BirthdayDto } from "@wunschliste/shared";
import { isFirstLoad, isGone } from "../lib/query.ts";

export function ChildSettingsPage() {
  const { profileId = "" } = useParams();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const child = useQuery({ queryKey: ["child", profileId], queryFn: () => childrenApi.get(profileId), retry: false });
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["child", profileId] }),
      queryClient.invalidateQueries({ queryKey: ["me"] }),
      queryClient.invalidateQueries({ queryKey: ["groups"] }),
      queryClient.invalidateQueries({ queryKey: ["profile-groups", profileId] }),
    ]);
  const onError = (e: Error) => setError(e.message);
  const remove = useMutation({
    mutationFn: () => childrenApi.remove(profileId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["me"] });
      navigate("/liste", { replace: true });
    },
    onError,
  });

  if (isFirstLoad(child)) return <Spinner />;
  if (isGone(child) || !child.data) {
    return (
      <EmptyState
        title="Kinderprofil nicht gefunden"
        action={
          <ButtonLink to="/liste" icon="back">
            Zur Wunschliste
          </ButtonLink>
        }
      >
        Dieses Kinderprofil gibt es nicht (mehr) oder du verwaltest es nicht.
      </EmptyState>
    );
  }
  const c = child.data;

  return (
    <div className="space-y-4">
      <PageHeader back={{ to: `/liste?profil=${c.id}`, label: `Wunschliste von ${c.displayName}` }} icon="child" title={`Kinderprofil: ${c.displayName}`} />
      {params.get("neu") && c.groups.length === 0 && (
        <Alert kind="success">
          Profil angelegt! Nimm {c.displayName} jetzt in eine Gruppe auf, damit die Familie die Wunschliste sieht.
        </Alert>
      )}
      {error && <Alert>{error}</Alert>}

      <NameCard id={c.id} name={c.displayName} onSaved={refresh} onError={onError} />
      <BirthdayCard id={c.id} name={c.displayName} birthday={c.birthday} onSaved={refresh} />
      <GroupsCard id={c.id} name={c.displayName} groups={c.groups} onChange={refresh} onError={onError} />
      <GuardiansCard id={c.id} guardians={c.guardians} onChange={refresh} onError={onError} />
      <HandoverCard id={c.id} name={c.displayName} pending={c.pendingHandover} onChange={refresh} onError={onError} />

      <div className="pt-2">
        <Button
          variant="danger"
          icon="delete"
          disabled={remove.isPending}
          onClick={async () =>
            (await confirmDialog({
              title: "Kinderprofil löschen?",
              message: `„${c.displayName}“ wird mit der ganzen Wunschliste gelöscht. Das lässt sich nicht rückgängig machen.`,
              confirmLabel: "Löschen",
              danger: true,
            })) && remove.mutate()
          }
        >
          Kinderprofil löschen
        </Button>
      </div>
    </div>
  );
}

type CardProps = { id: string; onError: (e: Error) => void };

function NameCard({ id, name, onSaved, onError }: CardProps & { name: string; onSaved: () => void }) {
  const [value, setValue] = useState(name);
  const save = useMutation({ mutationFn: () => childrenApi.rename(id, value.trim()), onSuccess: onSaved, onError });
  return (
    <Card>
      <SectionTitle icon="account">Name</SectionTitle>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) save.mutate();
        }}
      >
        <div className="min-w-48 flex-1">
          <Field aria-label="Name" value={value} onChange={(e) => setValue(e.target.value)} />
        </div>
        <Button type="submit" variant="secondary" disabled={value.trim() === name || !value.trim()}>
          Speichern
        </Button>
      </form>
    </Card>
  );
}

function BirthdayCard({ id, name, birthday, onSaved }: { id: string; name: string; birthday: BirthdayDto | null; onSaved: () => Promise<unknown> }) {
  const save = useMutation({ mutationFn: (b: BirthdayDto | null) => childrenApi.setBirthday(id, name, b) });
  return (
    <Card>
      <SectionTitle
        icon="birthday"
        hint={`Die Gruppen sehen den Geburtstag auf der Liste und bekommen kurz vorher einen Hinweis. Du wirst ein paar Wochen vorher erinnert, die Liste von ${name} zu füllen.`}
      >
        Geburtstag
      </SectionTitle>
      <BirthdayEditor
        value={birthday}
        pending={save.isPending}
        error={save.error?.message}
        onSave={(b, done) => save.mutate(b, { onSuccess: async () => (await onSaved(), done()) })}
      />
    </Card>
  );
}

function GroupsCard({ id, name, groups, onChange, onError }: CardProps & { name: string; groups: { id: string; name: string }[]; onChange: () => void }) {
  const myGroups = useQuery({ queryKey: ["groups"], queryFn: groupsApi.list });
  const [selected, setSelected] = useState("");
  const add = useMutation({ mutationFn: (groupId: string) => childrenApi.addGroup(id, groupId), onSuccess: () => { setSelected(""); return onChange(); }, onError });
  const remove = useMutation({ mutationFn: (groupId: string) => childrenApi.removeGroup(id, groupId), onSuccess: onChange, onError });
  const available = (myGroups.data ?? []).filter((g) => !groups.some((x) => x.id === g.id));

  return (
    <Card>
      <SectionTitle icon="groups" hint={`In diesen Gruppen ist die Wunschliste von ${name} sichtbar.`}>
        Gruppen
      </SectionTitle>
      <ul className="space-y-2">
        {groups.length === 0 && <li className="text-sm text-stone-500">Noch in keiner Gruppe.</li>}
        {groups.map((g) => (
          <li key={g.id} className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 py-1.5 pr-1.5 pl-3 text-sm">
            <Link to={`/gruppen/${g.id}`} className="font-medium hover:underline">
              {g.name}
            </Link>
            <Button
              variant="dangerGhost"
              size="sm"
              onClick={async () =>
                (await confirmDialog({
                  title: "Aus der Gruppe entfernen?",
                  message: `Die Liste von ${name} ist danach in „${g.name}“ nicht mehr sichtbar.`,
                  confirmLabel: "Entfernen",
                  danger: true,
                })) && remove.mutate(g.id)
              }
            >
              Entfernen
            </Button>
          </li>
        ))}
      </ul>
      {available.length > 0 && (
        <div className="mt-3 flex gap-2">
          <Select wrapperClassName="flex-1" aria-label="Gruppe" value={selected} onChange={(e) => setSelected(e.target.value)}>
            <option value="">Gruppe wählen …</option>
            {available.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </Select>
          <Button variant="secondary" icon="add" onClick={() => selected && add.mutate(selected)} disabled={!selected || add.isPending}>
            Aufnehmen
          </Button>
        </div>
      )}
    </Card>
  );
}

function GuardiansCard({
  id,
  guardians,
  onChange,
  onError,
}: CardProps & { guardians: { userId: string; name: string; isMe: boolean }[]; onChange: () => void }) {
  const candidates = useQuery({ queryKey: ["child", id, "candidates"], queryFn: () => childrenApi.candidates(id) });
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState("");
  const after = async () => {
    setSelected("");
    await queryClient.invalidateQueries({ queryKey: ["child", id, "candidates"] });
    await onChange();
  };
  const add = useMutation({ mutationFn: (userId: string) => childrenApi.addGuardian(id, userId), onSuccess: after, onError });
  const navigate = useNavigate();
  const remove = useMutation({
    mutationFn: (userId: string) => childrenApi.removeGuardian(id, userId),
    onSuccess: async (_, userId) => {
      if (guardians.find((g) => g.userId === userId)?.isMe) {
        await onChange();
        navigate("/liste", { replace: true });
      } else await after();
    },
    onError,
  });

  return (
    <Card>
      <SectionTitle icon="settings" hint="Diese Personen können Wünsche anlegen, bearbeiten und sehen, was reserviert ist.">
        Wer verwaltet die Liste?
      </SectionTitle>
      <ul className="space-y-2">
        {guardians.map((g) => (
          <li key={g.userId} className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-stone-200 py-1.5 pr-1.5 pl-3 text-sm">
            <span className="flex items-center gap-2 font-medium">
              {g.name} {g.isMe && <Badge>Du</Badge>}
            </span>
            {guardians.length > 1 && (
              <Button
                variant="dangerGhost"
                size="sm"
                onClick={async () =>
                  (await confirmDialog({
                    title: g.isMe ? "Verwaltung abgeben?" : "Verwalter entfernen?",
                    message: g.isMe ? "Du kannst die Liste danach nicht mehr bearbeiten." : `${g.name} kann die Liste danach nicht mehr bearbeiten.`,
                    confirmLabel: g.isMe ? "Abgeben" : "Entfernen",
                    danger: true,
                  })) && remove.mutate(g.userId)
                }
              >
                {g.isMe ? "Abgeben" : "Entfernen"}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {candidates.data && candidates.data.length > 0 && (
        <div className="mt-3 flex gap-2">
          <Select wrapperClassName="flex-1" aria-label="Person" value={selected} onChange={(e) => setSelected(e.target.value)}>
            <option value="">Person wählen …</option>
            {candidates.data.map((p) => (
              <option key={p.userId} value={p.userId}>
                {p.name}
              </option>
            ))}
          </Select>
          <Button variant="secondary" icon="add" onClick={() => selected && add.mutate(selected)} disabled={!selected || add.isPending}>
            Hinzufügen
          </Button>
        </div>
      )}
    </Card>
  );
}

function HandoverCard({
  id,
  name,
  pending,
  onChange,
  onError,
}: CardProps & { name: string; pending: { email: string; expiresAt: string } | null; onChange: () => void }) {
  const [email, setEmail] = useState("");
  const start = useMutation({ mutationFn: () => childrenApi.startHandover(id, email.trim()), onSuccess: () => { setEmail(""); return onChange(); }, onError });
  const cancel = useMutation({ mutationFn: () => childrenApi.cancelHandover(id), onSuccess: onChange, onError });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (
      email.trim() &&
      (await confirmDialog({
        title: "Übergabelink schicken?",
        message: `Der Link geht an ${email.trim()}. Sobald ${name} die Liste übernimmt, kannst du sie nicht mehr verwalten.`,
        confirmLabel: "Schicken",
      }))
    ) {
      start.mutate();
    }
  }

  return (
    <Card>
      <SectionTitle
        icon="forward"
        hint={`Ist ${name} alt genug für ein eigenes Konto? Dann schick einen Übergabelink. Wünsche, Bilder und Gruppen bleiben erhalten. Danach verwaltet ${name} die Liste selbst und sieht, wie alle Wünschenden, keine Reservierungen.`}
      >
        An {name} übergeben
      </SectionTitle>
      {pending ? (
        <Alert kind="warning" icon="mail">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span>
              Übergabelink an <b>{pending.email}</b> verschickt, gültig bis {new Date(pending.expiresAt).toLocaleDateString("de-DE")}.
            </span>
            <TextButton className="text-inherit! underline" onClick={() => cancel.mutate()}>
              Zurückziehen
            </TextButton>
          </div>
        </Alert>
      ) : (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
          <div className="min-w-56 flex-1">
            <Field label={`E-Mail-Adresse von ${name}`} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" icon="mail" disabled={!email.trim() || start.isPending}>
            Übergabelink schicken
          </Button>
        </form>
      )}
    </Card>
  );
}
