// Haushaltsbuch: Kategorien, Konten und eingebaute Zuordnungsregeln.
// Reines ES-Modul ohne Browser-Abhängigkeiten, damit es auch im Bank-Abruf-Skript (Node) läuft.

// group: 'fix' (Fixkosten), 'var' (Alltag), 'kind', 'extra' (unregelmäßig), 'spar'
// kind: 'out' Ausgabe (zählt ins Budget), 'in' Einnahme, 'skip' nicht mitzählen
export const CATEGORIES = [
  // Fixkosten
  { id: 'wohnen', name: 'Wohnen (Miete/Kredit)', icon: '🏠', group: 'fix', kind: 'out', budget: 0 },
  { id: 'nebenkosten', name: 'Strom, Gas & Wasser', icon: '⚡', group: 'fix', kind: 'out', budget: 180 },
  { id: 'telefon', name: 'Internet & Handy', icon: '📶', group: 'fix', kind: 'out', budget: 80 },
  { id: 'versicherung', name: 'Versicherungen', icon: '🛡️', group: 'fix', kind: 'out', budget: 150 },
  { id: 'abos', name: 'Abos & Streaming', icon: '📺', group: 'fix', kind: 'out', budget: 50 },
  { id: 'mobil', name: 'Auto & Mobilität', icon: '🚗', group: 'fix', kind: 'out', budget: 250 },
  // Alltag
  { id: 'lebensmittel', name: 'Lebensmittel', icon: '🛒', group: 'var', kind: 'out', budget: 700 },
  { id: 'drogerie', name: 'Drogerie & Körperpflege', icon: '🧴', group: 'var', kind: 'out', budget: 80 },
  { id: 'essen', name: 'Essen gehen & Lieferdienst', icon: '🍕', group: 'var', kind: 'out', budget: 150 },
  { id: 'gesundheit', name: 'Gesundheit & Apotheke', icon: '💊', group: 'var', kind: 'out', budget: 50 },
  { id: 'kleidung', name: 'Kleidung & Schuhe', icon: '👕', group: 'var', kind: 'out', budget: 100 },
  { id: 'haushalt', name: 'Haushalt & Einrichtung', icon: '🛋️', group: 'var', kind: 'out', budget: 80 },
  { id: 'baumarkt', name: 'Haus, Garten & Baumarkt', icon: '🔨', group: 'var', kind: 'out', budget: 60 },
  { id: 'technik', name: 'Elektronik & Technik', icon: '💻', group: 'var', kind: 'out', budget: 50 },
  { id: 'freizeit', name: 'Freizeit & Hobbys', icon: '🎳', group: 'var', kind: 'out', budget: 100 },
  { id: 'bildung', name: 'Bücher & Bildung', icon: '📚', group: 'var', kind: 'out', budget: 30 },
  // Kind
  { id: 'kind_betreuung', name: 'Kita, Schule & Betreuung', icon: '🏫', group: 'kind', kind: 'out', budget: 250 },
  { id: 'kind_bedarf', name: 'Kind: Kleidung & Bedarf', icon: '🧸', group: 'kind', kind: 'out', budget: 80 },
  { id: 'kind_spielzeug', name: 'Kind: Spielzeug & Hobbys', icon: '🪁', group: 'kind', kind: 'out', budget: 50 },
  // Unregelmäßig
  { id: 'urlaub', name: 'Urlaub & Reisen', icon: '✈️', group: 'extra', kind: 'out', budget: 200 },
  { id: 'geschenke', name: 'Geschenke & Feiern', icon: '🎁', group: 'extra', kind: 'out', budget: 60 },
  { id: 'gebuehren', name: 'Gebühren, Steuern & Zinsen', icon: '🏦', group: 'extra', kind: 'out', budget: 20 },
  { id: 'spenden', name: 'Spenden', icon: '🤝', group: 'extra', kind: 'out', budget: 0 },
  { id: 'sonstiges', name: 'Sonstiges', icon: '📦', group: 'extra', kind: 'out', budget: 50 },
  // Sparen
  { id: 'sparen', name: 'Sparen & Anlegen', icon: '🐷', group: 'spar', kind: 'out', budget: 0 },
  // Nicht budgetrelevant
  { id: 'einnahmen', name: 'Gehalt & Einnahmen', icon: '💶', group: 'in', kind: 'in', budget: 0 },
  { id: 'kindergeld', name: 'Kindergeld & Zuschüsse', icon: '👶', group: 'in', kind: 'in', budget: 0 },
  { id: 'erstattung', name: 'Erstattungen & Rücksendungen', icon: '↩️', group: 'in', kind: 'in', budget: 0 },
  { id: 'umbuchung', name: 'Umbuchung zw. eigenen Konten', icon: '🔁', group: 'skip', kind: 'skip', budget: 0 },
  { id: 'fremd', name: 'Nicht unser Haushalt', icon: '🚫', group: 'skip', kind: 'skip', budget: 0 },
];

