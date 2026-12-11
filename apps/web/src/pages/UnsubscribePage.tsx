import { Link, useSearchParams } from "react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AuthLayout } from "../components/AuthLayout.tsx";
import { Alert, Button, Spinner } from "../components/ui.tsx";
import { unsubscribeApi } from "../lib/api.ts";

/**
 * Mails abbestellen über den Link in einer Mail, ohne Anmeldung.
 * Abgeschaltet wird erst per Klick: Manche Mailprogramme öffnen Links automatisch zur Virenprüfung.
 */
export function UnsubscribePage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const preview = useQuery({ queryKey: ["unsubscribe", token], queryFn: () => unsubscribeApi.preview(token), enabled: !!token, retry: false });
  const confirm = useMutation({ mutationFn: () => unsubscribeApi.confirm(token) });

  return (
    <AuthLayout title="Mails abbestellen">
      {!token || preview.isError ? (
        <Alert>Dieser Abmelde-Link ist ungültig. Deine Mail-Einstellungen findest du auch in deinem Konto.</Alert>
      ) : preview.isPending ? (
        <Spinner />
      ) : confirm.isSuccess || preview.data.disabled ? (
        <Alert kind="success">
          Erledigt: <b>{preview.data.email}</b> bekommt keine Mails mehr zu „{preview.data.label}“. In der App siehst du die
          Hinweise weiterhin.
        </Alert>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-stone-700">
            Möchtest du für <b>{preview.data.email}</b> keine Mails mehr zu „{preview.data.label}“ bekommen?
          </p>
          {confirm.error && <Alert>{confirm.error.message}</Alert>}
          <Button className="w-full" disabled={confirm.isPending} onClick={() => confirm.mutate()}>
            Abbestellen
          </Button>
        </div>
      )}
      <p className="mt-4 text-center text-sm">
        <Link to="/konto?tab=einstellungen" className="text-brand-700 hover:underline">
          Alle Mail-Einstellungen im Konto
        </Link>
      </p>
    </AuthLayout>
  );
}
