#!/bin/sh
# Sichert Datenbank und hochgeladene Bilder nach ./backups (relativ zum Projektordner).
# Aufruf im Projektordner:  sh scripts/backup.sh
# Täglich per Cron, z. B.:  15 3 * * * cd /opt/wunschbaum && sh scripts/backup.sh >> backups/backup.log 2>&1
set -eu
cd "$(dirname "$0")/.."
STAMP=$(date +%Y-%m-%d_%H%M)
KEEP_DAYS=${KEEP_DAYS:-30}
mkdir -p backups

echo "[$STAMP] Datenbank sichern …"
# Datenbank-Container muss laufen (die App darf gestoppt sein)
docker compose exec -T db pg_dump -U wunschliste --clean --if-exists wunschliste | gzip > "backups/db_$STAMP.sql.gz"

echo "[$STAMP] Bilder sichern …"
# Eigener, kurzlebiger Container mit demselben Volume: klappt auch, wenn die App gestoppt ist
docker compose run --rm --no-deps -T --entrypoint tar app -czf - -C /data uploads > "backups/uploads_$STAMP.tar.gz"

# Sicherungen prüfen: leere oder kaputte Dateien sofort melden statt still weiterzumachen
if ! gunzip -c "backups/db_$STAMP.sql.gz" 2>/dev/null | head -c 500 | grep -q "PostgreSQL database dump"; then
  echo "[$STAMP] FEHLER: Datenbank-Sicherung ist leer oder beschädigt. Läuft der Container db? (docker compose ps)" >&2
  exit 1
fi
if ! tar -tzf "backups/uploads_$STAMP.tar.gz" >/dev/null 2>&1; then
  echo "[$STAMP] FEHLER: Bilder-Sicherung ist leer oder beschädigt." >&2
  exit 1
fi

echo "[$STAMP] Sicherungen älter als $KEEP_DAYS Tage entfernen …"
find backups -name 'db_*.sql.gz' -mtime +"$KEEP_DAYS" -exec rm {} \;
find backups -name 'uploads_*.tar.gz' -mtime +"$KEEP_DAYS" -exec rm {} \;

echo "[$STAMP] Fertig: backups/db_$STAMP.sql.gz, backups/uploads_$STAMP.tar.gz"
