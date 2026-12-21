import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { confirmDialog } from "../components/Dialog.tsx";
import { MAIL_SETTING_LABELS, nameSchema, type AccountDto, type MailSetting } from "@wunschliste/shared";
import { BirthdayEditor } from "../components/BirthdayEditor.tsx";
import type { IconName } from "../components/Icon.tsx";
import { IdeasPanel } from "../components/IdeasPanel.tsx";
import { Alert, Button, Card, Checkbox, Field, PageHeader, SectionTitle, Spinner, Tabs, TextButton } from "../components/ui.tsx";
import { accountApi } from "../lib/api.ts";
import { authClient, authErrorMessage } from "../lib/auth-client.ts";
import { isFirstLoad } from "../lib/query.ts";

type Tab = "ideen" | "einstellungen";

/**
 * Konto-Ansicht mit zwei Reitern:
 *  - Ideen: private Geschenkideen zu Personen aus meinen Gruppen
 *  - Einstellungen: Name, Geburtstag, E-Mail-Adresse, Passwort, Geräte, Mail-Benachrichtigungen
 */
export function AccountPage() {
  const [params, setParams] = useSearchParams();
  // Rückkehr aus einem Bestätigungslink (?error=… / ?adresse=…) landet bei den Einstellungen
  const tab: Tab = params.get("tab") === "ideen" || (!params.get("tab") && !params.has("error") && !params.has("adresse")) ? "ideen" : "einstellungen";
  const setTab = (t: Tab) => setParams({ tab: t });

  return (
    <div className="space-y-4">
      <PageHeader title="Mein Konto" />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "ideen", label: "Ideen", icon: "idea" },
          { value: "einstellungen", label: "Einstellungen", icon: "settings" },
        ]}
      />
      {tab === "ideen" ? <IdeasPanel /> : <SettingsPanel />}
    </div>
  );
}

function SettingsPanel() {
  const account = useQuery({ queryKey: ["account"], queryFn: accountApi.get });
  const [params, setParams] = useSearchParams();
  const linkError = params.get("error");
  const linkConfirmed = params.get("adresse") === "bestaetigt" && !linkError;
  const clear = () => setParams({ tab: "einstellungen" });

  if (isFirstLoad(account)) return <Spinner />;
  if (!account.data) return <Alert>Dein Konto konnte nicht geladen werden.</Alert>;

  return (
    <div className="space-y-4">
      {linkError && (
        <Alert>
          {authErrorMessage({ code: linkError })}{" "}
          <TextButton className="underline" onClick={clear}>OK</TextButton>
        </Alert>
      )}
      {linkConfirmed && (
        <Alert kind="success">
          Bestätigung angekommen. Deine Adresse ist jetzt <b>{account.data.email}</b>. Hast du gerade die Mail an deine bisherige
          Adresse bestätigt, kommt noch ein Link an die neue Adresse. Erst wenn du den öffnest, gilt sie.{" "}
          <TextButton className="underline" onClick={clear}>OK</TextButton>
        </Alert>
      )}
      <NameSection account={account.data} />
      <BirthdaySection account={account.data} />
      <EmailSection account={account.data} />
      <PasswordSection account={account.data} />
      <DevicesSection />
      <NotificationSection account={account.data} />
      <SignOutSection />
    </div>
  );
}

