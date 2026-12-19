// Zwei-Wege-Sync zwischen dem Familienkalender der App (Firestore) und Google Kalender.
// Reine Logik ohne Netzwerk: Firestore und Google werden als Adapter übergeben (siehe main.mjs, test.mjs).
import { PEOPLE, FAMILY_GCOLOR, personById, namesOf, isFamily, addDays, dateOf, timeOf } from '../../calendar-core.js';

export const TZ = 'Europe/Berlin';
const PAST_DAYS = 60; const FUTURE_DAYS = 400;

// ---------- Umrechnung ----------
const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
export const berlinLocal = (iso) => fmt.format(new Date(iso)).replace(' ', 'T').slice(0, 16);
export const berlinDate = (ms) => berlinLocal(new Date(ms).toISOString()).slice(0, 10);

const suffixFor = (who) => (who?.length && !isFamily(who) ? ` (${namesOf(who).join(', ')})` : '');
const colorFor = (who) => (who?.length === 1 ? personById(who[0])?.gcolor : who?.length > 1 && !isFamily(who) ? '2' : FAMILY_GCOLOR);
const gTime = (s, allDay, isEnd) => allDay ? { date: isEnd ? addDays(dateOf(s), 1) : dateOf(s) } : { dateTime: `${s}:00`, timeZone: TZ };

export function toGoogle(e) {
  const allDay = !timeOf(e.start);
  const body = {
    summary: (e.title || '') + suffixFor(e.who),
    description: e.notes || '',
    location: e.location || '',
    colorId: colorFor(e.who),
    start: gTime(e.start, allDay, false),
    end: gTime(e.end || e.start, allDay, true),
    extendedProperties: { private: { appId: e.id, rev: String(e.updatedAt || 0), who: (e.who || []).join(',') } },
  };
  // Geburtstage: Erinnerung 7 Tage vorher (9 Uhr) und am Vortag (18 Uhr)
  if (e.kind === 'birthday') body.reminders = { useDefault: false, overrides: [{ method: 'popup', minutes: 7 * 1440 - 9 * 60 }, { method: 'popup', minutes: 1440 - 18 * 60 }] };
  if (e.repeat) {
    const freq = { WEEKLY: 'FREQ=WEEKLY', BIWEEKLY: 'FREQ=WEEKLY;INTERVAL=2', MONTHLY: 'FREQ=MONTHLY', YEARLY: 'FREQ=YEARLY' }[e.repeat];
    const until = e.until ? `;UNTIL=${e.until.replace(/-/g, '')}${allDay ? '' : 'T225959Z'}` : '';
    body.recurrence = [`RRULE:${freq}${until}`];
    if (e.exdates?.length) {
      body.recurrence.push(allDay
        ? `EXDATE;VALUE=DATE:${e.exdates.map(d => d.replace(/-/g, '')).join(',')}`
        : `EXDATE;TZID=${TZ}:${e.exdates.map(d => `${d.replace(/-/g, '')}T${timeOf(e.start).replace(':', '')}00`).join(',')}`);
    }
  } else body.recurrence = [];
  return body;
}

