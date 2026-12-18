import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { groupInputSchema } from "@wunschliste/shared";
import { Alert, Badge, Button, Card, EmptyState, Field, PageHeader, SectionTitle, Spinner, TextArea } from "../components/ui.tsx";
import { groupsApi } from "../lib/api.ts";
import { Icon } from "../components/Icon.tsx";

export function GroupsPage() {
  const groups = useQuery({ queryKey: ["groups"], queryFn: groupsApi.list });
  const [creating, setCreating] = useState(false);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Gruppen"
        actions={
          !creating && (
            <Button icon="add" onClick={() => setCreating(true)}>
              Neue Gruppe
            </Button>
          )
        }
      />

      {creating && <CreateGroupCard onCancel={() => setCreating(false)} />}

      {groups.isPending ? (
        <Spinner />
      ) : groups.data?.length === 0 && !creating ? (
        <EmptyState icon="groups" title="Noch keine Gruppe">
          Lege eine Gruppe an, z. B. „Familie Scheerle“, und lade deine Familie ein. Oder lass dir einen Einladungslink schicken.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {groups.data?.map((g) => (
            <li key={g.id}>
              <Link
                to={`/gruppen/${g.id}`}
                className="flex h-full gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm transition hover:border-stone-300 hover:shadow sm:p-5"
              >
                <Icon name="groups" className="mt-0.5 text-xl text-brand-700" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-semibold">{g.name}</h2>
                    {g.myRole === "admin" && <Badge tone="brand">Admin</Badge>}
                  </div>
                  {g.description && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{g.description}</p>}
                  <p className="mt-2 text-sm text-stone-500">
                    {g.memberCount} {g.memberCount === 1 ? "Mitglied" : "Mitglieder"}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CreateGroupCard({ onCancel }: { onCancel: () => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useMutation({
    mutationFn: groupsApi.create,
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: ["groups"] });
      navigate(`/gruppen/${id}`);
    },
    onError: (e) => setError(e.message),
  });

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = groupInputSchema.safeParse({ name, description });
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    create.mutate(parsed.data);
  }

  return (
    <Card>
      <form onSubmit={onSubmit} className="space-y-4">
        <SectionTitle>Neue Gruppe</SectionTitle>
        {error && <Alert>{error}</Alert>}
        <Field label="Name" placeholder="z. B. Familie Scheerle" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        <TextArea label="Beschreibung (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onCancel}>
            Abbrechen
          </Button>
          <Button type="submit" disabled={create.isPending}>
            Gruppe anlegen
          </Button>
        </div>
      </form>
    </Card>
  );
}
