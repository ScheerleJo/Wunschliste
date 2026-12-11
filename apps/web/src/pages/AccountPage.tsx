import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { nameSchema, type AccountDto } from "@wunschliste/shared";
import { Icon, type IconName } from "../components/Icon.tsx";
import { Alert, Button, Card, Field, Spinner } from "../components/ui.tsx";
import { accountApi } from "../lib/api.ts";
import { authClient, authErrorMessage } from "../lib/auth-client.ts";

/** Konto-Ansicht: Name, E-Mail-Adresse, Passwort, Geräte, Mail-Benachrichtigungen */
export function AccountPage() {
  const account = useQuery({ queryKey: ["account"], queryFn: accountApi.get });
  const [params, setParams] = useSearchParams();
  const linkError = params.get("error");
  const linkConfirmed = params.get("adresse") === "bestaetigt" && !linkError;

  if (account.isPending) return <Spinner />;
  if (!account.data) return <Alert>Dein Konto konnte nicht geladen werden.</Alert>;

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Mein Konto</h1>
      {linkError && (
        <Alert>
          {authErrorMessage({ code: linkError })}{" "}
          <button className="underline" onClick={() => setParams({})}>OK</button>
        </Alert>
      )}
      {linkConfirmed && (
        <Alert kind="success">
          Bestätigung angekommen. Deine Adresse ist jetzt <b>{account.data.email}</b>. Hast du gerade die Mail an deine bisherige
          Adresse bestätigt, kommt noch ein Link an die neue Adresse. Erst wenn du den öffnest, gilt sie.{" "}
          <button className="underline" onClick={() => setParams({})}>OK</button>
        </Alert>
      )}
      <NameSection account={account.data} />
      <EmailSection account={account.data} />
      <PasswordSection account={account.data} />
      <DevicesSection />
      <NotificationSection account={account.data} />
    </div>
  );
}

function Section({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <Card className="p-5!">
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <Icon name={icon} className="text-brand-700" />
        {title}
      </h2>
      <div className="space-y-3">{children}</div>
    </Card>
  );
}

function useAccountUpdate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.update,
    onSuccess: async (data) => {
      queryClient.setQueryData(["account"], data);
      await queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  });
}

function NameSection({ account }: { account: AccountDto }) {
  const [name, setName] = useState(account.name);
  const [saved, setSaved] = useState(false);
  const update = useAccountUpdate();
  useEffect(() => setName(account.name), [account.name]);
  const check = nameSchema.safeParse(name);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!check.success) return;
    setSaved(false);
    update.mutate({ name: check.data }, { onSuccess: () => setSaved(true) });
  }

  return (
    <Section icon="account" title="Name">
      <form onSubmit={onSubmit} className="space-y-3">
        <Field
          label="So sehen dich die anderen in deinen Gruppen"
          value={name}
          maxLength={50}
          onChange={(e) => {
            setName(e.target.value);
            setSaved(false);
          }}
          error={name.trim() === "" ? undefined : check.error?.issues[0]?.message}
        />
        {update.error && <Alert>{update.error.message}</Alert>}
        {saved && <Alert kind="success">Dein Name wurde geändert.</Alert>}
        <Button type="submit" disabled={!check.success || check.data === account.name || update.isPending}>
          Name speichern
        </Button>
      </form>
    </Section>
  );
}

function EmailSection({ account }: { account: AccountDto }) {
  const [email, setEmail] = useState("");
  const [requested, setRequested] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const newEmail = email.trim().toLowerCase();
    if (newEmail === account.email) return setError("Das ist bereits deine Adresse.");
    setBusy(true);
    const { error } = await authClient.changeEmail({ newEmail, callbackURL: "/konto?adresse=bestaetigt" });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    setRequested(newEmail);
    setEmail("");
  }

  return (
    <Section icon="mail" title="E-Mail-Adresse">
      <p className="text-sm text-stone-600">
        Aktuell: <b>{account.email}</b>
      </p>
      {requested ? (
        <Alert kind="success">
          Fast geschafft: Wir haben dir eine Mail an <b>{account.email}</b> geschickt. Bestätige dort die Änderung, danach bekommt{" "}
          <b>{requested}</b> noch einen Link. Erst wenn du auch den öffnest, gilt die neue Adresse. Bis dahin bleibt alles wie bisher.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <Field label="Neue E-Mail-Adresse" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {error && <Alert>{error}</Alert>}
          <Button type="submit" variant="secondary" disabled={busy}>
            Adresse ändern
          </Button>
        </form>
      )}
    </Section>
  );
}