export const GROUPS = {
  fix: 'Fixkosten', var: 'Alltag', kind: 'Valentin', extra: 'Unregelmäßig', spar: 'Sparen',
  in: 'Einnahmen', skip: 'Nicht mitgezählt',
};

export const DEFAULT_ACCOUNTS = [
  { id: 'giro', name: 'Girokonto', icon: '🏦', type: 'giro', format: 'auto' },
  { id: 'paypal', name: 'PayPal', icon: '🅿️', type: 'paypal', format: 'paypal' },
  { id: 'milesmore', name: 'Miles & More Kreditkarte', icon: '✈️', type: 'kreditkarte', format: 'auto' },
  { id: 'amex', name: 'American Express', icon: '💳', type: 'kreditkarte', format: 'amex' },
];

// Lieferadresse, deren Amazon-Bestellungen zum Haushalt gehören.
export const DEFAULT_AMAZON_ADDRESS = 'Fürstenbergstraße 13, Reutlingen';

// Eingebaute Regeln für Buchungen: Suchbegriffe (Kleinschreibung, ohne Umlaute, siehe normText)
// im Empfänger + Verwendungszweck. Eigene Regeln haben immer Vorrang.
// Reihenfolge zählt: die erste passende Regel gewinnt.
export const BUILTIN_RULES = [
  // Umbuchungen zwischen eigenen Konten (sonst würden Kreditkarten- und PayPal-Käufe doppelt zählen)
  { cat: 'umbuchung', any: ['kreditkartenabrechnung', 'american express europe', 'amex europe', 'americanexpress', 'paypal europe', 'paypal (europe)', 'paypal europe s.a.r.l', 'dkb visa', 'miles & more kreditkarte', 'miles and more kreditkarte', 'abrechnung kreditkarte', 'kartenabrechnung', 'umbuchung', 'uebertrag', 'eigene konten', 'lastschrift einzug zahlung danke', 'zahlung erhalten', 'zahlung - danke', 'zahlung danke', 'bankgutschrift auf paypal', 'allgemeine abbuchung - bankkonto', 'abbuchung vom bankkonto', 'bankkonto (lastschrift)'], account: null },
  // Einnahmen
  { cat: 'kindergeld', any: ['familienkasse', 'kindergeld', 'elterngeld', 'l-bank'], dir: 'in' },
  { cat: 'einnahmen', any: ['gehalt', 'lohn/gehalt', 'lohn ', 'bezuege', 'entgelt', 'besoldung'], dir: 'in' },
  { cat: 'erstattung', any: ['erstattung', 'rueckerstattung', 'gutschrift', 'refund', 'rueckzahlung', 'krankenkasse'], dir: 'in' },
  // Lebensmittel
  { cat: 'lebensmittel', any: ['rewe', 'edeka', 'e center', 'e-center', 'marktkauf', 'kaufland', 'aldi', 'lidl', 'penny', 'netto', 'norma', 'tegut', 'alnatura', 'denns', 'basic bio', 'globus', 'real ', 'baeckerei', 'backhaus', 'metzgerei', 'wochenmarkt', 'hofladen', 'getraenke', 'flink', 'picnic', 'knuspr', 'hellofresh'] },
  // Drogerie
  { cat: 'drogerie', any: ['dm-drogerie', 'dm drogerie', 'dm fil', 'rossmann', 'mueller', 'muller handels', 'douglas', 'friseur', 'barber'] },
  // Essen gehen
  { cat: 'essen', any: ['lieferando', 'wolt', 'uber eats', 'mcdonald', 'burger king', 'subway', 'restaurant', 'pizzeria', 'cafe ', 'gaststaette', 'kebab', 'doener', 'starbucks', 'vapiano', 'eiscafe', 'imbiss'] },
  // Gesundheit
  { cat: 'gesundheit', any: ['apotheke', 'docmorris', 'shop apotheke', 'shop-apotheke', 'arzt', 'zahnarzt', 'praxis', 'klinik', 'optiker', 'fielmann', 'physiotherapie'] },
  // Mobilität
  { cat: 'mobil', any: ['aral', 'shell', 'esso', 'jet tankstelle', 'total energies', 'totalenergies', 'agip', 'avia', 'tankstelle', 'bft ', 'omv', 'db vertrieb', 'deutsche bahn', 'bahn.de', 'naldo', 'rsv reutlingen', 'vvs', 'flixbus', 'parkhaus', 'parken', 'easypark', 'parkster', 'kfz-steuer', 'kfz steuer', 'atu', 'a.t.u', 'werkstatt', 'adac', 'autohaus', 'tuev', 'dekra', 'waschstrasse', 'ladestation', 'enbw mobility', 'ionity'] },
  // Nebenkosten
  { cat: 'nebenkosten', any: ['fairenergie', 'fairnetz', 'stadtwerke', 'enbw', 'e.on', 'eon energie', 'vattenfall', 'yello', 'tibber', 'ostrom', 'octopus energy', 'gasversorgung', 'wasserversorgung', 'abfall', 'muellgebuehr', 'rundfunk', 'ard zdf', 'beitragsservice'] },
  // Telefon & Internet
  { cat: 'telefon', any: ['telekom', 'vodafone', 'o2 ', 'telefonica', '1&1', '1und1', 'congstar', 'freenet', 'unitymedia', 'kabel bw', 'fraenk', 'winsim', 'drillisch', 'aldi talk', 'lidl connect'] },
  // Abos
  { cat: 'abos', any: ['netflix', 'spotify', 'disney', 'amazon prime', 'prime video', 'amazon digital', 'audible', 'apple.com/bill', 'apple services', 'itunes', 'google play', 'google one', 'youtube premium', 'dazn', 'sky deutschland', 'wow tv', 'icloud', 'microsoft 365', 'chatgpt', 'openai', 'anthropic', 'claude.ai', 'kindle unlimited', 'tonies', 'zeitung', 'spiegel', 'abo '] },
  // Versicherungen
  { cat: 'versicherung', any: ['versicherung', 'allianz', 'huk', 'axa', 'ergo', 'debeka', 'devk', 'wgv', 'wuerttembergische', 'sv sparkassenvers', 'r+v', 'generali', 'signal iduna', 'gothaer', 'barmenia', 'hanse merkur', 'hansemerkur', 'cosmos direkt', 'check24 versicherung', 'haftpflicht', 'hausrat'] },
  // Wohnen
  { cat: 'wohnen', any: ['miete', 'hausgeld', 'wohnungsbau', 'gwg reutlingen', 'darlehen', 'tilgung', 'baufinanzierung', 'grundsteuer'] },
  // Kind
  { cat: 'kind_betreuung', any: ['kita', 'kindergarten', 'kinderhaus', 'kindertages', 'tagesmutter', 'kinderbetreuung', 'hort', 'grundschule', 'schulgeld', 'elternbeitrag', 'essensgeld', 'mittagessen schule', 'musikschule', 'babysitter'] },
  { cat: 'kind_bedarf', any: ['babywalz', 'baby walz', 'jako-o', 'jakoo', 'kinderschuhe', 'mytoys', 'windeln', 'babymarkt', 'kids'] },
  { cat: 'kind_spielzeug', any: ['smyths', 'toys r us', 'spielwaren', 'lego', 'playmobil', 'mueller spielwaren', 'tonies', 'kinderturnen', 'schwimmkurs', 'turnverein'] },
  // Kleidung
  { cat: 'kleidung', any: ['zalando', 'h&m', 'h & m', 'c&a', 'c & a', 'zara', 'primark', 'about you', 'deichmann', 'snipes', 'breuninger', 'peek & cloppenburg', 'esprit', 'tk maxx', 'tkmaxx', 'decathlon', 'intersport', 'outletcity', 'outlet city', 'hugo boss', 'adidas', 'nike', 'vinted'] },
  // Haushalt & Einrichtung
  { cat: 'haushalt', any: ['ikea', 'xxxlutz', 'xxx lutz', 'moemax', 'segmueller', 'poco', 'jysk', 'depot', 'tchibo', 'nanu-nana', 'action ', 'woolworth', 'kik ', 'home24', 'westwing', 'wmf'] },
  // Baumarkt
  { cat: 'baumarkt', any: ['obi ', 'obi markt', 'hornbach', 'bauhaus', 'toom', 'hagebau', 'globus baumarkt', 'dehner', 'pflanzen', 'gartencenter', 'blumen'] },
  // Technik
  { cat: 'technik', any: ['mediamarkt', 'media markt', 'saturn', 'cyberport', 'notebooksbilliger', 'alternate', 'apple store', 'conrad', 'otto.de', 'gravis'] },
  // Freizeit
  { cat: 'freizeit', any: ['kino', 'cineplex', 'kinopolis', 'theater', 'eventim', 'ticketmaster', 'freizeitpark', 'europa-park', 'europapark', 'zoo', 'wilhelma', 'schwimmbad', 'hallenbad', 'freibad', 'therme', 'fitness', 'mcfit', 'urban sports', 'verein', 'museum', 'steam', 'playstation', 'nintendo'] },
  // Bildung
  { cat: 'bildung', any: ['thalia', 'osiander', 'hugendubel', 'buchhandlung', 'volkshochschule', 'vhs ', 'udemy'] },
  // Urlaub
  { cat: 'urlaub', any: ['booking.com', 'airbnb', 'hotel', 'expedia', 'lufthansa', 'eurowings', 'ryanair', 'condor', 'tui ', 'check24 reise', 'ferienwohnung', 'holidaycheck', 'center parcs'] },
  // Geschenke
  { cat: 'geschenke', any: ['geschenk', 'blume 2000', 'fleurop', 'gutschein'] },
  // Spenden
  { cat: 'spenden', any: ['spende', 'unicef', 'aerzte ohne grenzen', 'caritas', 'diakonie', 'brot fuer die welt'] },
  // Gebühren & Steuern
  { cat: 'gebuehren', any: ['kontofuehrung', 'entgelt kontofuehrung', 'zinsen', 'sollzins', 'gebuehr', 'finanzamt', 'stadt reutlingen', 'auslandseinsatzentgelt', 'fremdwaehrung', 'jahresbeitrag', 'kartenpreis'] },
  // Sparen
  { cat: 'sparen', any: ['sparplan', 'depot ', 'trade republic', 'scalable', 'comdirect depot', 'tagesgeld', 'bausparkasse', 'lbs ', 'schwaebisch hall', 'wuestenrot', 'sparkonto'] },
];

