# Familien-App: Einkaufsliste & Familienkalender

Web-App für iPhone (zum Home-Bildschirm hinzufügen), gemeinsam nutzbar auf mehreren Geräten.

- **4 Listen:** Discounter, Supermarkt, Drogerie, Baumarkt
- **Große Kacheln:** antippen = erledigt, lange drücken = Menge/Notiz/Kategorie ändern
- **Menge direkt eintippen:** „3 Joghurt“, „Hack 500g“, „Milch 1,5 l“. Nochmal antippen erhöht die Menge
- **Vorschläge:** häufig gekaufte Artikel zuerst, dann typische Grundbedarfe
- **Sortiert nach Ladenweg:** Kategorien in Laufreihenfolge, pro Liste in den Einstellungen änderbar
- **Angebote:** täglich aktualisiert (GitHub Action, Daten von marktguru), Hinweis + Badge wenn eure häufigen Artikel im Angebot sind; 🏷️ direkt an den Kacheln
- **Kundenkarten:** Links zu den Händler-Apps und Screenshot des eigenen Kundenkarten-Codes (offline)
- **Offline:** App-Dateien per Service Worker, Listen über den Offline-Cache von Firestore; Änderungen werden nachsynchronisiert

## Familienkalender

Gemeinsamer Kalender für Nadja, Marian und Valentin mit Zwei-Wege-Sync zu Google Kalender. Funktionen und Einrichtung: siehe [KALENDER.md](KALENDER.md).

## Valentin-Bereich

Eigener Bereich (👦 im Umschalter oben) mit vier Reitern:

- **Übersicht:** Alter, nächster Geburtstag, was als Nächstes an Vorsorge/Impfungen dran ist, Valentins Termine aus dem Familienkalender (mit Schnell-Knöpfen Kinderarzt, Kita, Schwimmkurs …), Kontakte mit Anruf-Knopf und eine Notiz für Wichtiges (Allergien, Krankenkasse …).
- **Vorsorge:** U1 bis J2 nach dem gelben Heft und die Standardimpfungen nach STIKO-Impfkalender 2026, jeweils mit Datum aus dem Geburtsdatum berechnet. Antippen → als erledigt eintragen (bei U-Untersuchungen mit Größe/Gewicht) oder direkt einen Termin im Familienkalender anlegen. Beim ersten Einrichten lassen sich alle bisher fälligen Punkte auf einmal als erledigt übernehmen.
- **Größen:** aktuelle Kleider-, Schuh- usw. Größen (zum Teilen mit Oma & Co.) und Verlauf von Größe und Gewicht.
- **Ideen:** Geschenkideen nach Anlass (Geburtstag, Weihnachten, Ostern) mit Countdown, Status Idee → gekauft → verschenkt und „Wunschliste teilen“.

Daten liegen in Firestore unter `households/{hid}/valentin`, Termine ganz normal in `households/{hid}/events` (mit Valentin als Person). **Nach dem Einspielen die Regeln aus `firestore.rules` in Firebase neu veröffentlichen.**
## Verträge & Fristen (`vertraege.html`, 📑 oben in der Einkaufsliste)

- **Verträge:** Versicherungen, Strom/Gas, Handy/Internet, Abos, Mitgliedschaften … mit Betrag, Zahlungsintervall, Konto, Laufzeit und Kündigungsfrist. Vorlagen mit typischen Fristen.
- **Kündigungsfrist automatisch berechnet:** aus Vertragsbeginn + Mindestlaufzeit (oder aktuellem Laufzeitende), Verlängerung und Frist. „👍 Behalten“ schiebt die Erinnerung auf die nächste Laufzeit, „✂️ Gekündigt“ merkt das Vertragsende.
- **Fristen:** TÜV, Ausweise, Steuererklärung, Zahnarzt … einmalig oder wiederkehrend; „Erledigt“ setzt die nächste Fälligkeit.
- **Anstehend:** was jetzt zu tun ist (je nach Vorlauf), Zahl am App-Symbol, Export aller Fristen als Kalenderdatei (.ics) mit Erinnerungen.
- **Fixkosten:** pro Monat/Jahr, nach Bereich, Konto und Person, Preiserhöhungen werden mitgeschrieben.
- **Kündigungsschreiben:** Vorlage mit Vertragsnummer und Termin, kopieren oder als E-Mail.
- Daten liegen unter `households/{Haushalts-Code}/contracts` (gleicher Code wie die Einkaufsliste). Nach dem Update die Regeln aus `firestore.rules` neu veröffentlichen.
- Tests der Fristberechnung: `node vertraege/logic.test.mjs`
## Dokumente

