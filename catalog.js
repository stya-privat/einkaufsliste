// Kategorien, Listen und Artikelkatalog
export const CATEGORIES = {
  obst:        { name: 'Obst & Gemüse', icon: '🥦' },
  brot:        { name: 'Brot & Backwaren', icon: '🥖' },
  fleisch:     { name: 'Fleisch & Wurst', icon: '🥩' },
  fisch:       { name: 'Fisch', icon: '🐟' },
  milch:       { name: 'Milch, Käse & Eier', icon: '🧀' },
  fruehstueck: { name: 'Frühstück & Aufstrich', icon: '🍯' },
  kaffee:      { name: 'Kaffee & Tee', icon: '☕' },
  vorrat:      { name: 'Nudeln, Reis & Vorrat', icon: '🍝' },
  konserven:   { name: 'Konserven & Saucen', icon: '🥫' },
  gewuerze:    { name: 'Öl, Essig & Gewürze', icon: '🧂' },
  backen:      { name: 'Backzutaten', icon: '🧁' },
  suess:       { name: 'Süßes & Snacks', icon: '🍫' },
  getraenke:   { name: 'Getränke', icon: '🥤' },
  tk:          { name: 'Tiefkühl', icon: '❄️' },
  haushalt:    { name: 'Haushalt & Putzen', icon: '🧽' },
  koerper:     { name: 'Körperpflege', icon: '🧴' },
  haare:       { name: 'Haare', icon: '💇' },
  zahn:        { name: 'Mund & Zähne', icon: '🪥' },
  kosmetik:    { name: 'Kosmetik', icon: '💄' },
  gesundheit:  { name: 'Gesundheit', icon: '💊' },
  baby:        { name: 'Baby', icon: '👶' },
  tier:        { name: 'Tierbedarf', icon: '🐾' },
  werkzeug:    { name: 'Werkzeug', icon: '🔨' },
  schrauben:   { name: 'Schrauben & Befestigung', icon: '🔩' },
  holz:        { name: 'Holz & Baustoffe', icon: '🪵' },
  farbe:       { name: 'Farbe & Tapete', icon: '🎨' },
  elektro:     { name: 'Elektro & Licht', icon: '💡' },
  sanitaer:    { name: 'Bad & Sanitär', icon: '🚿' },
  garten:      { name: 'Garten & Pflanzen', icon: '🌱' },
  sonstiges:   { name: 'Sonstiges', icon: '📦' },
};

const ALL = Object.keys(CATEGORIES);
const withRest = (first) => [...first, ...ALL.filter(c => !first.includes(c) && c !== 'sonstiges'), 'sonstiges'];

// Reihenfolge = typischer Laufweg im Laden. In den Einstellungen änderbar.
export const LISTS = {
  discounter: {
    name: 'Aldi & Co.', sub: 'Aldi, Lidl, Penny, Netto', icon: '🛒', color: '#1f6feb',
    retailers: ['aldi', 'lidl', 'penny', 'netto', 'norma'],
    order: withRest(['brot', 'obst', 'milch', 'fleisch', 'fisch', 'fruehstueck', 'kaffee', 'vorrat', 'konserven', 'gewuerze', 'backen', 'suess', 'getraenke', 'tk', 'haushalt', 'koerper', 'zahn', 'haare', 'tier']),
  },
  supermarkt: {
    name: 'Rewe & Co.', sub: 'Rewe, Edeka, Kaufland', icon: '🧺', color: '#d6336c',
    retailers: ['edeka', 'rewe', 'kaufland', 'globus', 'marktkauf', 'tegut'],
    order: withRest(['obst', 'brot', 'fleisch', 'fisch', 'milch', 'fruehstueck', 'kaffee', 'vorrat', 'konserven', 'gewuerze', 'backen', 'suess', 'getraenke', 'tk', 'haushalt', 'koerper', 'zahn', 'haare', 'tier']),
  },
  drogerie: {
    name: 'Drogerie', sub: 'dm, Rossmann, Müller', icon: '🧴', color: '#9c36b5',
    retailers: ['dm', 'rossmann', 'müller', 'mueller', 'budni'],
    order: withRest(['koerper', 'haare', 'zahn', 'kosmetik', 'gesundheit', 'baby', 'haushalt', 'tier', 'suess', 'getraenke']),
  },
  baumarkt: {
    name: 'Baumarkt', sub: 'OBI, Hornbach, Bauhaus, toom', icon: '🛠️', color: '#e8590c',
    retailers: ['obi', 'hornbach', 'bauhaus', 'toom', 'hagebau', 'globus baumarkt'],
    order: withRest(['werkzeug', 'schrauben', 'holz', 'farbe', 'elektro', 'sanitaer', 'garten', 'haushalt']),
  },
};

