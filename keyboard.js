// Blätter (#sheet) über der Bildschirmtastatur halten.
// iOS verkleinert beim Einblenden der Tastatur nur den sichtbaren Bereich (visualViewport), nicht die Seite:
// ein unten verankertes Blatt läge sonst hinter der Tastatur, sobald sein Inhalt kürzer wird.
const vv = window.visualViewport;
const sheet = document.getElementById('sheet');
const panel = sheet?.querySelector('.sheet-panel');
const MIN_KEYBOARD = 120; // px; kleinere Unterschiede stammen von Browserleisten

const isField = (el) => !!el?.matches?.('input, textarea, select, [contenteditable="true"]') && sheet.contains(el);

function update() {
  const field = document.activeElement;
  const open = isField(field) && Math.abs(vv.scale - 1) < 0.01
    && document.documentElement.clientHeight - vv.height > MIN_KEYBOARD;
  const opening = open && !sheet.classList.contains('kb');
  sheet.classList.toggle('kb', open);
  if (!open) { sheet.style.removeProperty('--vv-top'); sheet.style.removeProperty('--vv-height'); return; }
  sheet.style.setProperty('--vv-top', `${vv.offsetTop}px`);
  sheet.style.setProperty('--vv-height', `${vv.height}px`);
  if (opening) reveal(field);
}

// Nur das Blatt scrollen, nicht die Seite dahinter
function reveal(field) {
  const f = field.getBoundingClientRect(); const p = panel.getBoundingClientRect();
  const gap = 70; // Platz für die Pfeil-/Häkchenleiste über der iOS-Tastatur
  if (f.bottom > p.bottom - gap) panel.scrollTop += f.bottom - p.bottom + gap;
  else if (f.top < p.top + 20) panel.scrollTop -= p.top + 20 - f.top;
}

if (vv && panel) {
  vv.addEventListener('resize', update);
  vv.addEventListener('scroll', update);
  document.addEventListener('focusin', (e) => { update(); if (sheet.classList.contains('kb') && isField(e.target)) reveal(e.target); });
  document.addEventListener('focusout', () => setTimeout(update, 100)); // Wechsel zwischen Feldern abwarten
}
