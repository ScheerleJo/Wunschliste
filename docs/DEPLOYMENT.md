# Wunschbaum auf Proxmox betreiben

Ziel: `https://wunschbaum.basislager.cloud`. Der Weg dorthin:
Cloudflare → Nginx Proxy Manager → Docker-Container in einem LXC auf Proxmox.

```
Internet ─▶ Cloudflare ─▶ Router ─▶ Nginx Proxy Manager ─▶ LXC "wunschbaum" :3000
                                                             ├─ app (API + Web)
                                                             └─ db  (PostgreSQL)
```

---

## 1. LXC-Container in Proxmox anlegen

**Create CT** mit diesen Einstellungen:

| Einstellung | Wert |
|---|---|
| Template | Debian 12 (Bookworm) |
| Unprivileged container | ✅ ja |
| Hostname | `wunschbaum` |
| Disk | 16 GB |
| CPU | 2 Cores |
| Memory | 2048 MB (Swap 512 MB) |
| Netzwerk | feste IP im Heimnetz, z. B. `192.168.1.50/24` |

Danach unter **Options → Features** die Häkchen **nesting** und **keyctl** setzen.
Ohne sie läuft Docker im LXC nicht. Dann den Container starten.

> Alternativ geht auch eine VM (Debian 12). Das ist etwas schwerer, aber Docker läuft dort ohne LXC-Features.

## 2. Docker installieren

In der Konsole des Containers (als root):

```bash
apt update && apt -y upgrade
apt -y install ca-certificates curl git
curl -fsSL https://get.docker.com | sh
docker run --rm hello-world     # Test: sollte "Hello from Docker!" zeigen
```

## 3. Code holen

```bash
mkdir -p /opt && cd /opt
git clone https://github.com/scheerlejo/wunschliste.git wunschbaum
cd wunschbaum                      # Branch main
```

Ist das Repository privat, fragt Git nach Benutzername und Passwort. Als Passwort brauchst du ein
**GitHub Personal Access Token** (GitHub → Settings → Developer settings → Fine-grained tokens,
nur Lesezugriff auf dieses eine Repository).

## 4. Konfiguration (`.env`)

```bash
cp .env.example .env
nano .env
```

Mindestens diese Werte setzen:

```bash
APP_URL=https://wunschbaum.basislager.cloud
BETTER_AUTH_SECRET=...        # erzeugen mit: openssl rand -base64 32
POSTGRES_PASSWORD=...         # erzeugen mit: openssl rand -hex 24
APP_ENV=prod                  # bestimmt die Volume-Namen, Dev-Stack: dev
APP_PORT=3000
IP_HEADERS=cf-connecting-ip   # Cloudflare (orange Wolke) davor; ohne Cloudflare: x-real-ip
FONTAWESOME_PACKAGE_TOKEN=... # fontawesome.com → Konto → Package Tokens (nur zum Bauen nötig)

SMTP_HOST=smtp.ionos.de
SMTP_PORT=587
SMTP_USER=postfach@deine-domain.de
SMTP_PASS=...
MAIL_FROM="Wunschbaum <postfach@deine-domain.de>"
```

`DATABASE_URL` und `UPLOAD_DIR` setzt die `docker-compose.yml` selbst (die Datenbank-Adresse wird aus `POSTGRES_PASSWORD` gebildet, Sonderzeichen im Passwort sind erlaubt), die Zeilen aus der Vorlage werden ignoriert.

**Zu `APP_ENV`:** Die Volumes heißen fest `sv-wunschbaum_<APP_ENV>_db` und `sv-wunschbaum_<APP_ENV>_uploads`, unabhängig vom
Ordner- bzw. Stack-Namen. Wird der Stack umbenannt, findet er seine Daten also wieder. Fehlt `APP_ENV`, bricht `docker compose`
mit einer Meldung ab, statt still leere Volumes anzulegen. In Komodo `APP_ENV` in den Environment-Variablen des Stacks setzen.

**Zu `FONTAWESOME_PACKAGE_TOKEN`:** Die Icons kommen aus Font Awesome Pro. Beim `docker compose up -d --build` wird
der Token als *Build-Secret* an `pnpm install` übergeben. Er landet nicht im fertigen Image, nicht in dessen Verlauf und
nicht in den Logs. Ohne gültigen Token, z. B. nach Ablauf des Abos, schlägt ein neuer Build fehl. Ein bereits laufender
Container arbeitet weiter.