Private Unterlagen aus der Familien-Dropbox, wichtige Dokumente griffbereit und offline: siehe [DOKUMENTE.md](DOKUMENTE.md) (Einrichtung der Dropbox-App).

## Einrichtung

1. **Hosting:** Repo auf GitHub (öffentlich), *Settings → Pages → Deploy from branch → main / root*.
2. **Sync (Firebase, kostenlos):**
   - console.firebase.google.com → Projekt anlegen (Analytics aus)
   - *Build → Authentication → Anmeldemethode → Anonym* aktivieren
   - *Build → Firestore Database → Datenbank erstellen* (Standort `eur3` oder `europe-west3`), dann unter *Regeln* den Inhalt von `firestore.rules` einfügen und veröffentlichen
   - *Projekteinstellungen → Meine Apps → Web-App (</>)* hinzufügen und die `firebaseConfig` in `config.js` eintragen
   - Unter *Authentication → Einstellungen → Autorisierte Domains* die GitHub-Pages-Domain (`<name>.github.io`) hinzufügen
3. **Angebote:** In `offers-config.json` die eigene **PLZ** eintragen. Die Action „Angebote aktualisieren“ läuft täglich und kann unter *Actions* auch manuell gestartet werden.
4. **iPhone:** Seite in Safari öffnen → Teilen → „Zum Home-Bildschirm“. Auf dem zweiten iPhone in den Einstellungen (⚙️) den Haushalts-Code eingeben.

## Dateien

| Datei | Zweck |
|---|---|
| `index.html`, `styles.css`, `app.js` | Oberfläche |
| `catalog.js` | Kategorien, Laufreihenfolge, Artikelkatalog mit Emojis |
| `store.js` | Speicherung lokal oder über Firestore |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline & Installation |
| `scripts/fetch-offers.mjs`, `.github/workflows/offers.yml`, `offers-config.json` | Angebote |
| `calendar.js`, `calendar-core.js` | Familienkalender (Oberfläche, Wiederholungen, Schnelleingabe) |
| `scripts/calendar-sync/`, `.github/workflows/calendar-sync.yml` | Google-Kalender-Sync (GitHub Action) |
| `valentin.js`, `valentin-core.js` | Valentin-Bereich (Oberfläche bzw. Vorsorge-Fahrplan) |
| `vertraege.html`, `vertraege/` | Verträge & Fristen (Logik in `logic.js`) |
| `dokumente.html`, `docs/` | Dokumente aus Dropbox (Anleitung `DOKUMENTE.md`, Tests `node --test docs/test/logic.test.mjs`) |
| `vendor/` | Firebase SDK 13.5.1 (lokal, damit es offline lädt) |

## Familie: Pinnwand, Geburtstage, Geschenke

Bereich „🏠 Familie“ (`family.js`):

- **Pinnwand**: Notizen füreinander (Farbe, „für“ Nadja/Marian/Valentin, anpinnen, „anzeigen bis“, ❤️). Oben eine Heute-Karte mit Terminen und anstehenden Geburtstagen. Neue Notizen der anderen sind als „neu“ markiert und zählen im Umschalter.
- **Geburtstage**: Schnelleingabe „Oma Gisela 12.3.1955“. Jeder Geburtstag ist ein jährlicher Termin im Familienkalender (`kind: 'birthday'`) und geht damit auch zu Google Kalender, mit Erinnerung 7 Tage (9 Uhr) und 1 Tag vorher (18 Uhr).
- **Geschenke**: Ideen pro Person mit Status 💡 Idee → 🛍️ Gekauft → 🎁 Verschenkt, Preis, Link, Anlass (Geburtstag/Weihnachten). Bleiben in der App, nicht in Google.

Firestore: Pinnwand unter `households/{hid}/notes` – dafür die Regeln aus `firestore.rules` neu veröffentlichen.
---

# Haushaltsbuch (Family-App, Teil 3)

Eigene Seite `haushalt.html` (💶 oben in der Einkaufsliste). Deutsch, offline-fähig, Sync über Firestore.