// name|kategorie|emoji|listen (d=discounter s=supermarkt r=drogerie b=baumarkt), Listen = wo es als Startvorschlag erscheint
const RAW = `
Äpfel|obst|🍎|ds
Bananen|obst|🍌|ds
Birnen|obst|🍐|ds
Orangen|obst|🍊|ds
Mandarinen|obst|🍊|ds
Zitronen|obst|🍋|ds
Limetten|obst|🍋|s
Weintrauben|obst|🍇|ds
Erdbeeren|obst|🍓|ds
Heidelbeeren|obst|🫐|ds
Himbeeren|obst|🍓|s
Kiwi|obst|🥝|ds
Ananas|obst|🍍|s
Mango|obst|🥭|s
Melone|obst|🍈|s
Avocado|obst|🥑|ds
Tomaten|obst|🍅|ds
Cherrytomaten|obst|🍅|ds
Gurke|obst|🥒|ds
Paprika|obst|🫑|ds
Zucchini|obst|🥒|ds
Aubergine|obst|🍆|s
Karotten|obst|🥕|ds
Kartoffeln|obst|🥔|ds
Süßkartoffeln|obst|🍠|s
Zwiebeln|obst|🧅|ds
Rote Zwiebeln|obst|🧅|s
Knoblauch|obst|🧄|ds
Ingwer|obst|🫚|s
Salat|obst|🥬|ds
Eisbergsalat|obst|🥬|d
Rucola|obst|🥬|s
Feldsalat|obst|🥬|s
Spinat|obst|🥬|s
Brokkoli|obst|🥦|ds
Blumenkohl|obst|🥦|s
Champignons|obst|🍄|ds
Frühlingszwiebeln|obst|🧅|s
Lauch|obst|🥬|s
Sellerie|obst|🥬|s
Kürbis|obst|🎃|s
Mais|obst|🌽|s
Radieschen|obst|🥕|s
Petersilie|obst|🌿|s
Basilikum|obst|🌿|s
Schnittlauch|obst|🌿|s
Kräuter|obst|🌿|s
Brot|brot|🍞|ds
Toastbrot|brot|🍞|ds
Brötchen|brot|🥖|ds
Aufbackbrötchen|brot|🥖|d
Baguette|brot|🥖|ds
Vollkornbrot|brot|🍞|s
Croissants|brot|🥐|s
Brezeln|brot|🥨|ds
Wraps|brot|🌯|ds
Knäckebrot|brot|🍘|d
Kuchen|brot|🍰|s
Hackfleisch|fleisch|🥩|ds
Hähnchenbrust|fleisch|🍗|ds
Hähnchenschenkel|fleisch|🍗|s
Putenbrust|fleisch|🍗|s
Schnitzel|fleisch|🥩|ds
Steak|fleisch|🥩|s
Rinderhack|fleisch|🥩|s
Bratwurst|fleisch|🌭|ds
Würstchen|fleisch|🌭|ds
Wiener|fleisch|🌭|d
Speck|fleisch|🥓|ds
Schinken|fleisch|🥓|ds
Kochschinken|fleisch|🥓|ds
Salami|fleisch|🍕|ds
Aufschnitt|fleisch|🥓|ds
Leberwurst|fleisch|🥓|s
Lachs|fisch|🐟|ds
Räucherlachs|fisch|🐟|s
Thunfisch|konserven|🐟|ds
Garnelen|fisch|🦐|s
Fischstäbchen|tk|🐟|d
Milch|milch|🥛|ds
Hafermilch|milch|🥛|ds
Butter|milch|🧈|ds
Margarine|milch|🧈|d
Eier|milch|🥚|ds
Joghurt|milch|🥣|ds
Naturjoghurt|milch|🥣|ds
Griechischer Joghurt|milch|🥣|s
Quark|milch|🥣|ds
Skyr|milch|🥣|ds
Müllermilch|milch|🥛|ds
Proteindrink|milch|🥤|ds
Proteinpudding|milch|🍮|ds
Protein-Joghurt|milch|🥣|ds
Magerquark|milch|🥣|ds
Proteinriegel|suess|🍫|dsr
Proteinpulver|gesundheit|💪|r
Sahne|milch|🥛|ds
Schmand|milch|🥛|ds
Crème fraîche|milch|🥛|s
Frischkäse|milch|🧀|ds
Käse|milch|🧀|ds
Gouda|milch|🧀|ds
Mozzarella|milch|🧀|ds
Feta|milch|🧀|ds
Parmesan|milch|🧀|s
Reibekäse|milch|🧀|ds
Camembert|milch|🧀|s
Halloumi|milch|🧀|s
Pudding|milch|🍮|d
Hefe|backen|🧁|s
Tofu|milch|🧊|s
Müsli|fruehstueck|🥣|ds
Haferflocken|fruehstueck|🥣|ds
Cornflakes|fruehstueck|🥣|d
Marmelade|fruehstueck|🍓|ds
Honig|fruehstueck|🍯|ds
Nutella|fruehstueck|🍫|ds
Erdnussbutter|fruehstueck|🥜|s
Kaffee|kaffee|☕|ds
Kaffeebohnen|kaffee|☕|ds
Kaffeepads|kaffee|☕|d
Kaffeekapseln|kaffee|☕|s
Tee|kaffee|🍵|ds
Kakao|kaffee|🍫|s
Nudeln|vorrat|🍝|ds
Spaghetti|vorrat|🍝|ds
Reis|vorrat|🍚|ds
Couscous|vorrat|🍚|s
Linsen|vorrat|🫘|s
Mehl|backen|🌾|ds
Zucker|backen|🍬|ds
Backpulver|backen|🧁|s
Vanillezucker|backen|🧁|s
Dosentomaten|konserven|🥫|ds
Passierte Tomaten|konserven|🥫|ds
Tomatenmark|konserven|🥫|ds
Kidneybohnen|konserven|🫘|ds
Kichererbsen|konserven|🫘|s
Mais (Dose)|konserven|🌽|d
Ketchup|konserven|🍅|ds
Mayonnaise|konserven|🥚|ds
Senf|konserven|🌭|ds
Pesto|konserven|🌿|ds
Brühe|konserven|🍲|ds
Kokosmilch|konserven|🥥|s
Sojasauce|konserven|🍶|s
Olivenöl|gewuerze|🫒|ds
Sonnenblumenöl|gewuerze|🌻|ds
Essig|gewuerze|🧴|ds
Salz|gewuerze|🧂|ds
Pfeffer|gewuerze|🧂|ds
Paprikapulver|gewuerze|🌶️|s
Gewürze|gewuerze|🧂|s
Schokolade|suess|🍫|ds
Chips|suess|🍟|ds
Kekse|suess|🍪|ds
Gummibärchen|suess|🍬|ds
Nüsse|suess|🥜|ds
Studentenfutter|suess|🥜|d
Popcorn|suess|🍿|s
Eis|tk|🍦|ds
Pizza|tk|🍕|ds
Tiefkühlgemüse|tk|🥦|ds
Pommes|tk|🍟|ds
Beeren (TK)|tk|🫐|d
Wasser|getraenke|💧|ds
Sprudel|getraenke|💧|ds
Apfelsaft|getraenke|🧃|ds
Orangensaft|getraenke|🧃|ds
Cola|getraenke|🥤|ds
Limo|getraenke|🥤|d
Bier|getraenke|🍺|ds
Wein|getraenke|🍷|ds
Rotwein|getraenke|🍷|s
Weißwein|getraenke|🥂|s
Sekt|getraenke|🍾|s
Klopapier|haushalt|🧻|dr
Küchenrolle|haushalt|🧻|dr
Taschentücher|haushalt|🤧|dr
Spülmittel|haushalt|🧽|dr
Spülmaschinentabs|haushalt|🧼|dr
Waschmittel|haushalt|🧺|dr
Weichspüler|haushalt|🧺|r
Müllbeutel|haushalt|🗑️|dr
Alufolie|haushalt|📜|d
Frischhaltefolie|haushalt|📜|d
Backpapier|haushalt|📜|d
Schwämme|haushalt|🧽|r
Allzweckreiniger|haushalt|🧴|r
WC-Reiniger|haushalt|🚽|r
Glasreiniger|haushalt|🪟|r
Entkalker|haushalt|🧴|r
Kerzen|haushalt|🕯️|d
Batterien|haushalt|🔋|dr
Duschgel|koerper|🧴|r
Seife|koerper|🧼|r
Handseife|koerper|🧼|r
Bodylotion|koerper|🧴|r
Handcreme|koerper|🧴|r
Deo|koerper|🧴|r
Sonnencreme|koerper|☀️|r
Rasierer|koerper|🪒|r
Rasierschaum|koerper|🪒|r
Wattepads|kosmetik|⚪|r
Wattestäbchen|kosmetik|⚪|r
Abschminktücher|kosmetik|🧻|r
Gesichtscreme|kosmetik|🧴|r
Make-up|kosmetik|💄|r
Mascara|kosmetik|💄|r
Nagellackentferner|kosmetik|💅|r
Shampoo|haare|🧴|r
Spülung|haare|🧴|r
Haarspray|haare|💇|r
Haargel|haare|💇|r
Haarkur|haare|💇|r
Zahnpasta|zahn|🪥|r
Zahnbürste|zahn|🪥|r
Zahnseide|zahn|🦷|r
Mundspülung|zahn|🦷|r
Pflaster|gesundheit|🩹|r
Vitamine|gesundheit|💊|r
Kopfschmerztabletten|gesundheit|💊|r
Taschentuchbox|haushalt|🤧|r
Tampons|koerper|🌸|r
Binden|koerper|🌸|r
Windeln|baby|👶|r
Feuchttücher|baby|👶|r
Katzenfutter|tier|🐱|dr
Hundefutter|tier|🐶|d
Katzenstreu|tier|🐱|dr
Schrauben|schrauben|🔩|b
Dübel|schrauben|🔩|b
Nägel|schrauben|📌|b
Kabelbinder|schrauben|🔗|b
Haken|schrauben|🪝|b
Silikon|sanitaer|🧴|b
Klebeband|werkzeug|📦|b
Panzertape|werkzeug|📦|b
Malerkrepp|farbe|🎨|b
Wandfarbe|farbe|🪣|b
Pinsel|farbe|🖌️|b
Farbrolle|farbe|🖌️|b
Abdeckfolie|farbe|📜|b
Spachtelmasse|farbe|🪣|b
Schleifpapier|werkzeug|📄|b
Bohrer|werkzeug|🪛|b
Akkuschrauber|werkzeug|🪛|b
Schraubendreher|werkzeug|🪛|b
Hammer|werkzeug|🔨|b
Zollstock|werkzeug|📏|b
Wasserwaage|werkzeug|📏|b
Arbeitshandschuhe|werkzeug|🧤|b
Glühbirnen|elektro|💡|b
LED-Lampe|elektro|💡|b
Verlängerungskabel|elektro|🔌|b
Mehrfachsteckdose|elektro|🔌|b
Blumenerde|garten|🌱|b
Pflanzen|garten|🪴|b
Dünger|garten|🌱|b
Blumentopf|garten|🪴|b
Rasensamen|garten|🌾|b
Gartenschlauch|garten|🚿|b
Holzlatten|holz|🪵|b
Holzleim|holz|🪵|b
Duschkopf|sanitaer|🚿|b
`;

