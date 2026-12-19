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

## Verträge & Fristen (`vertraege.html`, 📑 oben in der Einkaufsliste)

- **Verträge:** Versicherungen, Strom/Gas, Handy/Internet, Abos, Mitgliedschaften … mit Betrag, Zahlungsintervall, Konto, Laufzeit und Kündigungsfrist. Vorlagen mit typischen Fristen.
- **Kündigungsfrist automatisch berechnet:** aus Vertragsbeginn + Mindestlaufzeit (oder aktuellem Laufzeitende), Verlängerung und Frist. „👍 Behalten“ schiebt die Erinnerung auf die nächste Laufzeit, „✂️ Gekündigt“ merkt das Vertragsende.
- **Fristen:** TÜV, Ausweise, Steuererklärung, Zahnarzt … einmalig oder wiederkehrend; „Erledigt“ setzt die nächste Fälligkeit.
- **Anstehend:** was jetzt zu tun ist (je nach Vorlauf), Zahl am App-Symbol, Export aller Fristen als Kalenderdatei (.ics) mit Erinnerungen.
- **Fixkosten:** pro Monat/Jahr, nach Bereich, Konto und Person, Preiserhöhungen werden mitgeschrieben.
- **Kündigungsschreiben:** Vorlage mit Vertragsnummer und Termin, kopieren oder als E-Mail.
- Daten liegen unter `households/{Haushalts-Code}/contracts` (gleicher Code wie die Einkaufsliste). Nach dem Update die Regeln aus `firestore.rules` neu veröffentlichen.
- Tests der Fristberechnung: `node vertraege/logic.test.mjs`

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
| `vertraege.html`, `vertraege/` | Verträge & Fristen (Logik in `logic.js`) |
| `vendor/` | Firebase SDK 13.5.1 (lokal, damit es offline lädt) |
