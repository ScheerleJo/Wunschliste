# Design-System

Alle Bausteine stehen in `apps/web/src/components/ui.tsx` und `components/Dialog.tsx`, die Farb-Tokens in
`apps/web/src/index.css`. Neue Oberflächen bauen nur daraus; keine eigenen Button-, Feld- oder Farbklassen in Seiten.

## Farben mit fester Bedeutung

| Token | Bedeutung | Beispiele |
|---|---|---|
| `brand` (Weihnachtsrot) | Marke, Hauptaktion, aktive Navigation | „Wunsch hinzufügen“, „Reservieren“, aktiver Reiter |
| `success` (Grün) | positiv | „Verfügbar“, „Du nimmst teil“, gespeichert |
| `mine` (Orange, nur Badge) | eigene Reservierung | „Von dir reserviert“ (Karte mit orangem Rand); „Reserviert“ von anderen ist `brand` (rot) |
| `warning` (Amber) | Hinweis | „geändert“, „Noch nicht ausgelost“, „Kind“, nur für bestimmte Gruppen |
| `danger` (Rot) | Löschen, Fehler | nur über `variant="danger"`/`"dangerGhost"`, `Alert`, Feldfehler |
| `stone` (Grau) | Text, Rahmen, Fokus, neutrale Etiketten | Rollen („Du“), Meta-Text; „Admin“ ist `brand` |

Fokus ist neutral (dunkler Rahmen + grauer Ring), damit er nicht wie ein Fehler aussieht.
Icons in Sekundär- und Ghost-Buttons, Chips und Link-Chips sind in Markenfarbe, damit die App warm und nicht grau wirkt;
der Text bleibt dunkel. Löschen erkennt man am roten Text (`dangerGhost`/`danger`).

## Bausteine

- **Button**: `variant` `primary` | `secondary` | `ghost` | `danger` | `dangerGhost`, `size` `md` (44 px, iPhone-tauglich) | `sm` (32 px),
  `icon` für ein Font-Awesome-Icon. Links im Button-Stil: `ButtonLink`; nur Icon: `IconButton`; Textlink: `TextButton`.
- **Felder**: `Field`, `TextArea`, `Select` (eigener Pfeil), `Checkbox`, `Segmented` (Umschalter), `Tabs`, `Chip`.
  Immer 16 px Schrift, sonst zoomt Safari auf dem iPhone beim Antippen.
- **Struktur**: `PageHeader` (Zurück-Link, Titel, Untertitel, Aktionen), `Card` (`flush` für Listen mit Trennlinien),
  `SectionTitle` (h2 in Karten, optional Icon, Hinweis und Aktion), `SubTitle` (h3/Label), `EmptyState`, `Divider`.
- **Rückmeldung**: `Alert` (`error` | `success` | `warning` | `info`, optional Icon), `Badge` (Töne wie oben), `CountDot`, `Avatar`, `Spinner`.
- **Dialoge**: `Dialog` (Bottom-Sheet auf dem Handy) mit `DialogFooter` für die Aktionen; die Leiste bleibt beim Scrollen unten sichtbar.
  Rückfragen über `confirmDialog({ title, message, confirmLabel, danger })` bzw. `promptDialog(...)`, nie `window.confirm/prompt`.

## Maße

- Ecken: Karten 16 px (`rounded-2xl`), Felder und Buttons 10 px, kleine Buttons 8 px, Chips und Badges rund.
- Karten-Innenabstand 16 px (iPhone) / 20 px (Desktop), Abstand zwischen Karten 16 px (`space-y-4`).
- Typografie: Seitentitel 24 px semibold, Abschnitt 18 px semibold, Label 14 px medium, Text 16 px, Meta 12–14 px `stone-500`.

## Muster

- Löschen ist immer eine Nebenaktion (`dangerGhost` in Aktionsleisten, `danger` am Seitenende) und fragt mit `confirmDialog` nach.
- Eigene Reservierungen haben überall dieselben Aktionen: `ReservationActions` („Aufheben“ + „Als gekauft markieren“).
- Wünsche aus Sicht der Schenkenden: `ViewWishCard` (fremde Liste und Gast-Link).