export const CATALOG = RAW.trim().split('\n').map(l => {
  const [name, cat, emoji, lists] = l.split('|');
  return { name, cat, emoji, lists: lists || '' };
});

const LIST_CODES = { d: 'discounter', s: 'supermarkt', r: 'drogerie', b: 'baumarkt' };
// Typische Grundbedarfe zuerst vorschlagen
const STAPLES = ['Milch', 'Müllermilch', 'Proteindrink', 'Skyr', 'Proteinpudding', 'Magerquark', 'Brot', 'Butter', 'Eier', 'Bananen', 'Äpfel', 'Tomaten', 'Gurke', 'Käse', 'Joghurt', 'Paprika', 'Zwiebeln',
  'Kartoffeln', 'Nudeln', 'Kaffee', 'Hackfleisch', 'Hähnchenbrust', 'Wasser', 'Klopapier', 'Brötchen', 'Salat', 'Karotten', 'Sahne', 'Quark',
  'Duschgel', 'Shampoo', 'Zahnpasta', 'Deo', 'Wattepads', 'Spülmittel', 'Waschmittel', 'Schrauben', 'Dübel', 'Blumenerde', 'Glühbirnen', 'Klebeband'];
const rank = (n) => { const i = STAPLES.indexOf(n); return i < 0 ? 999 : i; };
export const defaultSuggestions = (listId) => {
  const ids = listId === 'food' ? ['discounter', 'supermarkt'] : [listId];
  return CATALOG.filter(c => [...c.lists].some(k => ids.includes(LIST_CODES[k]))).sort((a, b) => rank(a.name) - rank(b.name));
};

export const norm = (s) => (s || '').toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

const byNorm = new Map(CATALOG.map(c => [norm(c.name), c]));
export const catalogEntry = (name) => byNorm.get(norm(name));

// Kategorie raten: exakter Treffer, sonst Teilwort (z. B. "Bio-Milch" -> Milch)
export function guessCategory(name, learned = {}) {
  const n = norm(name);
  if (learned[n]) return learned[n];
  const exact = byNorm.get(n);
  if (exact) return exact.cat;
  let best = null;
  for (const [k, c] of byNorm) {
    if (k.length >= 3 && (n.includes(k) || (n.length >= 4 && k.includes(n)))) {
      if (!best || k.length > best.k.length) best = { k, c };
    }
  }
  return best ? best.c.cat : 'sonstiges';
}

export const emojiFor = (name, cat) => catalogEntry(name)?.emoji || CATEGORIES[cat]?.icon || '📦';
