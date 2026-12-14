import { useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatBirthday, giftIdeaInputSchema, type GiftIdeaDto, type IdeaPersonDto } from "@wunschliste/shared";
import { linkHost } from "../lib/format.ts";
import { ideasApi } from "../lib/api.ts";
import { Icon } from "./Icon.tsx";
import { Alert, Button, Card, Field, Spinner, TextArea } from "./ui.tsx";
import { isFirstLoad } from "../lib/query.ts";

const selectClass =
  "block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100";

/**
 * Private Geschenkideen zu Personen aus meinen Gruppen. Filter nach Person über ?person=<profileId>,
 * damit der Link „Meine Ideen zu …“ auf einer Wunschliste direkt dorthin führt.
 */
export function IdeasPanel() {
  const [params, setParams] = useSearchParams();
  const person = params.get("person");
  const people = useQuery({ queryKey: ["idea-people"], queryFn: ideasApi.people });
  const ideas = useQuery({ queryKey: ["ideas", person], queryFn: () => ideasApi.list(person) });
  const [showGiven, setShowGiven] = useState(false);

  const setPerson = (id: string | null) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      if (id) next.set("person", id);
      else next.delete("person");
      return next;
    });

  if (isFirstLoad(people)) return <Spinner />;
  const all = people.data ?? [];
  const selected = all.find((p) => p.profileId === person) ?? null;
  const open = (ideas.data ?? []).filter((i) => !i.givenAt);
  const given = (ideas.data ?? []).filter((i) => i.givenAt);

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 text-sm text-stone-600">
        <Icon name="private" className="mt-0.5 text-stone-400" />
        <span>
          Notiere dir Geschenkideen für Personen aus deinen Gruppen. Nur du siehst sie, auch die Person selbst nicht.
        </span>
      </p>

      {all.length === 0 ? (
        <Card>
          <p className="text-sm text-stone-600">Sobald du in einer Gruppe mit anderen bist, kannst du hier Ideen für sie notieren.</p>
        </Card>
      ) : (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            <Chip active={!person} onClick={() => setPerson(null)}>
              Alle
            </Chip>
            {all.map((p) => (
              <Chip key={p.profileId} active={person === p.profileId} onClick={() => setPerson(p.profileId)} muted={!p.inMyGroups}>
                {p.displayName}
                {p.openCount > 0 && <span className="ml-1 opacity-70">{p.openCount}</span>}
              </Chip>
            ))}
          </div>

          {selected?.birthday && (
            <p className="text-sm text-stone-600">
              <Icon name="birthday" className="mr-1 text-brand-700" />
              {selected.displayName} hat am {formatBirthday({ ...selected.birthday, year: null })} Geburtstag.
            </p>
          )}

          <NewIdea people={all.filter((p) => p.inMyGroups)} preselected={selected?.inMyGroups ? selected.profileId : null} />

          {ideas.isPending ? (
            <Spinner />
          ) : open.length === 0 && given.length === 0 ? (
            <p className="py-4 text-center text-sm text-stone-500">
              {selected ? `Noch keine Ideen zu ${selected.displayName}.` : "Noch keine Ideen notiert."}
            </p>
          ) : (
            <div className="space-y-2">
              {open.map((i) => (
                <IdeaItem key={i.id} idea={i} showPerson={!person} />
              ))}
              {given.length > 0 && (
                <button className="flex items-center gap-1 text-sm text-stone-500 hover:text-stone-700" onClick={() => setShowGiven(!showGiven)}>
                  <Icon name="expand" className={showGiven ? "rotate-180" : ""} />
                  {given.length} verschenkt
                </button>
              )}
              {showGiven && given.map((i) => <IdeaItem key={i.id} idea={i} showPerson={!person} />)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Chip({ active, muted, onClick, children }: { active: boolean; muted?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={muted ? "Nicht mehr in einer gemeinsamen Gruppe" : undefined}
      className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium ${
        active ? "bg-brand-700 text-white" : `border border-stone-300 bg-white hover:bg-stone-100 ${muted ? "text-stone-400" : "text-stone-700"}`
      }`}
    >
      {children}
    </button>
  );
}

function useInvalidateIdeas() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["ideas"] }),
      queryClient.invalidateQueries({ queryKey: ["idea-people"] }),
      queryClient.invalidateQueries({ queryKey: ["wishlist-view"] }),
    ]);
}

function NewIdea({ people, preselected }: { people: IdeaPersonDto[]; preselected: string | null }) {
  const [profileId, setProfileId] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const invalidate = useInvalidateIdeas();
  const target = preselected ?? profileId;
  const create = useMutation({
    mutationFn: ideasApi.create,
    onSuccess: async () => {
      setText("");
      setUrl("");
      await invalidate();
    },
    onError: (e) => setError(e.message),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const check = giftIdeaInputSchema.safeParse({ profileId: target, text, url });
    if (!check.success) return setError(check.error.issues[0]?.message ?? "Ungültige Eingabe");
    create.mutate(check.data);
  }

  if (people.length === 0) return null;
  return (
    <Card className="p-4!">
      <form onSubmit={onSubmit} className="space-y-3">
        {!preselected && (
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-stone-700">Für wen?</span>
            <select className={selectClass} value={profileId} onChange={(e) => setProfileId(e.target.value)}>
              <option value="">Person auswählen …</option>
              {people.map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.displayName}
                </option>
              ))}
            </select>
          </label>
        )}
        <TextArea
          label={preselected ? `Neue Idee für ${people.find((p) => p.profileId === preselected)?.displayName ?? ""}` : "Idee"}
          value={text}
          maxLength={2000}
          onChange={(e) => setText(e.target.value)}
          placeholder="z. B. Hat sich beim Spaziergang über kalte Hände beschwert: Handschuhe?"
        />
        <Field label="Link (optional)" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" />
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={create.isPending || text.trim() === "" || !target}>
          <Icon name="idea" /> Idee notieren
        </Button>
      </form>
    </Card>
  );
}

function IdeaItem({ idea, showPerson }: { idea: GiftIdeaDto; showPerson: boolean }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(idea.text);
  const [url, setUrl] = useState(idea.url ?? "");
  const invalidate = useInvalidateIdeas();
  const update = useMutation({
    mutationFn: (input: Parameters<typeof ideasApi.update>[1]) => ideasApi.update(idea.id, input),
    onSuccess: async () => {
      setEditing(false);
      await invalidate();
    },
  });
  const remove = useMutation({ mutationFn: () => ideasApi.remove(idea.id), onSuccess: invalidate });
  const given = !!idea.givenAt;

  if (editing) {
    return (
      <Card className="space-y-3 p-4!">
        <TextArea label="Idee" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
        <Field label="Link (optional)" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} />
        {update.error && <Alert>{update.error.message}</Alert>}
        <div className="flex gap-2">
          <Button disabled={update.isPending || text.trim() === ""} onClick={() => update.mutate({ text, url })}>
            Speichern
          </Button>
          <Button variant="ghost" onClick={() => (setEditing(false), setText(idea.text), setUrl(idea.url ?? ""))}>
            Abbrechen
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card className={`flex items-start gap-3 p-4! ${given ? "opacity-60" : ""}`}>
      <input
        type="checkbox"
        className="mt-1 size-4 shrink-0 accent-brand-700"
        title={given ? "Doch nicht verschenkt" : "Als verschenkt abhaken"}
        aria-label="verschenkt"
        checked={given}
        disabled={update.isPending}
        onChange={(e) => update.mutate({ given: e.target.checked })}
      />
      <div className="min-w-0 flex-1">
        {showPerson && <p className="text-xs font-medium text-brand-700">{idea.profile.displayName}</p>}
        <p className={`whitespace-pre-line break-words ${given ? "line-through" : ""}`}>{idea.text}</p>
        {idea.url && (
          <a
            href={idea.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="mt-1 inline-flex max-w-full items-center gap-1 text-sm text-brand-700 hover:underline"
          >
            <Icon name="link" /> <span className="truncate">{linkHost(idea.url)}</span>
          </a>
        )}
        <p className="mt-1 text-xs text-stone-400">
          {given ? `Verschenkt am ${new Date(idea.givenAt!).toLocaleDateString("de-DE")}` : `Notiert am ${new Date(idea.createdAt).toLocaleDateString("de-DE")}`}
        </p>
      </div>
      <div className="flex shrink-0 gap-1">
        <button className="rounded p-1.5 text-stone-500 hover:bg-stone-100" onClick={() => setEditing(true)} aria-label="Bearbeiten">
          <Icon name="edit" />
        </button>
        <button
          className="rounded p-1.5 text-stone-500 hover:bg-stone-100"
          aria-label="Löschen"
          disabled={remove.isPending}
          onClick={() => confirm("Diese Idee löschen?") && remove.mutate()}
        >
          <Icon name="delete" />
        </button>
      </div>
    </Card>
  );
}
