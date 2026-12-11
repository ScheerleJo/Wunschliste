import { useEffect, useState, type FormEvent } from "react";
import { birthdaySchema, formatBirthday, MONTH_NAMES, type BirthdayDto } from "@wunschliste/shared";
import { Alert, Button } from "./ui.tsx";

const selectClass =
  "block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100";

/** Geburtstag eingeben: Tag und Monat, Jahr optional */
export function BirthdayEditor({
  value,
  onSave,
  pending,
  error,
}: {
  value: BirthdayDto | null;
  onSave: (birthday: BirthdayDto | null, done: () => void) => void;
  pending: boolean;
  error?: string | null;
}) {
  const [day, setDay] = useState(value ? String(value.day) : "");
  const [month, setMonth] = useState(value ? String(value.month) : "");
  const [year, setYear] = useState(value?.year ? String(value.year) : "");
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setDay(value ? String(value.day) : "");
    setMonth(value ? String(value.month) : "");
    setYear(value?.year ? String(value.year) : "");
  }, [value?.day, value?.month, value?.year]);

  const empty = day === "" && month === "" && year.trim() === "";
  const check = empty
    ? null
    : birthdaySchema.safeParse({ day: Number(day) || 0, month: Number(month) || 0, year: year.trim() ? Number(year) : null });
  const parsed = check?.success ? check.data : null;
  const invalid = !empty && (day === "" || month === "" ? "Bitte wähle Tag und Monat" : check?.error?.issues[0]?.message);
  const unchanged = empty ? value === null : !!parsed && !!value && parsed.day === value.day && parsed.month === value.month && parsed.year === value.year;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (invalid) return;
    setSaved(false);
    onSave(parsed, () => setSaved(true));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid grid-cols-[5rem_1fr_6rem] gap-2">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-stone-700">Tag</span>
          <select className={selectClass} value={day} onChange={(e) => (setDay(e.target.value), setSaved(false))}>
            <option value="">–</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}.
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-stone-700">Monat</span>
          <select className={selectClass} value={month} onChange={(e) => (setMonth(e.target.value), setSaved(false))}>
            <option value="">–</option>
            {MONTH_NAMES.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-stone-700">Jahr</span>
          <input
            className={selectClass}
            inputMode="numeric"
            maxLength={4}
            placeholder="optional"
            value={year}
            onChange={(e) => (setYear(e.target.value.replace(/\D/g, "")), setSaved(false))}
          />
        </label>
      </div>
      {invalid && <p className="text-sm text-brand-700">{invalid}</p>}
      {error && <Alert>{error}</Alert>}
      {saved && (
        <Alert kind="success">{value ? `Gespeichert: ${formatBirthday(value)}` : "Der Geburtstag wurde entfernt."}</Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!!invalid || unchanged || pending}>
          {empty && value ? "Geburtstag entfernen" : "Geburtstag speichern"}
        </Button>
      </div>
    </form>
  );
}
