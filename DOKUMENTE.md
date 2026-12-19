# Dokumente (Dropbox)

Der Bereich **📂 Dokumente** (`dokumente.html`) zeigt eure privaten Unterlagen direkt aus eurer Dropbox.

- **⭐ Griffbereit:** wichtige Dokumente (Ausweise, Versichertenkarten, Impfpass, Garantiebelege …) markieren. Die Liste gilt für euch beide und die Dateien werden auf dem Handy gespeichert, sind also auch **ohne Empfang** da.
- **📁 Ordner:** durch die Dropbox blättern, ab einem gemeinsamen Startordner (z. B. `/Privat/Unterlagen`).
- **🔍 Suchen:** Dropbox-Suche nach Dateinamen (bei bezahlten Dropbox-Tarifen auch im Inhalt). Offline wird in Griffbereit und „zuletzt geöffnet“ gesucht.
- **📷 Hinzufügen:** Foto oder PDF direkt in den aktuellen Ordner hochladen, z. B. einen Kassenbon für die Garantie. Name wird automatisch `2026-12-19 Bezeichnung.jpg`.
- **Anzeigen:** PDF und Bilder direkt in der App, sonst über „Teilen / Sichern“ in einer passenden App öffnen.

## Datenschutz

- Die Dokumente bleiben in der Dropbox. Nichts davon geht in dieses (öffentliche) Repo oder nach Firebase.
- Die Anmeldung läuft direkt zwischen Handy und Dropbox (OAuth mit PKCE, ohne Server und ohne App-Geheimnis). Das Zugangs-Token liegt nur auf dem jeweiligen Gerät.
- Die gemeinsame Griffbereit-Liste und der Startordner liegen als kleine Datei `/.familienapp-dokumente.json` in eurer Dropbox (nur Namen und Pfade).
- Offline-Kopien liegen im Speicher der App auf dem iPhone und sind durch Face ID/Code des Geräts geschützt. „Dropbox trennen“ in ⚙️ löscht sie.

## Einrichtung (einmalig, ca. 5 Minuten)

1. https://www.dropbox.com/developers/apps → **Create app**
   - *Scoped access*, *Full Dropbox*, Name z. B. `Familie STYA` (muss weltweit eindeutig sein).
2. Reiter **Permissions**: anhaken und unten **Submit**:
   `account_info.read`, `files.metadata.read`, `files.content.read`, `files.content.write`
3. Reiter **Settings**:
   - **Redirect URIs:** `https://stya-privat.github.io/einkaufsliste/dokumente.html` → *Add*
   - **Allow public clients (Implicit Grant & PKCE):** *Allow*
   - Den **App key** kopieren (das *App secret* wird nicht gebraucht und gehört nirgends hin).
4. App-Key eintragen, entweder
   - in `config.js` bei `window.DROPBOX_APP_KEY = "…"` (dann muss niemand ihn eintippen; er ist öffentlich und kein Geheimnis), oder
   - beim ersten Öffnen von „Dokumente“ in das Feld *App-Key*.
5. In der App **Mit Dropbox verbinden** und mit dem Dropbox-Konto anmelden, auf beiden Handys.
6. Im Reiter **Ordner** zum Unterlagen-Ordner gehen, dann ⚙️ → **„… als Start“**. Gilt dann für beide.

Die App bleibt im Entwicklungsmodus der Dropbox-App, das reicht für bis zu 500 Konten; eine Freigabe durch Dropbox ist nicht nötig.

**Falls die Rückkehr nach der Anmeldung nicht klappt** (manchmal bei der Home-Bildschirm-App auf iOS): auf der Verbinden-Seite *„1. Code bei Dropbox holen“* tippen, anmelden, den angezeigten Code kopieren und bei *„2. Code einfügen“* einsetzen.

Nutzt ihr zwei getrennte Dropbox-Konten mit einem geteilten Ordner, wählt jeder den geteilten Ordner als Startordner; die Griffbereit-Liste ist dann aber pro Konto getrennt.
