import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatBudget, type EventAssignmentDto, type EventDetailDto, type EventInput } from "@wunschliste/shared";
import { confirmDialog, Dialog, promptDialog } from "../components/Dialog.tsx";
import { EventForm, WichtelChoice } from "../components/EventForm.tsx";
import { Alert, Avatar, Badge, Button, ButtonLink, Card, Checkbox, EmptyState, IconButton, PageHeader, SectionTitle, Select, Spinner, SubTitle } from "../components/ui.tsx";
import { eventsApi, groupsApi, householdsApi } from "../lib/api.ts";
import { formatDate } from "./EventsPage.tsx";
import { Icon } from "../components/Icon.tsx";
import { isFirstLoad, isGone } from "../lib/query.ts";

export function EventDetailPage() {
  const { eventId = "" } = useParams();
  const ev = useQuery({ queryKey: ["event", eventId], queryFn: () => eventsApi.get(eventId), retry: false });
  const [editing, setEditing] = useState(false);
  const queryClient = useQueryClient();

  if (isFirstLoad(ev)) return <Spinner />;
  if (isGone(ev) || !ev.data) {
    return (
      <EmptyState
        title="Event nicht gefunden"
        action={
          <ButtonLink to="/events" icon="back">
            Zu den Events
          </ButtonLink>
        }
      >
        Dieses Event gibt es nicht oder du bist nicht in der Gruppe.
      </EmptyState>
    );
  }
  const e = ev.data;
  const budget = formatBudget(e.budgetMinCents, e.budgetMaxCents);
  const isSanta = e.type === "secret_santa";

  return (
    <div className="space-y-4">
      <PageHeader
        back={{ to: "/events", label: "Events" }}
        icon={isSanta ? "secretSanta" : "gift"}
        title={e.name}
        subtitle={
          <>
            <Link to={`/gruppen/${e.groupId}`} className="hover:underline">
              {e.groupName}
            </Link>
            {e.date && ` · ${formatDate(e.date)}`}
            {e.createdByName && <span className="text-stone-500"> · organisiert von {e.createdByName}</span>}
          </>
        }
        actions={
          e.canManage && (
            <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>
              Bearbeiten
            </Button>
          )
        }
      >
        <div className="mt-2 flex flex-wrap gap-2">
          <Badge tone="brand">{isSanta ? "Wichteln" : "Freies Schenken"}</Badge>
          {budget && <Badge icon="budget">Budget {budget}</Badge>}
        </div>
      </PageHeader>
      {e.description && <p className="whitespace-pre-line text-stone-700">{e.description}</p>}

      {e.reveals.length > 0 && (
        <Alert kind="warning" icon="reveal">
          <p className="font-medium">Die Auslosung wurde von einem Organisator eingesehen:</p>
          <ul className="mt-1 list-disc pl-5">
            {e.reveals.map((r, i) => (
              <li key={i}>
                {new Date(r.at).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" })} von {r.byName ?? "?"}
                {r.reason && `: „${r.reason}“`}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {isSanta ? <MyAssignments event={e} /> : <EveryoneList event={e} />}
      {isSanta && <Participants event={e} />}
      {e.canManage && <Organizer event={e} />}

      <Dialog open={editing} onClose={() => setEditing(false)} title="Event bearbeiten">
        <EditEvent event={e} onDone={async () => {
          await queryClient.invalidateQueries({ queryKey: ["event", e.id] });
          await queryClient.invalidateQueries({ queryKey: ["events"] });
          setEditing(false);
        }} onCancel={() => setEditing(false)} />
      </Dialog>
    </div>
  );
}

function EditEvent({ event, onDone, onCancel }: { event: EventDetailDto; onDone: () => void; onCancel: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({ mutationFn: (input: EventInput) => eventsApi.update(event.id, input), onSuccess: onDone, onError: (e) => setError(e.message) });
  return (
    <>
      {error && <Alert className="mb-4">{error}</Alert>}
      <EventForm initial={event} busy={save.isPending} onSubmit={(_, input) => save.mutate(input)} onCancel={onCancel} />
    </>
  );
}

// ---------------------------------------------------------------------------

/** "Du beschenkst …" für mich und meine Kinder */
function MyAssignments({ event }: { event: EventDetailDto }) {
  if (event.status === "draft") {
    return (
      <EmptyState icon="gift" title="Noch nicht ausgelost">
        {event.participating
          ? "Sobald ausgelost ist, siehst du hier, wen du beschenkst. Niemand sonst sieht es, auch der Organisator nicht."
          : "Du nimmst an diesem Wichteln nicht teil."}
      </EmptyState>
    );
  }
  if (event.myAssignments.length === 0) {
    return (
      <EmptyState>Du nimmst an diesem Wichteln nicht teil.</EmptyState>
    );
  }
  return (
    <div className="space-y-3">
      {event.myAssignments.map((a) => (
        <AssignmentCard key={a.giver.profileId} a={a} eventId={event.id} self={!event.participants.find((p) => p.profileId === a.giver.profileId)?.managed} />
      ))}
    </div>
  );
}

function AssignmentCard({ a, eventId, self }: { a: EventAssignmentDto; eventId: string; self: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <Card className="border-brand-200! bg-gradient-to-br from-brand-50 to-white">
      <p className="text-sm text-stone-600">{self ? "Du beschenkst" : `${a.giver.displayName} beschenkt`}</p>
      {shown ? (
        <>
          <p className="mt-1 text-3xl font-semibold text-brand-800">{a.receiver.displayName}</p>
          <ButtonLink to={`/liste/${a.receiver.profileId}?event=${eventId}`} variant="primary" icon="gift" className="mt-4">
            Wunschliste von {a.receiver.displayName}
          </ButtonLink>
          <p className="mt-3 text-xs text-stone-500">Psst, nicht verraten! <Icon name="secret" className="ml-1" /></p>
        </>
      ) : (
        <Button variant="secondary" icon="gift" className="mt-3" onClick={() => setShown(true)}>
          Aufdecken
        </Button>
      )}
    </Card>
  );
}

/** Standard-Event: alle Teilnehmenden mit Link zur Wunschliste */
function EveryoneList({ event }: { event: EventDetailDto }) {
  return (
    <Card flush>
      <h2 className="border-b border-stone-100 px-4 py-3.5 text-lg font-semibold sm:px-5">
        Wunschlisten <span className="font-normal text-stone-500">({event.participants.length})</span>
      </h2>
      <ul className="divide-y divide-stone-100">
        {event.participants.map((p) => (
          <li key={p.profileId}>
            <Link to={`/liste/${p.profileId}?event=${event.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-stone-50 sm:px-5">
              <Avatar name={p.displayName} />
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 font-medium">
                {p.displayName} {p.managed && <Badge tone="warning">Kind</Badge>}
              </span>
              <span className="shrink-0 text-sm font-medium text-brand-700">Wunschliste <Icon name="forward" className="ml-1" /></span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Participants({ event }: { event: EventDetailDto }) {
  return (
    <Card>
      <SectionTitle>
        Teilnehmende <span className="font-normal text-stone-500">({event.participants.length})</span>
      </SectionTitle>
      <div className="flex flex-wrap gap-2">
        {event.participants.map((p) => (
          <Badge key={p.profileId} icon={p.managed ? "child" : undefined}>
            {p.displayName}
          </Badge>
        ))}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function Organizer({ event }: { event: EventDetailDto }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<EventAssignmentDto[] | null>(null);
  const group = useQuery({ queryKey: ["groups", event.groupId], queryFn: () => groupsApi.get(event.groupId) });
  const households = useQuery({ queryKey: ["households", event.groupId], queryFn: () => householdsApi.list(event.groupId) });
  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: ["event", event.id] }), queryClient.invalidateQueries({ queryKey: ["events"] })]);
  const onError = (e: Error) => {
    setInfo(null);
    setError(e.message);
  };
  const ok = (msg?: string) => async () => {
    setError(null);
    setInfo(msg ?? null);
    await refresh();
  };

  const setParticipants = useMutation({ mutationFn: (ids: string[]) => eventsApi.setParticipants(event.id, ids), onSuccess: ok(), onError });
  const setExclusions = useMutation({ mutationFn: (pairs: { a: string; b: string }[]) => eventsApi.setExclusions(event.id, pairs), onSuccess: ok(), onError });
  const drawIt = useMutation({
    mutationFn: () => eventsApi.draw(event.id),
    onSuccess: async (r) => {
      setRevealed(null);
      await ok(
        r.previousYearIgnored
          ? "Ausgelost! Hinweis: Die Paarungen vom letzten Mal ließen sich diesmal nicht vermeiden."
          : "Ausgelost! Alle Teilnehmenden sehen jetzt, wen sie beschenken.",
      )();
    },
    onError,
  });
  const setType = useMutation({
    mutationFn: (type: EventInput["type"]) => eventsApi.setType(event.id, type),
    onSuccess: async (_, type) => {
      setRevealed(null);
      await ok(type === "secret_santa" ? "Wichteln aktiviert. Prüfe Teilnehmende und Ausschlüsse und lose dann aus." : "Wichteln ausgeschaltet. Jede(r) schenkt frei, wem er oder sie möchte.")();
    },
    onError,
  });
  const reset = useMutation({ mutationFn: () => eventsApi.reset(event.id), onSuccess: ok("Auslosung zurückgesetzt."), onError });
  const reveal = useMutation({ mutationFn: (reason: string) => eventsApi.reveal(event.id, reason), onSuccess: async (r) => { setRevealed(r); await refresh(); }, onError });
  const remove = useMutation({
    mutationFn: () => eventsApi.remove(event.id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["events"] });
      navigate("/events", { replace: true });
    },
    onError,
  });

  const draft = event.status === "draft";
  const isSanta = event.type === "secret_santa";
  const members = group.data?.members ?? [];
  const participantIds = new Set(event.participants.map((p) => p.profileId));
  const nameOf = (id: string) => members.find((m) => m.profileId === id)?.displayName ?? event.participants.find((p) => p.profileId === id)?.displayName ?? "?";

  return (
    <Card className="border-dashed! border-stone-300!">
      <SectionTitle icon="settings" hint="Nur für Organisator und Gruppen-Admins sichtbar.">
        Organisation
      </SectionTitle>
      {(error || info) && (
        <div className="space-y-2">
          {error && <Alert>{error}</Alert>}
          {info && <Alert kind="success">{info}</Alert>}
        </div>
      )}

      {/* Art: wird gewichtelt? */}
      <section className="mt-4">
        <SubTitle>Wird gewichtelt?</SubTitle>
        <WichtelChoice
          value={event.type}
          disabled={setType.isPending}
          onChange={async (type) => {
            if (type === event.type) return;
            if (
              type === "standard" &&
              event.status !== "draft" &&
              !(await confirmDialog({
                title: "Wichteln ausschalten?",
                message: "Die bisherige Auslosung wird verworfen.",
                confirmLabel: "Ausschalten",
                danger: true,
              }))
            )
              return;
            setType.mutate(type);
          }}
        />
      </section>

      {/* Teilnehmende */}
      <section className="mt-4">
        <SubTitle className="mb-0!">Wer macht mit?</SubTitle>
        {!draft && <p className="text-xs text-stone-500">Zum Ändern die Auslosung erst zurücksetzen.</p>}
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {members.map((m) => (
            <Checkbox
              key={m.profileId}
              label={
                <>
                  {m.displayName} {m.managed && <Badge tone="warning">Kind</Badge>}
                </>
              }
              disabled={!draft || setParticipants.isPending}
              checked={participantIds.has(m.profileId)}
              onChange={(ev) =>
                setParticipants.mutate(
                  ev.target.checked ? [...participantIds, m.profileId] : [...participantIds].filter((id) => id !== m.profileId),
                )
              }
            />
          ))}
        </div>
      </section>

      {isSanta && (
        <section className="mt-5">
          <SubTitle className="mb-0!">Wer darf sich nicht ziehen?</SubTitle>
          <p className="text-xs text-stone-500">
            Haushalte gelten automatisch (
            <Link to={`/gruppen/${event.groupId}`} className="underline">
              in der Gruppe verwalten
            </Link>
            ). Zusätzlich wird vermieden, dass jemand dieselbe Person wie beim letzten Wichteln zieht.
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {households.data?.map((h) => (
              <li key={h.id} className="rounded-xl bg-stone-50 px-3 py-2">
                <Icon name="household" className="mr-1.5 text-stone-500" />{h.name}: {h.members.map((m) => m.displayName).join(", ")}
              </li>
            ))}
            {event.manualExclusions.map((x, i) => (
              <li key={i} className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 py-1 pr-1 pl-3">
                <span>
                  <Icon name="exclude" className="mr-1.5 text-stone-500" />{nameOf(x.a)} <Icon name="pair" className="mx-1 text-stone-400" /> {nameOf(x.b)}
                </span>
                {draft && (
                  <IconButton
                    icon="close"
                    label="Ausschluss entfernen"
                    tone="danger"
                    onClick={() => setExclusions.mutate(event.manualExclusions.filter((_, j) => j !== i))}
                  />
                )}
              </li>
            ))}
          </ul>
          {draft && <AddExclusion event={event} onAdd={(a, b) => setExclusions.mutate([...event.manualExclusions, { a, b }])} />}
        </section>
      )}

      {/* Aktionen */}
      <section className="mt-5 flex flex-wrap gap-2 border-t border-stone-100 pt-4">
        {isSanta && draft && (
          <Button icon="draw" onClick={() => drawIt.mutate()} disabled={drawIt.isPending}>
            Jetzt auslosen
          </Button>
        )}
        {isSanta && !draft && (
          <>
            <Button
              variant="secondary"
              icon="draw"
              onClick={async () =>
                (await confirmDialog({
                  title: "Neu auslosen?",
                  message: "Alle bekommen eine neue Zuordnung. Bitte allen Bescheid sagen!",
                  confirmLabel: "Neu auslosen",
                })) && drawIt.mutate()
              }
              disabled={drawIt.isPending}
            >
              Neu auslosen
            </Button>
            <Button
              variant="secondary"
              icon="restore"
              onClick={async () =>
                (await confirmDialog({
                  title: "Auslosung zurücksetzen?",
                  message: "Die Auslosung wird verworfen, damit du Teilnehmende oder Ausschlüsse ändern kannst.",
                  confirmLabel: "Zurücksetzen",
                  danger: true,
                })) && reset.mutate()
              }
            >
              Zurücksetzen
            </Button>
            <Button
              variant="ghost"
              icon="reveal"
              onClick={async () => {
                const reason = await promptDialog({
                  title: "Notfall-Einsicht",
                  message: "Du siehst danach, wer wen beschenkt. Das wird protokolliert und allen Teilnehmenden angezeigt.",
                  label: "Grund",
                  placeholder: "z. B. Oma hat ihren Zettel verloren",
                  confirmLabel: "Einsehen",
                  danger: true,
                });
                if (reason?.trim()) reveal.mutate(reason.trim());
              }}
            >
              Notfall-Einsicht
            </Button>
          </>
        )}
        <Button
          variant="dangerGhost"
          icon="delete"
          className="sm:ml-auto"
          onClick={async () =>
            (await confirmDialog({ title: "Event löschen?", message: `„${event.name}“ wird für alle gelöscht.`, confirmLabel: "Löschen", danger: true })) &&
            remove.mutate()
          }
        >
          Event löschen
        </Button>
      </section>

      {revealed && (
        <Alert kind="warning" icon="reveal" className="mt-4">
          <p className="mb-2 font-medium">Komplette Zuordnung (wird nicht gespeichert, nur jetzt sichtbar):</p>
          <ul className="space-y-0.5">
            {revealed.map((a) => (
              <li key={a.giver.profileId}>
                {a.giver.displayName} <Icon name="forward" className="mx-1 text-stone-400" /> <b>{a.receiver.displayName}</b>
              </li>
            ))}
          </ul>
          <button className="mt-2 text-xs font-medium underline" onClick={() => setRevealed(null)}>
            Wieder verbergen
          </button>
        </Alert>
      )}
    </Card>
  );
}

function AddExclusion({ event, onAdd }: { event: EventDetailDto; onAdd: (a: string, b: string) => void }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const select = (value: string, set: (v: string) => void) => (
    <Select value={value} onChange={(e) => set(e.target.value)} aria-label="Person">
      <option value="">Person …</option>
      {event.participants.map((p) => (
        <option key={p.profileId} value={p.profileId}>
          {p.displayName}
        </option>
      ))}
    </Select>
  );
  return (
    <div className="mt-2 grid items-center gap-2 sm:grid-cols-[1fr_auto_1fr_auto]">
      {select(a, setA)}
      <Icon name="pair" className="justify-self-center text-stone-400" />
      {select(b, setB)}
      <Button
        variant="secondary"
        icon="exclude"
        disabled={!a || !b || a === b}
        onClick={() => {
          onAdd(a, b);
          setA("");
          setB("");
        }}
      >
        Ausschließen
      </Button>
    </div>
  );
}
