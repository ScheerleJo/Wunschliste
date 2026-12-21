import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { Alert, Button, Field, Segmented } from "../components/ui.tsx";
import { authClient, authErrorMessage, safeRedirect } from "../lib/auth-client.ts";

export function LoginPage() {
  const [mode, setMode] = useState<"password" | "magic">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [params] = useSearchParams();
  const next = safeRedirect(params.get("weiter"));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    if (mode === "password") {
      const { error } = await authClient.signIn.email({ email, password });
      setBusy(false);
      if (error) return setError(authErrorMessage(error));
      await queryClient.invalidateQueries();
      navigate(next, { replace: true });
    } else {
      const { error } = await authClient.signIn.magicLink({ email, callbackURL: next });
      setBusy(false);
      if (error) return setError(authErrorMessage(error));
      setMagicSent(true);
    }
  }

  return (
    <AuthLayout title="Anmelden">
      <div className="mb-4">
        <Segmented
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
            setMagicSent(false);
          }}
          options={[
            { value: "password", label: "Mit Passwort" },
            { value: "magic", label: "Per Mail-Link" },
          ]}
        />
      </div>

      {magicSent ? (
        <Alert kind="success">
          Falls es ein Konto zu <b>{email}</b> gibt, haben wir dir einen Anmeldelink geschickt. Er ist 15 Minuten gültig.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4">
          {error && <Alert>{error}</Alert>}
          <Field label="E-Mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          {mode === "password" && (
            <Field
              label="Passwort"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
          <Button type="submit" disabled={busy} className="w-full">
            {mode === "password" ? "Anmelden" : "Anmeldelink schicken"}
          </Button>
        </form>
      )}

      <div className="mt-5 flex justify-between text-sm">
        <Link to="/passwort-vergessen" className="text-stone-600 hover:underline">
          Passwort vergessen?
        </Link>
        <Link to="/registrieren" className="font-medium text-brand-700 hover:underline">
          Konto erstellen
        </Link>
      </div>
    </AuthLayout>
  );
}
