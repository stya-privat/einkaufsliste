# Einrichtung – alle Schritte für STYA

Alles andere ist erledigt: Die Bereiche sind zusammengeführt, getestet und laufen. Diese Liste enthält nur noch, was **du selbst** einmalig machen musst, weil es deine Konten betrifft. Reihenfolge so lassen, spätere Schritte brauchen Dinge aus früheren.

Zeitbedarf insgesamt ca. 1 Stunde. Schritte 1–9 am besten am Computer, Schritt 10 auf beiden iPhones.

Du brauchst nebeneinander offen:
- Firebase-Konsole: <https://console.firebase.google.com/project/einkaufsliste-87fe0>
- GitHub-Repo: <https://github.com/stya-privat/einkaufsliste>
- Die App: <https://stya-privat.github.io/einkaufsliste/>

---

## 1. Firebase: E-Mail-Anmeldung einschalten (2 Min.)

Für das Haushaltsbuch (Kontodaten sind nur mit echtem Login sichtbar).

- [ ] Firebase-Konsole → *Build* → **Authentication** → Reiter *Anmeldemethode* → *Neuen Anbieter hinzufügen* → **E-Mail/Passwort** → aktivieren (nur den ersten Schalter, nicht „E-Mail-Link“) → *Speichern*.
- „Anonym“ bleibt wie bisher eingeschaltet (für Einkauf, Kalender usw.).

## 2. Firebase: Regeln einmal veröffentlichen (2 Min.)

Eine einzige Datei für alle Bereiche (Einkauf, Rezepte, Kalender, Pinnwand, Valentin, Verträge, Haushaltsbuch).

- [ ] Im Repo die Datei **`firestore.rules`** öffnen → rechts oben *Copy raw file* (📋).
- [ ] Firebase-Konsole → **Firestore Database** → Reiter *Regeln* → alles markieren, ersetzen durch den kopierten Inhalt → **Veröffentlichen**.

Ab jetzt funktionieren Rezepte, Kalender, Pinnwand, Valentin und Verträge auch gemeinsam auf beiden Handys.

## 3. Firebase: Schlüssel für das Dienstkonto herunterladen (2 Min.)

Damit GitHub im Hintergrund mit Google Kalender (und später der Bank) abgleichen darf. **Eine** Datei reicht für alles.

- [ ] Firebase-Konsole → ⚙️ *Projekteinstellungen* → Reiter **Dienstkonten** → **Neuen privaten Schlüssel generieren** → *Schlüssel generieren*.
- Es wird eine `.json`-Datei heruntergeladen. Darin steht bei `client_email` eine Adresse wie `firebase-adminsdk-xxxxx@einkaufsliste-87fe0.iam.gserviceaccount.com` – die brauchst du in Schritt 5.
- Die Datei ist geheim: nicht ins Repo, nicht per Mail verschicken. Nach Schritt 7 kannst du sie löschen (siehe aber Schritt 11).

## 4. Google: Kalender-Schnittstelle einschalten (1 Min.)

- [ ] <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=einkaufsliste-87fe0> öffnen (mit demselben Google-Konto wie Firebase) → **Aktivieren**.

## 5. Google Kalender „Familie“ anlegen und freigeben (5 Min.)

- [ ] <https://calendar.google.com> → links bei *Weitere Kalender* **＋** → *Neuen Kalender erstellen* → Name **Familie**, Zeitzone Berlin → *Kalender erstellen*.
- [ ] Links beim neuen Kalender ⋮ → *Einstellungen und Freigabe* → *Für bestimmte Personen freigeben* → *Personen hinzufügen*:
  - die `client_email` aus Schritt 3, Berechtigung **„Änderungen an Terminen vornehmen“**
  - Marian (Google-Adresse), ebenfalls „Änderungen an Terminen vornehmen“
- [ ] Weiter unten bei *Kalender integrieren* die **Kalender-ID** kopieren (endet auf `@group.calendar.google.com`).

## 6. Haushalts-Code aus der App holen (1 Min.)

