// Notion-Export (Markdown & CSV / HTML, als ZIP oder Einzeldateien) und andere Dateien in Rezepte umwandeln.
import { parseRecipeText } from './recipes-core.js';

// Minimaler ZIP-Leser (Store + Deflate) mit DecompressionStream, Notion packt Exporte teils verschachtelt.
async function inflate(bytes) {
  const ds = new DecompressionStream('deflate-raw');
  const out = new Response(new Blob([bytes]).stream().pipeThrough(ds));
  return new Uint8Array(await out.arrayBuffer());
}

export async function readZip(buf) {
  const u8 = new Uint8Array(buf); const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 66000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Keine gültige ZIP-Datei');
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const files = []; const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true); const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true); const xlen = dv.getUint16(p + 30, true); const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true); const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const lnlen = dv.getUint16(off + 26, true); const lxlen = dv.getUint16(off + 28, true);
    const start = off + 30 + lnlen + lxlen; const raw = u8.subarray(start, start + csize);
    files.push({ name, read: () => method === 0 ? Promise.resolve(raw) : method === 8 ? inflate(raw) : Promise.reject(new Error('Format nicht unterstützt')) });
  }
  return files;
}

// Notion-HTML in Text mit Zeilen und Überschriften umwandeln
function htmlToText(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style').forEach(e => e.remove());
  const title = doc.querySelector('h1.page-title, h1, title')?.textContent?.trim() || '';
  const lines = [];
  // Datenbank-Eigenschaften (Tabelle oben auf der Seite)
  doc.querySelectorAll('table.properties tr').forEach(tr => {
    const k = tr.querySelector('th')?.textContent?.trim(); const v = tr.querySelector('td')?.textContent?.trim();
    if (k && v) lines.push(`${k}: ${v}`);
  });
  const walk = (el) => {
    for (const c of el.children) {
      if (c.matches('table.properties, header h1.page-title')) continue;
      if (/^H[1-6]$/.test(c.tagName)) lines.push('', '## ' + c.textContent.trim());
      else if (c.tagName === 'LI') lines.push('- ' + c.textContent.trim().replace(/\s+/g, ' '));
      else if (c.tagName === 'P') { const t = c.textContent.trim(); if (t) lines.push(t); }
      else walk(c);
    }
  };
  walk(doc.body);
  return { title, text: lines.join('\n') };
}

function mdToText(md) {
  const title = md.match(/^#\s+(.+)$/m)?.[1]?.trim() || '';
  // Notion-Links und Bilder entfernen, Fettdruck vereinfachen
  const text = md.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1').replace(/^>\s?/gm, '');
  return { title, text };
}

const cleanName = (name) => name.split('/').pop().replace(/\.(md|html?|txt)$/i, '').replace(/\s+[0-9a-f]{32}$/i, '').trim();

// Dateien (ZIP, .md, .html, .txt) -> Liste möglicher Rezepte
export async function recipesFromFiles(fileList, onProgress = () => {}) {
  const docs = [];
  const handle = async (name, bytes) => {
    if (/\.zip$/i.test(name)) {
      for (const f of await readZip(bytes)) if (/\.(md|html?|txt|zip)$/i.test(f.name) && !f.name.includes('__MACOSX')) await handle(f.name, await f.read());
      return;
    }
    const txt = new TextDecoder().decode(bytes);
    if (/\.html?$/i.test(name)) docs.push({ file: name, ...htmlToText(txt) });
    else if (/\.(md|txt)$/i.test(name)) docs.push({ file: name, ...mdToText(txt) });
  };
  for (const f of fileList) { onProgress(`Lese ${f.name}…`); await handle(f.name, new Uint8Array(await f.arrayBuffer())); }
  return docs.map(d => {
    const title = d.title || cleanName(d.file);
    const r = parseRecipeText(d.text.replace(/^#\s+.+$/m, ''), { title });
    return { ...r, title, _raw: d.text, _file: d.file };
  }).filter(r => r.ingredients.length || r.steps.length);
}