**Zu Mails und Spam:** Die App verschickt außer Anmelde- und Passwort-Mails nur wenige Benachrichtigungen
(Geburtstage, Event-Erinnerungen, auf Wunsch „wenige Wünsche frei“). Jede davon hat einen Abmelde-Link und die Header
`List-Unsubscribe`/`List-Unsubscribe-Post`, sodass Gmail & Co. „Abbestellen“ direkt anbieten. Ob Mails im Spam landen,
hängt vor allem an der Absender-Domain: SPF, DKIM und DMARC sollten beim Mail-Anbieter eingerichtet sein. Prüfen lässt
sich das z. B. mit <https://www.mail-tester.com> (Testmail mit `pnpm mail:test` an die angezeigte Adresse schicken).

**Zu `APP_TIMEZONE`:** Ein Job in der App prüft stündlich, ob Geburtstags- oder Event-Erinnerungen fällig sind, und
verschickt sie ab 9 Uhr Ortszeit. Was schon verschickt wurde, steht in der Tabelle `reminder_log`, deshalb kommt nach
einem Neustart nichts doppelt. Es braucht keinen zusätzlichen Container oder Cronjob.

**Zu `IP_HEADERS`:** Die App braucht die echte IP der Besucher, um Login-Versuche zu begrenzen.
Bei *Besucher → Cloudflare → Nginx Proxy Manager → App* steht sie nur in `cf-connecting-ip`.
`x-real-ip` enthält hier die IP von Cloudflare. Ohne Cloudflare (graue Wolke) ist es genau umgekehrt.
Den Header kann jeder mitschicken, der die App ohne Umweg über Cloudflare erreicht. Mit `cf-connecting-ip` sollten
App-Port und Proxy Manager deshalb nur über Cloudflare erreichbar sein (z. B. Firewall nur für Cloudflare-IPs offen
oder ein Cloudflare Tunnel).

> **Wichtig:** `APP_URL` muss exakt die Adresse sein, unter der die App aufgerufen wird (mit `https://`,
> ohne `/` am Ende). Sonst schlägt die Anmeldung fehl („Invalid origin“).

## 5. Starten

```bash
docker compose up -d --build     # der erste Build dauert ein paar Minuten
docker compose ps                # app und db sollten "healthy" sein
docker compose logs -f app       # Strg+C beendet nur die Anzeige
```

In den Logs sollte stehen:

```
Wunschbaum-API läuft auf http://localhost:3000
✉️  Mailserver smtp.ionos.de:587 erreichbar, Absender: Wunschbaum <…>
```

Mailversand testen:

```bash
docker compose exec app pnpm mail:test deine-adresse@example.com
```

## 6. Cloudflare

Unter **DNS → Records**:

| Typ | Name | Inhalt | Proxy |
|---|---|---|---|
| A | `wunschbaum` | deine öffentliche IP | 🟠 Proxied |

Falls du für andere Dienste schon einen DynDNS-Namen nutzt, kannst du stattdessen einen
**CNAME** `wunschbaum` → `dein-dyndns-name` anlegen.

Unter **SSL/TLS → Overview** den Modus **Full (strict)** wählen.
Dafür braucht der Nginx Proxy Manager ein gültiges Zertifikat (Schritt 7).

## 7. Nginx Proxy Manager

**Hosts → Proxy Hosts → Add Proxy Host**

*Details:*
- Domain Names: `wunschbaum.basislager.cloud` (nach dem Tippen mit **Enter** bestätigen, sodass ein „Kärtchen“ entsteht)
- Scheme: `http`
- Forward Hostname / IP: IP des LXC, z. B. `192.168.1.50`
- Forward Port: `3000`
- ✅ Block Common Exploits