- [ ] App öffnen → ⚙️ → *Gemeinsam nutzen* → Haushalts-Code kopieren.

## 7. GitHub: Geheimnisse eintragen (5 Min.)

Repo → *Settings* → *Secrets and variables* → *Actions* → **New repository secret**, je einmal:

| Name | Inhalt |
|---|---|
| [ ] `GOOGLE_SERVICE_ACCOUNT` | kompletter Inhalt der JSON-Datei aus Schritt 3 (Datei mit einem Texteditor öffnen, alles kopieren) |
| [ ] `HOUSEHOLD_ID` | Haushalts-Code aus Schritt 6 |
| [ ] `GCAL_FAMILY_ID` | Kalender-ID aus Schritt 5 |

**Testen:** Repo → *Actions* → links „Kalender mit Google synchronisieren“ → *Run workflow*. Nach ca. 1 Minute grüner Haken; in der App steht unten im Kalender „synchronisiert vor … Min.“. Ab dann läuft es alle 10 Minuten von selbst.

Optional: Termine aus euren *persönlichen* Google-Kalendern mit **#familie** im Titel in der App anzeigen → siehe [KALENDER.md](KALENDER.md), Abschnitt „Optional“ (Secret `GCAL_IMPORTS`).

## 8. Dropbox-App anlegen (5 Min.)

Für den Bereich 📂 Dokumente. Mit dem Dropbox-Konto, in dem eure Unterlagen liegen.

- [ ] <https://www.dropbox.com/developers/apps> → **Create app** → *Scoped access* → *Full Dropbox* → Name z. B. `Familie STYA` (muss weltweit eindeutig sein, ggf. Zahl anhängen).
- [ ] Reiter **Permissions**: anhaken `account_info.read`, `files.metadata.read`, `files.content.read`, `files.content.write` → unten **Submit**.
- [ ] Reiter **Settings**:
  - *Redirect URIs*: `https://stya-privat.github.io/einkaufsliste/dokumente.html` → **Add**
  - *Allow public clients (Implicit Grant & PKCE)*: **Allow**
  - den **App key** kopieren (das *App secret* wird nicht gebraucht).
- [ ] App-Key eintragen, eine der beiden Möglichkeiten:
  - **einfach:** im Repo `config.js` öffnen → ✏️ → bei `window.DROPBOX_APP_KEY = "";` den Key zwischen die Anführungszeichen → *Commit changes*. (Der Key ist öffentlich und kein Geheimnis.) Dann muss ihn niemand eintippen.
  - oder auf jedem Handy beim ersten Öffnen von 📂 Dokumente in das Feld *App-Key*.

Ausführlich mit Hilfe bei Problemen: [DOKUMENTE.md](DOKUMENTE.md).

## 9. Rezept-Dienst für Import und KI-Wochenplan (10 Min.)

Für 🍳 Rezepte: Links (chefkoch.de), Instagram, Fotos und den KI-Wochenplan. Ohne diesen Schritt gehen Rezepte trotzdem – von Hand, per Text oder Notion-Export.

- [ ] **Claude-API-Schlüssel:** <https://console.anthropic.com> → *API Keys* → *Create Key* → kopieren. Unter *Billing* etwas Guthaben aufladen (z. B. 5 €; ein Import kostet grob 1 Cent, ein Wochenplan wenige Cent).
- [ ] **Cloudflare (kostenlos):** Konto auf <https://dash.cloudflare.com> anlegen. Die **Account ID** notieren (Übersichtsseite rechts unten, oder *Workers & Pages* rechts). Dann oben rechts Profil → *My Profile* → *API Tokens* → *Create Token* → Vorlage **„Edit Cloudflare Workers“** → *Continue to summary* → *Create Token* → Token kopieren.
- [ ] **Ein Passwort ausdenken** für den Dienst (lang, z. B. 4 zufällige Wörter). Das ist der App-Schlüssel.
- [ ] **GitHub-Secrets** (wie in Schritt 7):

