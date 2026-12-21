import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { APP_NAME, groupInputSchema, type GroupDetailDto, type GroupMemberDto, type InviteDto } from "@wunschliste/shared";
import { Alert, Avatar, Badge, Button, ButtonLink, Card, Checkbox, EmptyState, Field, IconButton, PageHeader, SectionTitle, Select, Spinner, SubTitle, TextArea } from "../components/ui.tsx";
import { confirmDialog } from "../components/Dialog.tsx";
import { ApiError, childrenApi, groupsApi, householdsApi } from "../lib/api.ts";
import { useMe } from "../lib/use-me.ts";
import { Icon } from "../components/Icon.tsx";
import { isFirstLoad, isGone } from "../lib/query.ts";

export function GroupDetailPage() {
  const { groupId = "" } = useParams();
  const group = useQuery({ queryKey: ["groups", groupId], queryFn: () => groupsApi.get(groupId), retry: false });

  if (isFirstLoad(group)) return <Spinner />;
  if (isGone(group) || !group.data) {
    return (
      <EmptyState
        title="Gruppe nicht gefunden"
        action={
          <ButtonLink to="/gruppen" icon="back">
            Zu meinen Gruppen
          </ButtonLink>
        }
      >
        Diese Gruppe gibt es nicht oder du bist kein Mitglied.
      </EmptyState>
    );
  }

  const g = group.data;
  const isAdmin = g.myRole === "admin";

  return (
    <div className="space-y-4">
      <GroupHeader group={g} />
      <MembersCard group={g} />
      <AddChildCard group={g} />
      <HouseholdsCard group={g} />
      <Link
        to={`/events?neu&gruppe=${g.id}`}
        className="flex items-center gap-3 rounded-2xl border border-dashed border-stone-300 px-4 py-3 text-sm font-medium text-stone-600 hover:border-stone-400 hover:text-stone-900 sm:px-5"
      >
        <Icon name="events" className="text-lg text-brand-700" />
        <span className="flex-1">Wichteln oder Fest für diese Gruppe planen</span>
        <Icon name="forward" className="text-stone-400" />
      </Link>
      {isAdmin && <InvitesCard groupId={g.id} />}
      <DangerZone group={g} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function useInvalidateGroup(groupId: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["groups", groupId] }),
      queryClient.invalidateQueries({ queryKey: ["groups"], exact: true }),
    ]);
}

