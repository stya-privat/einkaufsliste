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
| `vendor/` | Firebase SDK 13.5.1 (lokal, damit es offline lädt) |

## Familie: Pinnwand, Geburtstage, Geschenke

Bereich „🏠 Familie“ (`family.js`):

- **Pinnwand**: Notizen füreinander (Farbe, „für“ Nadja/Marian/Valentin, anpinnen, „anzeigen bis“, ❤️). Oben eine Heute-Karte mit Terminen und anstehenden Geburtstagen. Neue Notizen der anderen sind als „neu“ markiert und zählen im Umschalter.
- **Geburtstage**: Schnelleingabe „Oma Gisela 12.3.1955“. Jeder Geburtstag ist ein jährlicher Termin im Familienkalender (`kind: 'birthday'`) und geht damit auch zu Google Kalender, mit Erinnerung 7 Tage (9 Uhr) und 1 Tag vorher (18 Uhr).
- **Geschenke**: Ideen pro Person mit Status 💡 Idee → 🛍️ Gekauft → 🎁 Verschenkt, Preis, Link, Anlass (Geburtstag/Weihnachten). Bleiben in der App, nicht in Google.

Firestore: Pinnwand unter `households/{hid}/notes` – dafür die Regeln aus `firestore.rules` neu veröffentlichen.