function PasswordSection({ account }: { account: AccountDto }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [signOutOthers, setSignOutOthers] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (next.length < 8) return setError("Das neue Passwort braucht mindestens 8 Zeichen.");
    if (next !== repeat) return setError("Die beiden neuen Passwörter stimmen nicht überein.");
    setBusy(true);
    const { error } = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: signOutOthers });
    setBusy(false);
    if (error) return setError(authErrorMessage(error));
    setCurrent("");
    setNext("");
    setRepeat("");
    setSuccess(
      signOutOthers
        ? "Dein Passwort wurde geändert. Auf allen anderen Geräten bist du jetzt abgemeldet."
        : "Dein Passwort wurde geändert.",
    );
  }

  async function sendResetLink() {
    setError(null);
    setSuccess(null);
    const { error } = await authClient.requestPasswordReset({ email: account.email, redirectTo: "/passwort-zuruecksetzen" });
    if (error) return setError(authErrorMessage(error));
    setSuccess(`Wir haben dir einen Link an ${account.email} geschickt. Damit kannst du ein neues Passwort festlegen.`);
  }

  const resetLink = (
    <button type="button" onClick={sendResetLink} className="text-sm text-brand-700 hover:underline">
      {account.hasPassword ? "Passwort vergessen? Link per Mail schicken" : "Link zum Festlegen per Mail schicken"}
    </button>
  );

  return (
    <Section icon="password" title="Passwort">
      {!account.hasPassword ? (
        <>
          <p className="text-sm text-stone-600">
            Für dein Konto ist noch kein Passwort festgelegt, du meldest dich per Anmeldelink an. Wenn du möchtest, kannst du
            über einen Link per Mail ein Passwort festlegen.
          </p>
          {error && <Alert>{error}</Alert>}
          {success && <Alert kind="success">{success}</Alert>}
          {resetLink}
        </>
      ) : (
        <form onSubmit={onSubmit} className="space-y-3">
          <Field label="Aktuelles Passwort" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          <Field label="Neues Passwort (mindestens 8 Zeichen)" type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} />
          <Field label="Neues Passwort wiederholen" type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
          <label className="flex items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" className="accent-brand-700" checked={signOutOthers} onChange={(e) => setSignOutOthers(e.target.checked)} />
            Auf allen anderen Geräten abmelden
          </label>
          {error && <Alert>{error}</Alert>}
          {success && <Alert kind="success">{success}</Alert>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="submit" disabled={busy}>
              Passwort ändern
            </Button>
            {resetLink}
          </div>
        </form>
      )}
    </Section>
  );
}

function DevicesSection() {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function revoke() {
    if (!confirm("Auf allen anderen Geräten abmelden? Dort musst du dich dann neu anmelden.")) return;
    setBusy(true);
    const { error } = await authClient.revokeOtherSessions();
    setBusy(false);
    setResult(error ? { ok: false, text: authErrorMessage(error) } : { ok: true, text: "Erledigt. Nur dieses Gerät ist noch angemeldet." });
  }

  return (
    <Section icon="signOut" title="Angemeldete Geräte">
      <p className="text-sm text-stone-600">
        Du bleibst auf jedem Gerät bis zu 60 Tage angemeldet. Hast du dich z. B. auf einem fremden Rechner nicht abgemeldet,
        kannst du hier alle anderen Geräte abmelden. Dieses Gerät bleibt angemeldet.
      </p>
      {result && <Alert kind={result.ok ? "success" : "error"}>{result.text}</Alert>}
      <Button variant="secondary" onClick={revoke} disabled={busy}>
        <Icon name="signOut" /> Auf allen anderen Geräten abmelden
      </Button>
    </Section>
  );
}

function NotificationSection({ account }: { account: AccountDto }) {
  const update = useAccountUpdate();
  return (
    <Section icon="bell" title="Benachrichtigungen">
      <label className="flex items-start gap-2 text-sm text-stone-700">
        <input
          type="checkbox"
          className="mt-0.5 accent-brand-700"
          checked={account.emailNotifications}
          disabled={update.isPending}
          onChange={(e) => update.mutate({ emailNotifications: e.target.checked })}
        />
        <span>
          Benachrichtigungen auch per Mail bekommen
          <span className="block text-stone-500">
            In der App (Glocke oben) siehst du sie immer. Mails zur Anmeldung, zum Passwort und zur Bestätigung deiner Adresse
            bekommst du unabhängig davon.
          </span>
        </span>
      </label>
      {update.error && <Alert>{update.error.message}</Alert>}
    </Section>
  );
}
