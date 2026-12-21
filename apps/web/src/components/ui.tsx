/**
 * Design-System von Wunschbaum: alle Grundbausteine der Oberfläche.
 *
 * Regeln (siehe docs/DESIGN.md):
 * - Farben haben eine feste Bedeutung: brand = Marke/Hauptaktion, success = positiv (reserviert, nimmt teil),
 *   warning = Hinweis (geändert, offen), danger = Löschen/Fehler, stone = alles Neutrale (Text, Fokus, Rollen).
 * - Buttons nur über <Button> bzw. buttonClass(), Felder nur über Field/TextArea/Select, keine Einzel-Styles.
 * - Bestätigungen über useConfirm() (Dialog im App-Stil), nie über window.confirm/prompt.
 */
import { Link } from "react-router";
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { Icon, type IconName } from "./Icon.tsx";

// ---- Karten & Überschriften -----------------------------------------------------

/** Weiße Karte. `flush` = ohne Innenabstand (z. B. für Listen mit Trennlinien). */
export function Card({ children, className = "", flush = false }: { children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <div className={`rounded-2xl border border-stone-200 bg-white shadow-sm ${flush ? "overflow-hidden" : "p-4 sm:p-5"} ${className}`}>
      {children}
    </div>
  );
}

/** Seitenkopf: optional Zurück-Link, Titel (h1), Untertitel und Aktionen rechts. */
export function PageHeader({
  title,
  icon,
  back,
  subtitle,
  actions,
  children,
}: {
  title: ReactNode;
  icon?: IconName;
  back?: { to: string; label: string };
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div>
      {back && (
        <Link to={back.to} className="mb-1 inline-flex items-center gap-1 text-sm text-stone-500 hover:text-stone-800">
          <Icon name="back" /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold break-words">
            {icon && <Icon name={icon} className="mr-2 text-brand-700" />}
            {title}
          </h1>
          {subtitle && <div className="mt-1 text-stone-600">{subtitle}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}

/** Überschrift eines Abschnitts in einer Karte (h2), optional mit Icon, Zusatz und Aktion rechts. */
export function SectionTitle({
  children,
  icon,
  action,
  hint,
}: {
  children: ReactNode;
  icon?: IconName;
  action?: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="mb-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {icon && <Icon name={icon} className="text-brand-700" />}
          {children}
        </h2>
        {action}
      </div>
      {hint && <p className="mt-1 text-sm text-stone-600">{hint}</p>}
    </div>
  );
}

/** Kleine Zwischenüberschrift (h3) bzw. Gruppen-Label in Formularen. */
export function SubTitle({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h3 className={`mb-2 text-sm font-medium text-stone-700 ${className}`}>{children}</h3>;
}

/** Leerer Zustand: großes Icon, Titel, Text und optional eine Aktion. */
export function EmptyState({ icon, title, children, action }: { icon?: IconName; title?: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <Card className="text-center">
      {icon && <p className="text-4xl text-brand-700"><Icon name={icon} /></p>}
      {title && <h2 className={`${icon ? "mt-2" : ""} text-lg font-semibold`}>{title}</h2>}
      {children && <div className="mt-1 text-sm text-stone-600">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </Card>
  );
}

// ---- Buttons --------------------------------------------------------------------

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerGhost";
export type ButtonSize = "md" | "sm";

const variantStyles: Record<ButtonVariant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-800 disabled:bg-stone-200 disabled:text-stone-400",
  // Icons in Sekundär- und Ghost-Buttons in Markenfarbe, damit die Oberfläche nicht grau wirkt
  secondary:
    "border border-stone-300 bg-white text-stone-800 hover:border-brand-200 hover:bg-brand-50/50 disabled:text-stone-400 disabled:hover:border-stone-300 disabled:hover:bg-white [&_svg]:text-brand-600 disabled:[&_svg]:text-stone-300",
  ghost:
    "text-stone-700 hover:bg-brand-50/60 hover:text-stone-900 disabled:text-stone-300 disabled:hover:bg-transparent [&_svg]:text-brand-600 disabled:[&_svg]:text-stone-300",
  danger: "border border-danger-200 bg-white text-danger-700 hover:bg-danger-50 disabled:opacity-50",
  /** Löschen als leise Nebenaktion (z. B. in Aktionsleisten von Karten) */
  dangerGhost: "text-danger-700 hover:bg-danger-50 disabled:opacity-50",
};
const sizeStyles: Record<ButtonSize, string> = {
  md: "min-h-11 rounded-[10px] px-4 text-sm sm:min-h-10",
  sm: "min-h-8 rounded-lg px-2.5 text-[13px]",
};

/** Klassen eines Buttons, z. B. für Links, die wie ein Button aussehen sollen. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "md", className = "") {
  return `inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap transition outline-none focus-visible:ring-4 focus-visible:ring-stone-300 disabled:cursor-not-allowed ${variantStyles[variant]} ${sizeStyles[size]} ${className}`;
}

export function Button({
  variant = "primary",
  size = "md",
  icon,
  className = "",
  children,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; icon?: IconName }) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...props}>
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

/** Link im Button-Stil (interne Seite). */
export function ButtonLink({
  to,
  variant = "secondary",
  size = "md",
  icon,
  className = "",
  children,
  onClick,
}: {
  to: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <Link to={to} onClick={onClick} className={buttonClass(variant, size, className)}>
      {icon && <Icon name={icon} />}
      {children}
    </Link>
  );
}

/** Quadratischer Button nur mit Icon (Schließen, Sortieren, Bearbeiten …). */
export function IconButton({
  icon,
  label,
  tone = "neutral",
  className = "",
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & { icon: IconName; label: string; tone?: "neutral" | "danger" }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-9 shrink-0 items-center justify-center rounded-lg outline-none focus-visible:ring-4 focus-visible:ring-stone-300 disabled:opacity-25 disabled:hover:bg-transparent ${
        tone === "danger" ? "text-stone-500 hover:bg-danger-50 hover:text-danger-700" : "text-stone-500 hover:bg-stone-100 hover:text-stone-800"
      } ${className}`}
      {...props}
    >
      <Icon name={icon} />
    </button>
  );
}

/** Textlink-Button im Fließtext (z. B. „Gesehen“, „Erneut senden“). */
export function TextButton({ className = "", type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type={type} className={`font-medium text-brand-700 underline-offset-2 hover:underline disabled:opacity-50 ${className}`} {...props} />;
}

// ---- Formularfelder ---------------------------------------------------------------

/**
 * Grundstil aller Eingabefelder. Immer 16 px Schrift: darunter zoomt Safari auf dem iPhone beim Antippen in die Seite.
 * Fokus neutral (dunkler Rahmen + grauer Ring), damit er nicht wie ein Fehler aussieht.
 */
export const inputClass =
  "block w-full min-w-0 rounded-[10px] border border-stone-300 bg-white px-3 py-2.5 text-base text-stone-900 placeholder:text-stone-400 outline-none transition focus:border-stone-500 focus:ring-4 focus:ring-stone-200 disabled:bg-stone-100 disabled:text-stone-400 aria-invalid:border-danger-600";

function FieldLabel({ label, hint, children, error }: { label?: ReactNode; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      {label && <span className="mb-1 block text-sm font-medium text-stone-700">{label}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-stone-500">{hint}</span>}
      {error && <span className="mt-1 block text-sm text-danger-700">{error}</span>}
    </label>
  );
}

export function Field({
  label,
  hint,
  error,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label?: ReactNode; hint?: ReactNode; error?: string }) {
  return (
    <FieldLabel label={label} hint={hint} error={error}>
      <input aria-invalid={error ? true : undefined} className={`${inputClass} ${className}`} {...props} />
    </FieldLabel>
  );
}

export function TextArea({
  label,
  hint,
  error,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { label?: ReactNode; hint?: ReactNode; error?: string }) {
  return (
    <FieldLabel label={label} hint={hint} error={error}>
      <textarea rows={2} aria-invalid={error ? true : undefined} className={`${inputClass} ${className}`} {...props} />
    </FieldLabel>
  );
}

/** Auswahlfeld mit eigenem Pfeil (sieht auf allen Geräten gleich aus wie die anderen Felder). */
export function Select({
  label,
  hint,
  error,
  className = "",
  wrapperClassName = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label?: ReactNode; hint?: ReactNode; error?: string; wrapperClassName?: string }) {
  const select = (
    <span className={`relative block min-w-0 ${wrapperClassName}`}>
      <select
        aria-invalid={error ? true : undefined}
        className={`${inputClass} cursor-pointer appearance-none truncate pr-9 ${className}`}
        {...props}
      />
      <Icon name="expand" className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-stone-500" />
    </span>
  );
  if (!label && !hint && !error) return select;
  return (
    <FieldLabel label={label} hint={hint} error={error}>
      {select}
    </FieldLabel>
  );
}

/** Checkbox mit Beschriftung (und optional Zusatzzeile). */
export function Checkbox({
  label,
  hint,
  className = "",
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label className={`flex cursor-pointer items-start gap-2.5 ${className}`}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-700" {...props} />
      <span className="min-w-0">
        <span className="block">{label}</span>
        {hint && <span className="block text-sm text-stone-500">{hint}</span>}
      </span>
    </label>
  );
}

/** Umschalter aus zwei oder mehr Optionen (z. B. „Mit Passwort“ / „Per Mail-Link“). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  disabled,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode; icon?: IconName }[];
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-1 rounded-xl bg-stone-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          disabled={disabled}
          onClick={() => onChange(o.value)}
          className={`flex min-h-10 flex-1 disabled:cursor-not-allowed items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition ${
            value === o.value ? "bg-white text-stone-900 shadow-sm" : "text-stone-500 hover:text-stone-800"
          }`}
        >
          {o.icon && <Icon name={o.icon} className={value === o.value ? "text-brand-700" : ""} />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Reiter mit Unterstrich (Wünsche/Archiv, Ideen/Einstellungen). */
export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T;
  onChange: (value: T) => void;
  tabs: { value: T; label: ReactNode; icon?: IconName }[];
}) {
  return (
    <div role="tablist" className="flex gap-1 border-b border-stone-200 text-sm">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2.5 font-medium whitespace-nowrap ${
            value === t.value ? "border-brand-700 text-brand-700" : "border-transparent text-stone-500 hover:text-stone-800"
          }`}
        >
          {t.icon && <Icon name={t.icon} />}
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Auswahl-Chip (Filter, Profilwahl). */
export function Chip({
  active,
  dashed,
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean; dashed?: boolean }) {
  return (
    <button
      type={type}
      aria-pressed={dashed ? undefined : !!active}
      className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition ${
        active
          ? "bg-brand-700 text-white"
          : dashed
            ? "border border-dashed border-stone-300 text-stone-600 hover:border-brand-200 hover:text-stone-900 [&_svg]:text-brand-600"
            : "border border-stone-300 bg-white text-stone-700 hover:bg-brand-50/50 [&_svg]:text-brand-600"
      } ${className}`}
      {...props}
    />
  );
}

// ---- Rückmeldungen ----------------------------------------------------------------

export type Tone = "neutral" | "brand" | "success" | "warning" | "danger" | "mine";

const alertStyles: Record<Exclude<Tone, "brand" | "mine">, string> = {
  neutral: "border-stone-200 bg-stone-50 text-stone-700",
  success: "border-success-200 bg-success-50 text-success-800",
  warning: "border-warning-200 bg-warning-50 text-warning-800",
  danger: "border-danger-200 bg-danger-50 text-danger-800",
};

/** Meldung. `kind="error"` bleibt als Kurzform für danger erhalten. */
export function Alert({
  kind = "error",
  icon,
  children,
  className = "",
}: {
  kind?: "error" | "success" | "warning" | "info";
  icon?: IconName;
  children: ReactNode;
  className?: string;
}) {
  const tone = { error: "danger", success: "success", warning: "warning", info: "neutral" }[kind] as Exclude<Tone, "brand" | "mine">;
  return (
    <div role={kind === "error" ? "alert" : undefined} className={`flex gap-2 rounded-xl border px-3 py-2.5 text-sm ${alertStyles[tone]} ${className}`}>
      {icon && <Icon name={icon} className="mt-0.5 shrink-0" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

const badgeStyles: Record<Tone, string> = {
  neutral: "bg-stone-100 text-stone-600",
  brand: "bg-brand-50 text-brand-700",
  success: "bg-success-50 text-success-700",
  warning: "bg-warning-50 text-warning-700",
  danger: "bg-danger-50 text-danger-700",
  /** „Von dir reserviert“ (orange, damit es sich von „Verfügbar“ und „Reserviert“ abhebt) */
  mine: "bg-orange-50 text-orange-700",
};

/**
 * Kleines Etikett. Töne: neutral (Rollen, Zähler), brand (Art, z. B. „Wichteln“), success (positiv: reserviert,
 * nimmt teil, verfügbar), warning (offen, geändert, Kind), danger (gelöscht, Fehler).
 */
export function Badge({ children, tone = "neutral", icon }: { children: ReactNode; tone?: Tone | "stone" | "amber" | "green"; icon?: IconName }) {
  const t: Tone = tone === "stone" ? "neutral" : tone === "amber" ? "warning" : tone === "green" ? "success" : tone;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${badgeStyles[t]}`}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

/** Zähler-Punkt (Navigation, Glocke). */
export function CountDot({ count, tone = "brand", className = "" }: { count: number; tone?: "brand" | "warning"; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-bold text-white ${
        tone === "warning" ? "bg-warning-500" : "bg-brand-600"
      } ${className}`}
    >
      {count}
    </span>
  );
}

export function Spinner() {
  return <div className="p-8 text-center text-stone-500">Lädt …</div>;
}

/** Runder Anfangsbuchstabe als Avatar. */
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-brand-50 font-semibold text-brand-700 ${size === "sm" ? "size-7 text-xs" : "size-9 text-sm"}`}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

/** Trennlinie mit Abstand zwischen Abschnitten einer Karte. */
export function Divider({ className = "" }: { className?: string }) {
  return <hr className={`my-4 border-stone-100 ${className}`} />;
}
