// Gemeinsamer Bereichs-Umschalter der Familien-App (oben auf jeder Seite).
// Bereiche ohne `page` leben in index.html (app.js), die anderen sind eigene Seiten.
export const MODULES = [
  { id: 'einkauf', icon: '🛒', name: 'Einkauf' },
  { id: 'kalender', icon: '📅', name: 'Kalender' },
  { id: 'familie', icon: '🏠', name: 'Familie' },
  { id: 'valentin', icon: '👦', name: 'Valentin' },
  { id: 'rezepte', icon: '🍳', name: 'Rezepte' },
  { id: 'haushalt', icon: '💶', name: 'Haushalt', page: 'haushalt.html' },
  { id: 'vertraege', icon: '📑', name: 'Verträge', page: 'vertraege.html' },
  { id: 'dokumente', icon: '📂', name: 'Dokumente', page: 'dokumente.html' },
];
export const inAppModule = (id) => MODULES.some(m => m.id === id && !m.page);

// Zeichnet den Umschalter in `nav`.
// current: aktiver Bereich. onSelect(id): nur in index.html, um ohne Neuladen zu wechseln.
// badges: { [id]: Zahl } für kleine rote Zähler.
export function renderModuleNav(nav, current, { onSelect, badges = {} } = {}) {
  nav.replaceChildren();
  for (const m of MODULES) {
    const active = m.id === current;
    const el = document.createElement(!m.page && onSelect ? 'button' : 'a');
    el.className = 'mod' + (active ? ' active' : '');
    if (active) el.setAttribute('aria-current', 'page');
    if (el.tagName === 'A') {
      el.href = m.page || 'index.html';
      if (!m.page) el.addEventListener('click', () => localStorage.setItem('ekl-module', m.id));
    } else el.addEventListener('click', () => onSelect(m.id));
    el.append(m.icon, ' ', m.name);
    const b = !active && badges[m.id];
    if (b) { const s = document.createElement('span'); s.className = 'mod-badge'; s.textContent = b; el.append(s); }
    nav.append(el);
  }
  // aktiven Bereich sichtbar halten, wenn die Leiste scrollt
  const act = nav.querySelector('.active');
  if (act && (act.offsetLeft < nav.scrollLeft || act.offsetLeft + act.offsetWidth > nav.scrollLeft + nav.clientWidth))
    nav.scrollLeft = act.offsetLeft - (nav.clientWidth - act.offsetWidth) / 2;
}