*SSL:*
- Request a new SSL Certificate (Let's Encrypt)
- ✅ Force SSL, ✅ HTTP/2 Support
- Hinter dem Cloudflare-Proxy klappt die Bestätigung am zuverlässigsten mit
  **Use a DNS Challenge → Cloudflare** und einem Cloudflare-API-Token
  (Berechtigung *Zone → DNS → Edit*, nur für `basislager.cloud`).

*Advanced* – **unbedingt eintragen**, sonst scheitern Bild-Uploads über 1 MB:

```nginx
client_max_body_size 20m;
```

Prüfen: Der Proxy Host muss in der Liste **grün („Online“)** sein. Ist er rot, ist meist die Zertifikatsanforderung
gescheitert (Mauszeiger über den Status zeigt den Grund). Dann zuerst ohne SSL speichern, das Zertifikat separat unter
*SSL Certificates* per DNS-Challenge anlegen und danach zuordnen.

## 7b. Lokaler DNS (optional, z. B. Pi-hole)

Damit Geräte im Heimnetz nicht den Umweg über Cloudflare nehmen, `wunschbaum.basislager.cloud` lokal auf die IP des
**Nginx Proxy Managers** zeigen lassen (nicht auf den Wunschbaum-LXC).

Achtung: Ein normaler „Local DNS Record“ in Pi-hole setzt nur die IPv4-Adresse. Die **IPv6-Adressen von Cloudflare**
werden weiter durchgereicht, und Browser bevorzugen IPv6. Deshalb besser in Pi-hole unter
*Settings → All settings → Miscellaneous → `misc.dnsmasq_lines`* eintragen
(Pi-hole v5: Datei `/etc/dnsmasq.d/99-wunschbaum.conf`, danach `pihole restartdns`):

```
address=/wunschbaum.basislager.cloud/<IP-des-NPM>
```

Prüfen mit `nslookup wunschbaum.basislager.cloud`: Es darf nur noch die lokale IP erscheinen.

## 8. Erstes Konto anlegen

**Gleich nach dem Start**, bevor du den Link weitergibst:
`https://wunschbaum.basislager.cloud/registrieren` öffnen und dein Konto anlegen.

Nur das allererste Konto braucht keine Einladung. Danach geht die Registrierung nur noch über
Einladungslinks aus einer Gruppe.

Danach:
1. Gruppe anlegen, z. B. „Familie Scheerle“.
2. Einladungslink erstellen und zuerst an dich selbst schicken.
3. In einem privaten Browserfenster testen, ob die Registrierung über den Link klappt.

## 8b. Admin-Konto (optional)

Unter `https://wunschbaum.basislager.cloud/admin` gibt es eine Administration für alle Benutzer, Gruppen,
Kinderprofile, Events, Einladungen und Teilen-Links. Sie ist nirgends in der App verlinkt und hat **eigene Konten**,
die **nur auf dem Server** angelegt werden können:

```bash
docker compose exec app pnpm admin create admin@deine-domain.de      # fragt nach dem Passwort (mind. 12 Zeichen)
docker compose exec app pnpm admin password admin@deine-domain.de    # Passwort ändern, alle Admin-Sitzungen enden
docker compose exec app pnpm admin list                              # Admins anzeigen
docker compose exec app pnpm admin delete admin@deine-domain.de
```

- Nimm eine andere Adresse bzw. ein anderes Passwort als für dein normales Konto.
- Nach 5 falschen Passwörtern ist die Admin-Anmeldung 15 Minuten gesperrt (pro IP und pro Adresse).
  Dafür muss `IP_HEADERS` richtig gesetzt sein (siehe oben).
- Die Admin-Sitzung läuft nach 12 Stunden ab.
- Reservierungen und Wichtel-Zuordnungen zeigt die Administration bewusst nicht an.

## 9. Backups

```bash
cd /opt/wunschbaum
sh scripts/backup.sh             # einmal von Hand testen
ls -lh backups/
```

Täglich um 3:15 Uhr per Cron (`crontab -e`):

```cron
15 3 * * * cd /opt/wunschbaum && sh scripts/backup.sh >> backups/backup.log 2>&1
```

Das Skript sichert die Datenbank und alle Bilder nach `/opt/wunschbaum/backups` und löscht Sicherungen,
die älter als 30 Tage sind. **Kopiere den Ordner zusätzlich woandershin**, z. B. per Proxmox Backup Server,
auf ein NAS oder durch Sichern des ganzen LXC in Proxmox (Datacenter → Backup).

Wiederherstellen (überschreibt die aktuellen Daten):

```bash
sh scripts/restore.sh backups/db_2026-12-01_0315.sql.gz backups/uploads_2026-12-01_0315.tar.gz
docker compose restart app
```

## 9b. Umzug auf einen anderen Server

1. **Alter Server:** App anhalten, damit sich nichts mehr ändert, und sichern. Die Datenbank muss dabei weiterlaufen:
   ```bash
   docker compose stop app
   sh scripts/backup.sh        # meldet einen FEHLER, falls eine Sicherung leer ist
   ```
2. **Dateien übertragen:** `backups/db_….sql.gz`, `backups/uploads_….tar.gz` und den Inhalt der `.env` auf den neuen
   Server bringen, z. B. mit `scp` oder bei Proxmox-LXC mit `pct pull`/`pct push` über den Host.
3. **Neuer Server:** das Projekt mit **derselben** `.env` einmal starten (z. B. als Stack in Komodo). Danach einspielen:
   ```bash
   docker stop <projekt>-app-1
   gunzip -c db_….sql.gz | docker exec -i <projekt>-db-1 psql -U wunschliste -q wunschliste
   docker start <projekt>-app-1
   docker exec -i <projekt>-app-1 sh -c 'tar -xzf - -C /data' < uploads_….tar.gz
   ```
4. **Umschalten:** Nginx Proxy Manager (und ggf. Pi-hole) auf die neue IP umstellen, testen und Backups per Cron neu einrichten.

## 9c. Development-Stack in Komodo

Neben Produktiv kann ein zweiter Stack (z. B. `sv-wunschbaum_dev`) einen Entwicklungs-Branch bauen. Die Komodo-Konfiguration dafür liegt nicht in diesem Repository. Empfohlen:
- **Getrennt von Prod:** eigene Datenbank und Bilder, eigener Port 3010 und eine eigene Subdomain `wunschbaum-dev.basislager.cloud`.
- **Keine echten Mails:** Alle Mails landen in Mailpit (Port 8025).
- **Automatisch aktuell:** Bei jedem Push auf den Branch deployt er neu, sobald in GitHub der Webhook aus Komodo eingetragen ist.
- **Eigene Geheimnisse:** eigenes `POSTGRES_PASSWORD` und `BETTER_AUTH_SECRET`, nicht die von Produktiv.
- **Eigene Volumes:** `APP_ENV=dev` setzen (Produktiv: `APP_ENV=prod`), sonst teilen sich beide Stacks Datenbank und Bilder.
- **Stack-Destroy löscht keine Volumes:** Ein geändertes `POSTGRES_PASSWORD` wirkt erst bei einem leeren Datenbank-Volume, siehe Fehlersuche.

## 10. Aktualisieren

```bash
cd /opt/wunschbaum
sh scripts/backup.sh             # sicher ist sicher
git pull
docker compose up -d --build
```

Datenbank-Änderungen werden beim Start automatisch eingespielt.

---

## Fehlersuche

| Problem | Ursache / Lösung |
|---|---|
| App startet nicht, „Datenbank-Passwort falsch (28P01)“ | `POSTGRES_PASSWORD` passt nicht zum Passwort, mit dem das Datenbank-Volume beim ersten Start angelegt wurde (spätere Änderungen und Stack-Destroy ändern es nicht). Im Container setzen: `docker compose exec db sh`, dann `psql -U wunschliste -v pw="$POSTGRES_PASSWORD"` und `ALTER USER wunschliste PASSWORD :'pw';`. Bei einer leeren Test-Datenbank geht auch: Stack stoppen, nur ihr Volume löschen, neu deployen |
| Bild-Upload bricht ab, Fehler 413 | `client_max_body_size 20m;` im Nginx Proxy Manager unter *Advanced* fehlt |
| NPM zeigt „Congratulations! … host that isn't set up yet“ | Der Proxy Host ist nicht aktiv: Status rot/grau, Domain nicht als Kärtchen übernommen oder Zertifikat fehlgeschlagen. Eintrag neu anlegen bzw. erst ohne SSL speichern. Test vom PC: `curl -4 -H "Host: wunschbaum.basislager.cloud" http://<IP-des-NPM>` |
| Lokal `SSL_ERROR_UNRECOGNIZED_NAME_ALERT` | Wie oben: Der NPM hat für den Namen keinen aktiven Host bzw. kein Zertifikat |
| Lokal landet man trotz Pi-hole-Eintrag bei Cloudflare | Pi-hole reicht die IPv6-Adressen von Cloudflare durch, siehe Abschnitt 7b |
| Nach dem Login wieder auf der Anmeldeseite | Aufruf über `http://` statt `https://`. Die Anmeldung braucht HTTPS (Force SSL im NPM) |
| Anmeldung klappt nicht, „Invalid origin“ in den Logs | `APP_URL` in `.env` stimmt nicht exakt mit der Adresse im Browser überein; danach `docker compose up -d` |
| Cloudflare-Fehler 521/522 | NPM oder der Container nicht erreichbar: Portweiterleitung 443 im Router? `docker compose ps`? |
| Cloudflare-Fehler 525/526 | SSL-Zertifikat im NPM fehlt oder ist ungültig (Schritt 7), oder der SSL-Modus in Cloudflare passt nicht |
| Fehler 502 vom NPM | Container läuft nicht oder falsche IP/Port im Proxy Host: `docker compose ps`, `curl http://<LXC-IP>:3000/api/health` |
| Mails kommen nicht an | `docker compose exec app pnpm mail:test …` – die Ausgabe erklärt den Fehler |
| Build bricht bei `pnpm install` mit 401/403 von `npm.fontawesome.com` ab | `FONTAWESOME_PACKAGE_TOKEN` in der `.env` fehlt oder ist falsch bzw. abgelaufen |
| Docker startet im LXC nicht | Features **nesting** und **keyctl** in Proxmox aktivieren, Container neu starten |

Logs: `docker compose logs -f app` · Neustart: `docker compose restart app` ·
In die Datenbank schauen: `docker compose exec db psql -U wunschliste`
