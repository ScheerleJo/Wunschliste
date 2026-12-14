import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button, Field, IconButton } from "./ui.tsx";

/** Modal-Dialog; auf dem Handy als Bottom-Sheet. Aktionen gehören in <DialogFooter>, dann bleiben sie unten sichtbar. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: "sm" | "md";
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/40 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl ${size === "sm" ? "sm:max-w-md" : "sm:max-w-lg"}`}
      >
        <div className="flex items-center justify-between gap-3 border-b border-stone-100 py-3 pr-3 pl-5">
          <h2 className="text-lg font-semibold">{title}</h2>
          <IconButton icon="close" label="Schließen" onClick={onClose} />
        </div>
        <div className="overflow-y-auto px-5 pt-4">
          {/* Abstand unten im Inhalt statt am Scrollbereich, sonst klebt die Fußzeile nicht ganz unten */}
          <div className="pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
        </div>
      </div>
    </div>
  );
}

/**
 * Aktionsleiste am Ende eines Dialogs. Klebt beim Scrollen unten am Bottom-Sheet, damit „Speichern“ auf dem iPhone
 * immer sichtbar ist. Muss das letzte Element im Dialog-Inhalt sein (darf in einem <form> stehen).
 */
export function DialogFooter({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`sticky bottom-0 z-10 -mx-5 mt-5 -mb-[max(1rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-end gap-2 border-t border-stone-100 bg-white px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] ${className}`}
    >
      {children}
    </div>
  );
}

// ---- Bestätigen / Eingabe im App-Stil (ersetzt window.confirm und window.prompt) -------------------

type ConfirmOptions = {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** true = Aktion ist destruktiv (Löschen, Entfernen …) */
  danger?: boolean;
};
type PromptOptions = ConfirmOptions & {
  label: string;
  defaultValue?: string;
  type?: "text" | "password";
  minLength?: number;
  placeholder?: string;
};
type Request =
  | { kind: "confirm"; options: ConfirmOptions; resolve: (ok: boolean) => void }
  | { kind: "prompt"; options: PromptOptions; resolve: (value: string | null) => void };

let current: Request | null = null;
const listeners = new Set<() => void>();
function setCurrent(r: Request | null) {
  current = r;
  listeners.forEach((l) => l());
}

/** Fragt nach; liefert true bei „OK“. Beispiel: `if (await confirmDialog({ title: "Löschen?", danger: true })) …` */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (current) current.kind === "confirm" ? current.resolve(false) : current.resolve(null);
    setCurrent({ kind: "confirm", options, resolve });
  });
}

/** Fragt einen Text ab; liefert null bei „Abbrechen“. */
export function promptDialog(options: PromptOptions): Promise<string | null> {
  return new Promise((resolve) => {
    if (current) current.kind === "confirm" ? current.resolve(false) : current.resolve(null);
    setCurrent({ kind: "prompt", options, resolve });
  });
}

/** Einmal in der App eingebunden (main.tsx); zeigt confirmDialog/promptDialog an. */
export function DialogHost() {
  const request = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
  const [value, setValue] = useState("");
  const inputId = useId();

  useEffect(() => {
    if (request?.kind === "prompt") setValue(request.options.defaultValue ?? "");
  }, [request]);

  if (!request) return null;
  const { options } = request;
  const close = (ok: boolean) => {
    setCurrent(null);
    if (request.kind === "confirm") request.resolve(ok);
    else request.resolve(ok ? value : null);
  };
  const tooShort = request.kind === "prompt" && value.trim().length < (request.options.minLength ?? 1);

  return (
    <Dialog open onClose={() => close(false)} title={options.title} size="sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!tooShort) close(true);
        }}
      >
        {options.message && <div className="text-stone-700">{options.message}</div>}
        {request.kind === "prompt" && (
          <div className={options.message ? "mt-4" : ""}>
            <Field
              id={inputId}
              label={request.options.label}
              type={request.options.type ?? "text"}
              placeholder={request.options.placeholder}
              value={value}
              autoFocus
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={() => close(false)}>
            {options.cancelLabel ?? "Abbrechen"}
          </Button>
          <Button type="submit" variant={options.danger ? "danger" : "primary"} disabled={tooShort} autoFocus={request.kind === "confirm"}>
            {options.confirmLabel ?? "OK"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
