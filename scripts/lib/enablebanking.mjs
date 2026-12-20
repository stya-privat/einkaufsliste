// Enable Banking API (PSD2-Kontozugriff). Für eigene Konten im „restricted mode“ nutzbar.
// Doku: https://enablebanking.com/docs/api/reference/
import { createSign } from 'node:crypto';

const API = 'https://api.enablebanking.com';
const b64url = (b) => Buffer.from(b).toString('base64url');

export function client({ appId, privateKey }) {
  if (!appId || !privateKey) throw new Error('EB_APP_ID und EB_PRIVATE_KEY fehlen (GitHub → Settings → Secrets).');
  const token = () => {
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ typ: 'JWT', alg: 'RS256', kid: appId }));
    const body = b64url(JSON.stringify({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat: now, exp: now + 3600 }));
    return `${head}.${body}.${createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey, 'base64url')}`;
  };
  async function call(method, path, body) {
    const r = await fetch(API + path, { method, headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    if (!r.ok) throw new Error(`Enable Banking ${method} ${path}: ${r.status} ${text}`);
    return text ? JSON.parse(text) : {};
  }
  return {
    banks: (country = 'DE') => call('GET', `/aspsps?country=${country}`).then(j => j.aspsps || []),
    startAuth: ({ bank, country = 'DE', redirectUrl, state, days = 180 }) => call('POST', '/auth', {
      access: { valid_until: new Date(Date.now() + days * 864e5).toISOString() },
      aspsp: { name: bank, country }, state, redirect_url: redirectUrl, psu_type: 'personal',
    }),
    createSession: (code) => call('POST', '/sessions', { code }),
    session: (id) => call('GET', `/sessions/${id}`),
    async transactions(accountUid, dateFrom) {
      const out = []; let key = '';
      do {
        const q = new URLSearchParams({ date_from: dateFrom }); if (key) q.set('continuation_key', key);
        const j = await call('GET', `/accounts/${accountUid}/transactions?${q}`);
        out.push(...(j.transactions || [])); key = j.continuation_key || '';
      } while (key);
      return out;
    },
  };
}

// Enable-Banking-Buchung -> Format des Haushaltsbuchs
export function toTx(t) {
  const amt = parseFloat(t.transaction_amount?.amount || '0');
  const amount = Math.round((t.credit_debit_indicator === 'DBIT' ? -Math.abs(amt) : Math.abs(amt)) * 100) / 100;
  const party = amount < 0 ? t.creditor?.name : t.debtor?.name;
  return {
    date: t.booking_date || t.value_date || t.transaction_date,
    amount,
    payee: (party || t.creditor?.name || t.debtor?.name || '').trim(),
    text: [...(t.remittance_information || []), t.bank_transaction_code?.description].filter(Boolean).join(' ').trim(),
    extId: t.entry_reference || t.transaction_id || undefined,
    pending: t.status && t.status !== 'BOOK',
    currency: t.transaction_amount?.currency,
  };
}