- **Login:** echtes Konto mit E-Mail + Passwort und bestätigter E-Mail (nicht nur Haushalts-Code). Mitglieder lädt man unter ⚙️ per E-Mail ein. Zum Ausprobieren gibt es einen Modus „nur dieses Gerät“, dessen Daten beim ersten Anmelden übernommen werden.
- **Kategorien** für eine Familie mit Kind: Fixkosten, Alltag, Valentin (Kita/Schule, Kleidung & Bedarf, Spielzeug & Hobbys), Unregelmäßiges, Sparen; dazu Einnahmen (Gehalt, Kindergeld) und „nicht mitgezählt“ (Umbuchungen, nicht unser Haushalt). Eigene Kategorien und Ausblenden möglich.
- **Budgets:** normales Monatsbudget je Kategorie, pro Monat abweichend (z. B. Dezember), Vorschlag aus den letzten 3 Monaten.
- **Übersicht:** Soll/Ist je Kategorie mit Ampel (✓ im Rahmen, ● schnell/fast voll, ▲ drüber) und Tagesmarkierung, Monatsverlauf der letzten 12 Monate, Tabelle „Monate drüber“.
- **Buchungen:** Filter nach Konto/ohne Kategorie, Suche, Kategorie ändern, „künftig immer so zuordnen“ (eigene Regel), Aufteilen auf mehrere Kategorien, Barausgaben von Hand.
- **Konten:** Girokonto, PayPal, Miles & More Kreditkarte, American Express (änderbar). Kreditkarten- und PayPal-Abbuchungen auf dem Girokonto zählen als Umbuchung, damit nichts doppelt zählt.
- **CSV-Import:** erkennt Sparkasse (CSV-CAMT), Volksbank, DKB, ING und andere Banken sowie PayPal- und Amex-Exporte automatisch; Dubletten werden erkannt.
- **Amazon:** Datenexport „Ihre Bestellungen“ (ZIP) hochladen. Nur Bestellungen an die Lieferadresse **Fürstenbergstraße 13, Reutlingen** zählen; deren Artikel werden Kategorien zugeordnet und die Amazon-Abbuchung wird automatisch aufgeteilt (Bestellnummer im Verwendungszweck oder Betrag + Datum). Bestellungen an andere Adressen (z. B. Eichtal, Metzingen) markieren die Buchung als „Nicht unser Haushalt“.

## Einrichtung Haushaltsbuch

1. Firebase-Konsole → *Authentication → Anmeldemethode* → **E-Mail/Passwort** aktivieren.
2. Den Inhalt von `firestore.rules` unter *Firestore → Regeln* einfügen und veröffentlichen.
3. App öffnen → 💶 → „Neues Konto erstellen“ → E-Mail bestätigen → „Haushaltsbuch anlegen“ → unter ⚙️ den Partner per E-Mail einladen.

## Automatischer Bankabruf (vorbereitet, noch nicht aktiv)

Über [Enable Banking](https://enablebanking.com) (PSD2, Modus „nur eigene Konten“). Zugangsdaten liegen nur als GitHub-Secrets vor, nie in der App.

1. Bei Enable Banking registrieren, eine Anwendung anlegen (Redirect-URL: `https://<pages-domain>/haushalt.html`), Schlüsselpaar erzeugen, eigene Konten verknüpfen.
2. Firebase → *Projekteinstellungen → Dienstkonten* → neuen privaten Schlüssel (JSON) erzeugen.
3. GitHub → *Settings → Secrets and variables → Actions*: `EB_APP_ID`, `EB_PRIVATE_KEY`, `FIREBASE_SERVICE_ACCOUNT` (JSON), `FINANCE_ID` (ID des Haushaltsbuchs).
4. *Actions → „Bank verbinden“*: `banks` (Bank suchen) → `start` (Freigabe-Link öffnen, bei der Bank bestätigen; das Haushaltsbuch zeigt danach einen Code) → `finish` mit dem Code und der Konto-ID (`giro`, `paypal`, `milesmore`, `amex`).
5. *Actions → „Bankumsätze abrufen“* läuft dann täglich. Freigaben laufen nach max. 180 Tagen ab und müssen erneuert werden.

| Datei | Zweck |
|---|---|
| `haushalt.html`, `finance/app.js`, `finance/finance.css` | Oberfläche Haushaltsbuch |
| `finance/data.js` | Kategorien, Standardbudgets, Konten, eingebaute Zuordnungsregeln (Banken & Amazon) |
| `finance/categorize.js`, `finance/logic.js` | Zuordnung, Soll/Ist, Amazon-Abgleich |
| `finance/importers.js` | CSV-Import (Banken, PayPal, Amex), Amazon-Bestellverlauf, ZIP |
| `finance/store.js` | Login und Speicherung (Firestore / lokal) |
| `scripts/bank-sync.mjs`, `scripts/bank-connect.mjs`, `scripts/lib/` | Bankabruf über Enable Banking |