function Section({ icon, title, children }: { icon: IconName; title: string; children: ReactNode }) {
  return (
    <Card>
      <SectionTitle icon={icon}>{title}</SectionTitle>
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
        <div>
          <Button type="submit" disabled={!check.success || check.data === account.name || update.isPending}>
            Name speichern
          </Button>
        </div>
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
          <div>
            <Button type="submit" variant="secondary" disabled={busy}>
              Adresse ändern
            </Button>
          </div>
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
    <TextButton onClick={sendResetLink} className="text-sm">
      {account.hasPassword ? "Passwort vergessen? Link per Mail schicken" : "Link zum Festlegen per Mail schicken"}
    </TextButton>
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
          <Checkbox label="Auf allen anderen Geräten abmelden" className="text-sm text-stone-700" checked={signOutOthers} onChange={(e) => setSignOutOthers(e.target.checked)} />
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
    const ok = await confirmDialog({
      title: "Andere Geräte abmelden?",
      message: "Auf allen anderen Geräten musst du dich danach neu anmelden. Dieses Gerät bleibt angemeldet.",
      confirmLabel: "Abmelden",
    });
    if (!ok) return;
    setBusy(true);
    const { error } = await authClient.revokeOtherSessions();
    setBusy(false);
    setResult(error ? { ok: false, text: authErrorMessage(error) } : { ok: true, text: "Erledigt. Nur dieses Gerät ist noch angemeldet." });
  }

  return (
    <Section icon="account" title="Angemeldete Geräte">
      <p className="text-sm text-stone-600">
        Du bleibst auf jedem Gerät bis zu 60 Tage angemeldet. Hast du dich z. B. auf einem fremden Rechner nicht abgemeldet,
        kannst du hier alle anderen Geräte abmelden. Dieses Gerät bleibt angemeldet.
      </p>
      {result && <Alert kind={result.ok ? "success" : "error"}>{result.text}</Alert>}
      <div>
        <Button variant="secondary" icon="signOut" onClick={revoke} disabled={busy}>
          Auf allen anderen Geräten abmelden
        </Button>
      </div>
    </Section>
  );
}

function BirthdaySection({ account }: { account: AccountDto }) {
  const update = useAccountUpdate();
  return (
    <Section icon="birthday" title="Geburtstag">
      <p className="text-sm text-stone-600">
        Alle in deinen Gruppen sehen deinen Geburtstag auf deiner Liste und bekommen kurz vorher einen Hinweis. Du selbst wirst
        ein paar Wochen vorher erinnert, deine Liste zu füllen.
      </p>
      <BirthdayEditor
        value={account.birthday}
        pending={update.isPending}
        error={update.error?.message}
        onSave={(birthday, done) => update.mutate({ birthday }, { onSuccess: done })}
      />
    </Section>
  );
}

const SETTING_HINTS: Record<MailSetting, string> = {
  emailNotifications: "Zum Beispiel, wenn jemand Neues in eine Gruppe mit einem laufenden Event kommt.",
  emailLowWishes:
    "Kommt, wenn auf deiner Liste nur noch höchstens 2 Wünsche frei sind (höchstens alle 2 Wochen). Achtung: Damit erfährst du, dass schon etwas reserviert wurde, aber nicht was.",
  emailBirthdayReminder: "4 Wochen vor deinem Geburtstag (und dem deiner Kinder): Erinnerung, die Liste zu füllen.",
  emailGroupBirthdays: "10 Tage vorher, wenn jemand aus deinen Gruppen Geburtstag hat, mit Link zur Wunschliste.",
  emailEventReminders: "Wenn ein Event eine Erinnerung eingestellt hat, z. B. 3 Wochen vor Weihnachten.",
};

function NotificationSection({ account }: { account: AccountDto }) {
  const update = useAccountUpdate();
  const order: MailSetting[] = ["emailNotifications", "emailBirthdayReminder", "emailGroupBirthdays", "emailEventReminders", "emailLowWishes"];
  return (
    <Section icon="bell" title="Mail-Benachrichtigungen">
      <p className="text-sm text-stone-600">
        In der App (Glocke oben) siehst du Benachrichtigungen immer. Hier stellst du ein, was zusätzlich per Mail kommt. Mails
        zur Anmeldung, zum Passwort und zur Bestätigung deiner Adresse bekommst du unabhängig davon.
      </p>
      {order.map((key) => (
        <Checkbox
          key={key}
          className="text-sm text-stone-700"
          label={MAIL_SETTING_LABELS[key]}
          hint={SETTING_HINTS[key]}
          checked={account[key]}
          disabled={update.isPending}
          onChange={(e) => update.mutate({ [key]: e.target.checked })}
        />
      ))}
      {update.error && <Alert>{update.error.message}</Alert>}
    </Section>
  );
}

/** Abmelden auf diesem Gerät (auf dem Handy gibt es dafür keinen Knopf in der Kopfzeile). */
function SignOutSection() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    navigate("/anmelden");
  }
  return (
    <div className="pt-2">
      <Button variant="secondary" icon="signOut" className="w-full sm:w-auto" onClick={signOut}>
        Abmelden
      </Button>
    </div>
  );
}