const stripHtml = (s) => (s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();

// Personen aus Google-Daten bestimmen: eigene Markierung > Namen im Titel/Text
export function whoFromGoogle(g) {
  const p = g.extendedProperties?.private;
  if (p && typeof p.who === 'string') return p.who ? p.who.split(',').filter(personById) : [];
  const text = `${g.summary || ''} ${g.description || ''}`;
  return PEOPLE.filter(x => new RegExp(`(^|[^\\p{L}])#?${x.name}([^\\p{L}]|$)`, 'iu').test(text)).map(x => x.id);
}

export function fromGoogle(g, { tag } = {}) {
  const who = whoFromGoogle(g);
  let title = g.summary || '(ohne Titel)';
  const suf = suffixFor(who);
  if (suf && title.endsWith(suf)) title = title.slice(0, -suf.length);
  if (tag) title = title.replace(new RegExp(`\\s*${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'ig'), '').trim() || title;
  const allDay = !!g.start?.date;
  return {
    title,
    who: isFamily(who) ? [] : who,
    start: allDay ? g.start.date : berlinLocal(g.start.dateTime),
    end: allDay ? addDays(g.end?.date || addDays(g.start.date, 1), -1) : berlinLocal(g.end?.dateTime || g.start.dateTime),
    location: g.location || '',
    notes: tag ? stripHtml(g.description).replace(new RegExp(tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), '').trim() : stripHtml(g.description),
    repeat: '',
  };
}

const startDate = (g) => g.start?.date || (g.start?.dateTime ? berlinLocal(g.start.dateTime).slice(0, 10) : null);
const origDate = (g) => g.originalStartTime?.date || (g.originalStartTime?.dateTime ? berlinLocal(g.originalStartTime.dateTime).slice(0, 10) : null);
const safeId = (s) => s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 300);
const hash = (s) => { let x = 5381; for (const c of s) x = ((x * 33) ^ c.charCodeAt(0)) >>> 0; return x.toString(36); };
const gone = (err) => err?.status === 404 || err?.status === 410;

/**
 * Ein Sync-Durchlauf.
 * db:   { list(): Promise<event[]>, set(id, data), patch(id, data), remove(id) }
 * gcal: { list(calId, {timeMin,timeMax}), get(calId,id), insert(calId, body), update(calId, id, body), remove(calId, id) }
 * cfg:  { familyCalendarId, imports: [{ calendarId, label, tag, who }] }
 */
export async function syncOnce({ db, gcal, cfg, now = Date.now(), log = () => {} }) {
  const cal = cfg.familyCalendarId;
  const from = berlinDate(now - PAST_DAYS * 864e5); const to = berlinDate(now + FUTURE_DAYS * 864e5);
  const win = { timeMin: new Date(now - PAST_DAYS * 864e5).toISOString(), timeMax: new Date(now + FUTURE_DAYS * 864e5).toISOString() };
  const stats = { pushed: 0, deletedInGoogle: 0, pulled: 0, deletedInApp: 0, imported: 0 };
  const events = await db.list();
  const touched = new Set();

  // 1) App → Google
  for (const e of events) {
    if (e.src === 'import') continue;
    if (e.deleted) {
      if (e.gcal?.id) { try { await gcal.remove(cal, e.gcal.id); stats.deletedInGoogle++; } catch (err) { if (!gone(err)) throw err; } }
      await db.remove(e.id); e._removed = true; continue;
    }
    if (e.gcal?.id && (e.updatedAt || 0) <= (e.gcal.rev || 0)) continue;
    const body = toGoogle(e);
    if (e.gRecurring) delete body.recurrence; // einzelner Termin einer Google-Serie
    let res;
    if (e.gcal?.id) {
      try { res = await gcal.update(cal, e.gcal.id, body); }
      catch (err) { if (!gone(err) || e.gRecurring) throw err; res = await gcal.insert(cal, body); } // in Google gelöscht, hier aber geändert → neu anlegen
    } else res = await gcal.insert(cal, body);
    e.gcal = { id: res.id, rev: e.updatedAt || 0, gUpdated: res.updated };
    await db.patch(e.id, { gcal: e.gcal });
    touched.add(res.id); stats.pushed++;
  }

  // 2) Google → App
  const live = events.filter(e => !e._removed && e.src !== 'import');
  const byG = new Map(live.filter(e => e.gcal?.id).map(e => [e.gcal.id, e]));
  const masters = new Map(live.filter(e => e.repeat && e.gcal?.id).map(e => [e.gcal.id, e]));
  const seen = new Set(); const seenMasters = new Set();
  for (const g of await gcal.list(cal, { ...win, singleEvents: true, showDeleted: true })) {
    seen.add(g.id);
    if (g.recurringEventId && masters.has(g.recurringEventId)) {
      // Vorkommen einer App-Serie: nur Absagen einzelner Tage übernehmen
      seenMasters.add(g.recurringEventId);
      const m = masters.get(g.recurringEventId); const d = origDate(g);
      if (g.status === 'cancelled' && d && !(m.exdates || []).includes(d)) {
        m.exdates = [...(m.exdates || []), d];
        await db.patch(m.id, { exdates: m.exdates }); stats.pulled++;
      }
      continue;
    }
    const local = byG.get(g.id);
    if (g.status === 'cancelled') {
      if (local) { await db.remove(local.id); stats.deletedInApp++; }
      continue;
    }
    if (local) {
      if (local.gcal.gUpdated === g.updated) continue; // unverändert bzw. eigene Änderung
      if (g.extendedProperties?.private?.rev === String(local.updatedAt) && touched.has(g.id)) continue;
      const data = { ...fromGoogle(g), updatedAt: now, gcal: { id: g.id, rev: now, gUpdated: g.updated } };
      if (local.repeat) { delete data.repeat; } // Serien-Kopf wird nicht von Einzelterminen überschrieben
      await db.patch(local.id, data); stats.pulled++;
    } else {
      const appId = g.extendedProperties?.private?.appId;
      const id = appId || 'g_' + safeId(g.id);
      await db.set(id, { id, ...fromGoogle(g), src: 'google', gRecurring: !!g.recurringEventId, exdates: [], createdAt: now, updatedAt: now,
        by: 'Google Kalender', gcal: { id: g.id, rev: now, gUpdated: g.updated } });
      stats.pulled++;
    }
  }
  // In Google endgültig gelöschte Termine (nicht mehr in der Liste) auch in der App entfernen
  for (const e of live) {
    if (!e.gcal?.id || touched.has(e.gcal.id)) continue;
    if (e.repeat) {
      if (seenMasters.has(e.gcal.id)) continue;
      try { const m = await gcal.get(cal, e.gcal.id); if (m.status !== 'cancelled') continue; } catch (err) { if (!gone(err)) throw err; }
      await db.remove(e.id); stats.deletedInApp++; continue;
    }
    const d = dateOf(e.start);
    if (d < from || d > to || seen.has(e.gcal.id)) continue;
    await db.remove(e.id); stats.deletedInApp++;
  }

  // 3) Weitere Google-Kalender nur lesend übernehmen (z. B. eigener Kalender, Termine mit #familie)
  for (const src of cfg.imports || []) {
    const prefix = `imp_${hash(src.calendarId)}_`;
    const existing = new Map(events.filter(e => e.id.startsWith(prefix)).map(e => [e.id, e]));
    const keep = new Set();
    for (const g of await gcal.list(src.calendarId, { ...win, singleEvents: true, showDeleted: false })) {
      if (g.status === 'cancelled') continue;
      const text = `${g.summary || ''} ${g.description || ''}`.toLowerCase();
      if (src.tag && !text.includes(src.tag.toLowerCase())) continue;
      const id = prefix + safeId(g.id); keep.add(id);
      if (existing.get(id)?.gUpdated === g.updated) continue;
      const data = fromGoogle(g, { tag: src.tag });
      if (!data.who.length && src.who?.length) data.who = src.who;
      await db.set(id, { id, ...data, src: 'import', srcLabel: src.label || 'Google', gUpdated: g.updated, updatedAt: now });
      stats.imported++;
    }
    for (const [id, e] of existing) {
      const d = dateOf(e.start);
      if (!keep.has(id) && d >= from && d <= to) { await db.remove(id); stats.deletedInApp++; }
    }
  }
  log(stats);
  return stats;
}