| Name | Inhalt |
|---|---|
| [ ] `ANTHROPIC_API_KEY` | Claude-API-Schlüssel |
| [ ] `CLOUDFLARE_API_TOKEN` | Cloudflare-Token |
| [ ] `CLOUDFLARE_ACCOUNT_ID` | Account ID |
| [ ] `RECIPE_APP_KEY` | das ausgedachte Passwort |

- [ ] Repo → *Actions* → „Rezept-Dienst veröffentlichen“ → *Run workflow*. Im Protokoll des Laufs steht am Ende die Adresse, etwa `https://familie-rezepte.<dein-name>.workers.dev` – kopieren.
- Die Adresse und das Passwort trägst du in Schritt 10 einmal in der App ein.

Ausführlich: [REZEPTE.md](REZEPTE.md).

## 10. Auf dem iPhone (10 Min., beide Handys)

- [ ] App in Safari öffnen und einmal neu laden (bzw. vom Home-Bildschirm öffnen, schließen, wieder öffnen), damit die neue Version mit allen Bereichen geladen wird. Oben müssen 8 Bereiche zu sehen sein (die Leiste lässt sich seitlich wischen).
- [ ] Zweites Handy: falls noch nicht geschehen ⚙️ → Haushalts-Code eingeben.
- [ ] **💶 Haushalt:** *Neues Konto erstellen* (E-Mail + Passwort) → Bestätigungs-Mail anklicken → *Haushaltsbuch anlegen* → ⚙️ → Marian per E-Mail einladen. Marian erstellt danach mit genau dieser Adresse ein eigenes Konto und landet automatisch im selben Buch.
- [ ] **📂 Dokumente:** *Mit Dropbox verbinden* → anmelden. Dann im Reiter *Ordner* zum Unterlagen-Ordner → ⚙️ → *„… als Start“*. Auf dem zweiten Handy nur noch verbinden.
- [ ] **🍳 Rezepte:** ⚙️ *KI & Vorlieben* → Adresse und Passwort aus Schritt 9 eintragen → *Testen* → *Speichern*. Gilt automatisch für beide Handys.
- [ ] **👦 Valentin:** Geburtsdatum eintragen; bisher erledigte U-Untersuchungen/Impfungen mit einem Tipp übernehmen. Sein Geburtstag steht dann automatisch im Kalender und unter 🏠 Familie.
- [ ] **🏠 Familie → Geburtstage:** wichtige Geburtstage eintippen („Oma Gisela 12.3.1955“).

## 11. Später, wenn ihr wollt: automatischer Bankabruf

Nicht nötig für den Start – Umsätze lassen sich jederzeit per CSV-Datei importieren (💶 → Import). Der automatische Abruf über Enable Banking braucht eine Registrierung dort und die Freigabe bei jeder Bank. Das machen wir am besten gemeinsam; die Schritte stehen in der [README](README.md#automatischer-bankabruf-vorbereitet-optional). Dafür wird die JSON-Datei aus Schritt 3 noch einmal gebraucht (Secret `FIREBASE_SERVICE_ACCOUNT`, gleicher Inhalt wie `GOOGLE_SERVICE_ACCOUNT`) – also besser noch nicht löschen, falls ihr das bald angeht. Die ID für `FINANCE_ID` steht im Haushaltsbuch unter ⚙️ → *Automatischer Bankabruf*.

---

## Kurzer Gesamttest danach

- [ ] Handy A legt einen Artikel in 🛒 an → erscheint auf Handy B.
- [ ] Termin in 📅 anlegen → nach spätestens 10 Min. im Google-Kalender „Familie“.
- [ ] Notiz an die 🏠 Pinnwand → Handy B zeigt „neu“.
- [ ] 🍳 Rezepte → Import → einen chefkoch.de-Link einfügen → Rezept erscheint.
- [ ] 💶 öffnet nach Login das gemeinsame Haushaltsbuch.
- [ ] 📂 zeigt die Dropbox-Ordner; ein Dokument mit ⭐ markieren → Flugmodus an → Dokument lässt sich trotzdem öffnen.

Wenn irgendwo ein roter Hinweis wie „permission-denied“ steht, ist meist Schritt 2 noch nicht veröffentlicht.
