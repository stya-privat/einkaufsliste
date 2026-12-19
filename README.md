# Einkaufsliste (Family-App, Teil 1)

Web-App für iPhone (zum Home-Bildschirm hinzufügen), gemeinsam nutzbar auf mehreren Geräten.

- **4 Listen:** Discounter, Supermarkt, Drogerie, Baumarkt
- **Große Kacheln:** antippen = erledigt, lange drücken = Menge/Notiz/Kategorie ändern
- **Menge direkt eintippen:** „3 Joghurt“, „Hack 500g“, „Milch 1,5 l“. Nochmal antippen erhöht die Menge
- **Vorschläge:** häufig gekaufte Artikel zuerst, dann typische Grundbedarfe
- **Sortiert nach Ladenweg:** Kategorien in Laufreihenfolge, pro Liste in den Einstellungen änderbar
- **Angebote:** täglich aktualisiert (GitHub Action, Daten von marktguru), Hinweis + Badge wenn eure häufigen Artikel im Angebot sind; 🏷️ direkt an den Kacheln
- **Kundenkarten:** Links zu den Händler-Apps und Screenshot des eigenen Kundenkarten-Codes (offline)
- **Offline:** App-Dateien per Service Worker, Listen über den Offline-Cache von Firestore; Änderungen werden nachsynchronisiert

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
| `vendor/` | Firebase SDK 13.5.1 (lokal, damit es offline lädt) |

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