function GroupHeader({ group }: { group: GroupDetailDto }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(group.description ?? "");
  const [error, setError] = useState<string | null>(null);
  const invalidate = useInvalidateGroup(group.id);
  const save = useMutation({
    mutationFn: (input: { name: string; description?: string | null }) => groupsApi.update(group.id, input),
    onSuccess: async () => {
      await invalidate();
      setEditing(false);
    },
    onError: (e) => setError(e.message),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = groupInputSchema.safeParse({ name, description });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    save.mutate(parsed.data);
  }

  if (editing) {
    return (
      <Card>
        <SectionTitle>Gruppe bearbeiten</SectionTitle>
        <form onSubmit={onSubmit} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <TextArea label="Beschreibung" value={description} onChange={(e) => setDescription(e.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={save.isPending}>
              Speichern
            </Button>
          </div>
        </form>
      </Card>
    );
  }

  return (
    <PageHeader
      back={{ to: "/gruppen", label: "Gruppen" }}
      title={group.name}
      subtitle={group.description}
      actions={
        group.myRole === "admin" && (
          <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>
            Bearbeiten
          </Button>
        )
      }
    />
  );
}

// ---------------------------------------------------------------------------

function MembersCard({ group }: { group: GroupDetailDto }) {
  const isAdmin = group.myRole === "admin";
  return (
    <Card flush>
      <h2 className="border-b border-stone-100 px-4 py-3.5 text-lg font-semibold sm:px-5">
        Mitglieder <span className="font-normal text-stone-500">({group.members.length})</span>
      </h2>
      <ul className="divide-y divide-stone-100">
        {group.members.map((m) => (
          <MemberRow key={m.profileId} groupId={group.id} member={m} canManage={isAdmin && !m.isMe} />
        ))}
      </ul>
    </Card>
  );
}

function MemberRow({ groupId, member, canManage }: { groupId: string; member: GroupMemberDto; canManage: boolean }) {
  const invalidate = useInvalidateGroup(groupId);
  const [error, setError] = useState<string | null>(null);
  const setRole = useMutation({
    mutationFn: (role: "admin" | "member") => groupsApi.setRole(groupId, member.profileId, role),
    onSuccess: invalidate,
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({
    mutationFn: () => groupsApi.removeMember(groupId, member.profileId),
    onSuccess: invalidate,
    onError: (e) => setError(e.message),
  });

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-start gap-3">
        <Avatar name={member.displayName} />
        <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
          <div className="flex min-h-9 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
            <Link to={member.isMe ? "/liste" : `/liste/${member.profileId}`} className="font-medium hover:underline">
              {member.displayName}
            </Link>
            {member.isMe && <Badge>Du</Badge>}
            {member.role === "admin" && <Badge tone="brand">Admin</Badge>}
            {member.managed && <Badge tone="warning">Kind</Badge>}
          </div>
          <div className="-ml-2.5 flex flex-wrap items-center gap-1 sm:ml-0">
            <ButtonLink to={member.isMe ? "/liste" : `/liste/${member.profileId}`} variant="brandGhost" size="sm" icon="gift">
              {member.isMe ? "Meine Liste" : "Wunschliste"}
            </ButtonLink>
            {member.managedByMe && (
              <ButtonLink to={`/liste?profil=${member.profileId}`} variant="ghost" size="sm" icon="edit">
                Verwalten
              </ButtonLink>
            )}
            {canManage && !member.managed && (
              <Button
                variant="ghost"
                size="sm"
                disabled={setRole.isPending}
                onClick={() => setRole.mutate(member.role === "admin" ? "member" : "admin")}
              >
                {member.role === "admin" ? "Admin entziehen" : "Zum Admin machen"}
              </Button>
            )}
            {canManage && (
              <Button
                variant="dangerGhost"
                size="sm"
                disabled={remove.isPending}
                onClick={async () =>
                  (await confirmDialog({
                    title: "Aus der Gruppe entfernen?",
                    message: `${member.displayName} sieht danach die Listen dieser Gruppe nicht mehr.`,
                    confirmLabel: "Entfernen",
                    danger: true,
                  })) && remove.mutate()
                }
              >
                Entfernen
              </Button>
            )}
          </div>
        </div>
      </div>
      {error && (
        <div className="mt-2">
          <Alert>{error}</Alert>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { day: "numeric", month: "long" });

function InvitesCard({ groupId }: { groupId: string }) {
  const queryClient = useQueryClient();
  const invites = useQuery({ queryKey: ["groups", groupId, "invites"], queryFn: () => groupsApi.invites(groupId) });
  const [days, setDays] = useState(14);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [mailSent, setMailSent] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["groups", groupId, "invites"] });
  const create = useMutation({
    mutationFn: (withEmail: boolean) =>
      groupsApi.createInvite(groupId, { expiresInDays: days, email: withEmail ? email.trim() : null }),
    onSuccess: async (inv) => {
      setError(null);
      if (inv.email) {
        setMailSent(inv.email);
        setEmail("");
      } else {
        setFresh(inv.id);
      }
      await refresh();
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Fehler beim Erstellen"),
  });
  const revoke = useMutation({ mutationFn: (id: string) => groupsApi.revokeInvite(groupId, id), onSuccess: refresh });

  return (
    <Card>
      <SectionTitle
        icon="mail"
        hint="Schicke einen Link (z. B. per WhatsApp) oder lade direkt per Mail ein. Wer noch kein Konto hat, kann sich über den Link registrieren."
      >
        Leute einladen
      </SectionTitle>

      <div className="space-y-4">
        {error && <Alert>{error}</Alert>}

        <div className="flex flex-wrap items-end gap-2">
          <Select label="Gültig für" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={1}>1 Tag</option>
            <option value={7}>7 Tage</option>
            <option value={14}>14 Tage</option>
            <option value={30}>30 Tage</option>
          </Select>
          <Button icon="link" onClick={() => create.mutate(false)} disabled={create.isPending}>
            Einladungslink erstellen
          </Button>
        </div>

        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMailSent(null);
            create.mutate(true);
          }}
        >
          <div className="min-w-56 flex-1">
            <Field label="Oder per Mail einladen" type="email" placeholder="oma@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <Button type="submit" variant="secondary" icon="mail" disabled={!email.trim() || create.isPending}>
            Einladen
          </Button>
        </form>
        {mailSent && <Alert kind="success">Einladung an {mailSent} verschickt.</Alert>}
      </div>

      {invites.data && invites.data.length > 0 && (
        <div className="mt-6">
          <SubTitle>Aktive Einladungen</SubTitle>
          <ul className="space-y-2">
            {invites.data.map((inv) => (
              <InviteRow key={inv.id} invite={inv} highlight={inv.id === fresh} onRevoke={() => revoke.mutate(inv.id)} />
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function InviteRow({ invite, highlight, onRevoke }: { invite: InviteDto; highlight: boolean; onRevoke: () => void }) {
  const [copied, setCopied] = useState(false);
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  async function copy() {
    await navigator.clipboard.writeText(invite.url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <li className={`rounded-xl border p-3 text-sm ${highlight ? "border-success-200 bg-success-50" : "border-stone-200"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 basis-40 truncate font-medium">{invite.email ? <><Icon name="mail" className="mr-1.5" />{invite.email}</> : <><Icon name="link" className="mr-1.5" />Einladungslink</>}</span>
        <div className="ml-auto flex flex-wrap gap-1.5">
        {!invite.email && (
          <>
            <Button variant="secondary" size="sm" icon={copied ? "check" : undefined} onClick={copy}>
              {copied ? "Kopiert" : "Kopieren"}
            </Button>
            {canShare && (
              <Button variant="secondary" size="sm" onClick={() => navigator.share({ title: `Einladung zu ${APP_NAME}`, url: invite.url }).catch(() => {})}>
                Teilen
              </Button>
            )}
          </>
        )}
        <Button
          variant="dangerGhost"
          size="sm"
          onClick={async () =>
            (await confirmDialog({
              title: "Einladung zurückziehen?",
              message: "Der Link funktioniert danach nicht mehr.",
              confirmLabel: "Zurückziehen",
              danger: true,
            })) && onRevoke()
          }
        >
          Zurückziehen
        </Button>
        </div>
      </div>
      {!invite.email && <code className="mt-2 block truncate text-xs text-stone-500">{invite.url}</code>}
      <p className="mt-1 text-xs text-stone-500">
        gültig bis {formatDate(invite.expiresAt)} · {invite.useCount}× verwendet
        {invite.maxUses !== null && ` von ${invite.maxUses}`} · erstellt von {invite.createdByName}
      </p>
    </li>
  );
}

// ---------------------------------------------------------------------------

function DangerZone({ group }: { group: GroupDetailDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const me = group.members.find((m) => m.isMe);
  const done = async () => {
    await queryClient.invalidateQueries({ queryKey: ["groups"] });
    navigate("/gruppen", { replace: true });
  };
  const leave = useMutation({
    mutationFn: () => groupsApi.removeMember(group.id, me!.profileId),
    onSuccess: done,
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({ mutationFn: () => groupsApi.remove(group.id), onSuccess: done, onError: (e) => setError(e.message) });

  return (
    <div className="space-y-2 pt-2">
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          icon="signOut"
          onClick={async () =>
            (await confirmDialog({
              title: "Gruppe verlassen?",
              message: `Du siehst die Listen in „${group.name}“ danach nicht mehr. Zurück geht es nur mit einer neuen Einladung.`,
              confirmLabel: "Verlassen",
              danger: true,
            })) && leave.mutate()
          }
          disabled={leave.isPending}
        >
          Gruppe verlassen
        </Button>
        {group.myRole === "admin" && (
          <Button
            variant="danger"
            icon="delete"
            onClick={async () =>
              (await confirmDialog({
                title: "Gruppe für alle löschen?",
                message: `„${group.name}“ wird für alle Mitglieder gelöscht. Die Wunschlisten der Mitglieder bleiben erhalten.`,
                confirmLabel: "Gruppe löschen",
                danger: true,
              })) && remove.mutate()
            }
            disabled={remove.isPending}
          >
            Gruppe löschen
          </Button>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Eigene Kinderprofile, die noch nicht in der Gruppe sind, mit einem Klick aufnehmen */
function AddChildCard({ group }: { group: GroupDetailDto }) {
  const { data: me } = useMe();
  const invalidate = useInvalidateGroup(group.id);
  const add = useMutation({ mutationFn: (profileId: string) => childrenApi.addGroup(profileId, group.id), onSuccess: invalidate });
  const missing = (me?.managedProfiles ?? []).filter((p) => !group.members.some((m) => m.profileId === p.id));
  if (missing.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-dashed border-stone-300 px-4 py-3 text-sm sm:px-5">
      <span className="text-stone-600">Deine Kinder aufnehmen:</span>
      {missing.map((p) => (
        <Button key={p.id} variant="secondary" size="sm" icon="add" disabled={add.isPending} onClick={() => add.mutate(p.id)}>
          <Icon name="child" /> {p.displayName}
        </Button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Haushalte: wer zusammengehört, zieht sich beim Wichteln nicht gegenseitig */
function HouseholdsCard({ group }: { group: GroupDetailDto }) {
  const queryClient = useQueryClient();
  const households = useQuery({ queryKey: ["households", group.id], queryFn: () => householdsApi.list(group.id) });
  const [editing, setEditing] = useState<{ id?: string; name: string; ids: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = group.myRole === "admin";
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["households", group.id] });
  const save = useMutation({
    mutationFn: (h: { id?: string; name: string; ids: string[] }) =>
      h.id ? householdsApi.update(h.id, h.name, h.ids) : householdsApi.create(group.id, h.name, h.ids),
    onSuccess: async () => {
      setEditing(null);
      setError(null);
      await refresh();
    },
    onError: (e) => setError(e.message),
  });
  const remove = useMutation({ mutationFn: householdsApi.remove, onSuccess: refresh });

  if (!isAdmin && !households.data?.length) return null;
  const inOther = (profileId: string) => households.data?.some((h) => h.id !== editing?.id && h.members.some((m) => m.profileId === profileId));

  return (
    <Card>
      <SectionTitle
        icon="household"
        hint="Wer in einem Haushalt lebt (z. B. Paare), zieht sich beim Wichteln nicht gegenseitig."
        action={
          isAdmin &&
          !editing && (
            <Button variant="secondary" size="sm" icon="add" onClick={() => setEditing({ name: "", ids: [] })}>
              Haushalt
            </Button>
          )
        }
      >
        Haushalte
      </SectionTitle>
      <ul className="space-y-2">
        {households.data?.map((h) => (
          <li key={h.id} className="flex items-center gap-2 rounded-xl border border-stone-200 py-1.5 pr-1.5 pl-3 text-sm">
            <span className="min-w-0 flex-1 py-1">
              <span className="font-medium">{h.name}:</span> <span className="text-stone-600">{h.members.map((m) => m.displayName).join(", ")}</span>
            </span>
            {isAdmin && (
              <span className="flex shrink-0">
                <IconButton icon="edit" label="Bearbeiten" onClick={() => setEditing({ id: h.id, name: h.name, ids: h.members.map((m) => m.profileId) })} />
                <IconButton
                  icon="delete"
                  label="Löschen"
                  tone="danger"
                  onClick={async () =>
                    (await confirmDialog({ title: "Haushalt löschen?", message: `„${h.name}“ wird gelöscht.`, confirmLabel: "Löschen", danger: true })) &&
                    remove.mutate(h.id)
                  }
                />
              </span>
            )}
          </li>
        ))}
      </ul>
      {editing && (
        <form
          className="mt-3 space-y-3 rounded-xl bg-stone-50 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(editing);
          }}
        >
          {error && <Alert>{error}</Alert>}
          <Field label="Name" placeholder="z. B. Josia & Anna" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
          <div className="grid gap-1.5 sm:grid-cols-2">
            {group.members.map((m) => (
              <Checkbox
                key={m.profileId}
                label={m.displayName}
                className={inOther(m.profileId) ? "text-stone-400" : ""}
                disabled={inOther(m.profileId)}
                checked={editing.ids.includes(m.profileId)}
                onChange={(e) =>
                  setEditing({ ...editing, ids: e.target.checked ? [...editing.ids, m.profileId] : editing.ids.filter((id) => id !== m.profileId) })
                }
              />
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Abbrechen
            </Button>
            <Button type="submit" disabled={save.isPending || editing.ids.length < 2 || !editing.name.trim()}>
              Speichern
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
