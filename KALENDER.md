# Familienkalender

Gemeinsamer Kalender für **Nadja, Marian und Valentin** in der Familien-App (Bereich 📅 *Kalender* oben im Umschalter).

## Was er kann

- **Termine** als Liste (nächste Monate, nach Tagen) und als **Monatsansicht**; Tippen auf einen Tag zeigt dessen Termine.
- **Für wen?** Jede Person hat eine Farbe (Nadja pink, Marian blau, Valentin orange). Ohne Auswahl gilt der Termin für die ganze Familie (lila). Oben lässt sich nach Personen filtern.
- **Schnelleingabe:** einfach tippen, z. B.
  - „Kinderarzt Valentin morgen 10:30“
  - „Elternabend Marian Do 19-21 Uhr“
  - „Schwimmen mit Valentin und Nadja Mi 15 Uhr“
  - „Oma Geburtstag 3.2.“ (dann „Jedes Jahr“ wählen)
  Darunter steht, was erkannt wurde; Enter öffnet den fertig ausgefüllten Termin.
- **Wiederholungen:** jede Woche, alle 2 Wochen, jeden Monat, jedes Jahr, optional mit Enddatum; einzelne Tage einer Serie löschbar.
- **Ganztägig und mehrtägig** (z. B. Urlaub), Ort (mit Kartenlink), Notiz.
- **📤 Als .ics:** jeden Termin auch ohne Google-Sync in den iPhone-Kalender übernehmen.
- **Offline:** wie die Einkaufsliste; Änderungen werden nachsynchronisiert.

## Google Kalender (Zwei-Wege-Sync)

Der Sync läuft **auf GitHub** (Action „Kalender mit Google synchronisieren“, alle ~10 Minuten), nicht auf dem iPhone. Dadurch braucht in der App niemand ein Google-Login, und es funktioniert auch, wenn die App geschlossen ist.

- Alle App-Termine landen im Google-Kalender **„Familie“**, mit Personen im Titel, z. B. „Kinderarzt (Valentin)“, und in der Farbe der Person.
- Was ihr in Google (oder im iPhone-Kalender mit Google-Konto) im Kalender **„Familie“** anlegt, ändert oder löscht, erscheint in der App. Namen im Titel („Schwimmen Valentin“) werden als Personen erkannt.
- **Optional:** Termine aus euren **persönlichen** Google-Kalendern, die **#familie** im Titel oder in der Beschreibung haben, werden in der App angezeigt (nur lesend, 📥).
- Unten im Kalender steht, wann zuletzt synchronisiert wurde.

### Einrichtung (einmalig, ca. 15 Minuten)

1. **Google Calendar API einschalten** (im selben Google-Projekt wie Firebase):
   <https://console.cloud.google.com/apis/library/calendar-json.googleapis.com?project=einkaufsliste-87fe0> → *Aktivieren*.
2. **Schlüssel für das Dienstkonto holen:** Firebase-Konsole → ⚙️ *Projekteinstellungen* → *Dienstkonten* → *Neuen privaten Schlüssel generieren*. Es wird eine JSON-Datei heruntergeladen. In der Datei steht bei `client_email` eine Adresse wie `firebase-adminsdk-xxxxx@einkaufsliste-87fe0.iam.gserviceaccount.com`. Die Datei ist geheim: nicht ins Repo legen, nicht weitergeben.
3. **Kalender „Familie“ anlegen:** <https://calendar.google.com> → links bei *Weitere Kalender* ＋ → *Neuen Kalender erstellen* → Name „Familie“, Zeitzone Berlin.
   - In dessen *Einstellungen und Freigabe* → *Für bestimmte Personen freigeben* → die `client_email` aus Schritt 2 hinzufügen mit **„Änderungen an Terminen vornehmen“**.
   - Ebenso den Partner bzw. die Partnerin mit „Änderungen an Terminen vornehmen“ hinzufügen, damit ihr beide den Kalender in Google seht.
   - Weiter unten bei *Kalender integrieren* die **Kalender-ID** kopieren (endet auf `@group.calendar.google.com`).
4. **Secrets bei GitHub eintragen:** Repo → *Settings* → *Secrets and variables* → *Actions* → *New repository secret*:
   | Name | Inhalt |
   |---|---|
   | `GOOGLE_SERVICE_ACCOUNT` | kompletter Inhalt der JSON-Datei aus Schritt 2 |
   | `HOUSEHOLD_ID` | Haushalts-Code aus der App (⚙️ Einstellungen → *Gemeinsam nutzen*) |
   | `GCAL_FAMILY_ID` | Kalender-ID aus Schritt 3 |
5. **Firestore-Regeln aktualisieren:** Firebase-Konsole → *Firestore Database* → *Regeln* → Inhalt von `firestore.rules` einfügen → *Veröffentlichen* (neu ist der Block `events`).
6. **Testen:** Repo → *Actions* → „Kalender mit Google synchronisieren“ → *Run workflow*. Danach steht unten im App-Kalender „synchronisiert vor … Min.“.

**Optional: Termine mit #familie aus persönlichen Kalendern.** Den eigenen Google-Kalender (Einstellungen → Freigabe) für die `client_email` mit „Alle Termindetails anzeigen“ freigeben und ein weiteres Secret `GCAL_IMPORTS` anlegen, z. B.:

```json
[{"calendarId": "eure.adresse@gmail.com", "label": "Nadja", "tag": "#familie", "who": ["nadja"]}]
```

(`who` = wer standardmäßig betroffen ist, falls kein Name im Termin steht; mehrere Kalender als weitere Einträge.)

### Gut zu wissen

- Synchronisiert werden Termine von 60 Tagen zurück bis ca. 13 Monate voraus.
- Wird derselbe Termin zwischen zwei Sync-Läufen in der App **und** in Google geändert, gewinnt die App.
- Serien, die in der App angelegt wurden: In Google gelöschte einzelne Tage werden übernommen; in Google *verschobene* einzelne Tage einer App-Serie nicht. Serien, die in Google angelegt wurden, erscheinen in der App als einzelne Termine.
- Testen ohne Google: `cd scripts/calendar-sync && npm install && node test.mjs`.