// Amazon-Produkttitel -> Kategorie (erste passende Regel gewinnt)
export const AMAZON_RULES = [
  { cat: 'kind_bedarf', any: ['windel', 'pampers', 'feuchttuecher', 'baby', 'kinder', 'kids', 'junge', 'jungen', 'kleinkind', 'schnuller', 'trinklernbecher', 'kindersitz', 'buggy', 'kinderwagen', 'body ', 'strampler', 'schulranzen', 'brotdose'] },
  { cat: 'kind_spielzeug', any: ['lego', 'playmobil', 'duplo', 'spielzeug', 'puzzle', 'tonie', 'toniebox', 'brettspiel', 'kuscheltier', 'pluesch', 'spielset', 'bausteine', 'hot wheels', 'paw patrol', 'ravensburger', 'haba ', 'bauernhof', 'feuerwehr', 'malbuch', 'knete', 'play-doh', 'bobby car', 'laufrad'] },
  { cat: 'lebensmittel', any: ['kaffee', 'espresso', 'tee ', 'schokolade', 'nudeln', 'muesli', 'olivenoel', 'gewuerz', 'snack', 'riegel', 'wasser ', 'getraenk', 'saft', 'honig', 'nuesse'] },
  { cat: 'drogerie', any: ['shampoo', 'duschgel', 'zahnpasta', 'zahnbuerste', 'deo', 'creme', 'rasierer', 'rasierklinge', 'sonnencreme', 'waschmittel', 'spuelmaschinentabs', 'spuelmittel', 'toilettenpapier', 'kuechenrolle', 'muellbeutel', 'reiniger', 'putzmittel', 'pflaster', 'kosmetik', 'parfum', 'haar'] },
  { cat: 'gesundheit', any: ['vitamin', 'nahrungsergaenzung', 'fieberthermometer', 'blutdruck', 'erste hilfe', 'magnesium', 'probiotik'] },
  { cat: 'technik', any: ['usb', 'kabel', 'ladegeraet', 'akku', 'batterie', 'kopfhoerer', 'bluetooth', 'hdmi', 'adapter', 'festplatte', 'ssd', 'speicherkarte', 'sd-karte', 'maus', 'tastatur', 'monitor', 'router', 'wlan', 'smartphone', 'iphone', 'ipad', 'huelle', 'case ', 'echo ', 'alexa', 'fire tv', 'kindle', 'powerbank', 'lautsprecher', 'drucker', 'toner', 'patrone', 'gluehbirne', 'led '] },
  { cat: 'bildung', any: ['buch', 'taschenbuch', 'gebundene ausgabe', 'roman', 'ratgeber', 'lernen', 'kalender 20'] },
  { cat: 'kleidung', any: ['t-shirt', 'shirt', 'hose', 'jeans', 'pullover', 'jacke', 'socken', 'schuhe', 'sneaker', 'unterwaesche', 'kleid', 'muetze', 'handschuhe', 'schal', 'gürtel', 'guertel'] },
  { cat: 'baumarkt', any: ['schraube', 'duebel', 'bohrer', 'werkzeug', 'akkuschrauber', 'garten', 'pflanze', 'erde ', 'duenger', 'rasen', 'farbe ', 'pinsel', 'silikon', 'klebeband', 'kabelbinder'] },
  { cat: 'haushalt', any: ['kueche', 'topf', 'pfanne', 'messer', 'teller', 'glas', 'tasse', 'aufbewahrung', 'box ', 'korb', 'kissen', 'decke', 'bettwaesche', 'handtuch', 'lampe', 'vorhang', 'teppich', 'regal', 'staubsauger', 'wasserfilter', 'kaffeemaschine', 'mixer', 'thermos'] },
  { cat: 'freizeit', any: ['fahrrad', 'camping', 'zelt', 'yoga', 'fitness', 'hantel', 'wandern', 'rucksack', 'ball ', 'spiel ', 'playstation', 'nintendo', 'switch'] },
  { cat: 'geschenke', any: ['geschenk', 'gutschein', 'geschenkpapier', 'geschenkbox', 'geburtstag'] },
];

export const catById = (id, custom = []) => CATEGORIES.find(c => c.id === id) || custom.find(c => c.id === id);
