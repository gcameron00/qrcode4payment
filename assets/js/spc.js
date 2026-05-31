// Swiss Payments Code (SPC) payload builder for QR-bill v2.3.
//
// Produces exactly 32 lines joined by CRLF (no AltPmt in MVP).
// Input is a plain object with the shape documented below.

import { normalizeIban, isQrIban, validateIban } from './iban.js';
import { normalizeQrr, validateQrr, normalizeScor, validateScor } from './reference.js';

const ALLOWED_CURRENCIES = new Set(['CHF', 'EUR']);
const ALLOWED_ADDRESS_TYPES = new Set(['S', 'K']);
const ALLOWED_REFERENCE_TYPES = new Set(['QRR', 'SCOR', 'NON']);

const MAX = {
  name: 70,
  street: 70,
  building: 16,    // structured
  buildingK: 70,   // combined
  postal: 16,
  town: 35,
  country: 2,
  message: 140,
  billInfo: 140,
  amount: 12,
};

// Swiss QR-bill Latin character set — permitted characters.
// A pragmatic implementation: ASCII printable plus a curated subset of
// Latin-1 accented characters used in CH/LI/AT/DE/FR/IT.
const ALLOWED_RE = /[A-Za-z0-9\s!"#%&'()*+,\-./:;<>?@[\\\]^_`{|}~ÀÁÂÄÇÈÉÊËÌÍÎÏÑÒÓÔÖÙÚÛÜßàáâäçèéêëìíîïñòóôöùúûüÿ]/;

export function sanitize(input, maxLen) {
  if (input == null) return '';
  let s = String(input);
  let out = '';
  for (const ch of s) {
    if (ALLOWED_RE.test(ch)) out += ch;
  }
  if (maxLen && out.length > maxLen) out = out.slice(0, maxLen);
  return out;
}

function assert(cond, code, message) {
  if (!cond) {
    const e = new Error(message);
    e.code = code;
    throw e;
  }
}

// Format amount: dot decimal separator, 2 decimals, no thousands separator,
// max 12 characters total (so up to 999_999_999.99).
export function formatAmount(amount) {
  if (amount === '' || amount == null) return '';
  const n = typeof amount === 'number' ? amount : parseFloat(String(amount).replace(',', '.'));
  if (!Number.isFinite(n)) {
    const e = new Error('Amount is not a number.');
    e.code = 'amount.shape';
    throw e;
  }
  if (n < 0 || n > 999_999_999.99) {
    const e = new Error('Amount must be between 0 and 999 999 999.99.');
    e.code = 'amount.range';
    throw e;
  }
  return n.toFixed(2);
}

function partyLines(party, who) {
  // party = { addressType, name, street, building, postal, town, country }
  // who   = 'cdtr' | 'ultmtCdtr' | 'ultmtDbtr' — used to set optionality.
  const required = who === 'cdtr';
  const at = (party && party.addressType ? party.addressType : '').toUpperCase();
  if (required) {
    assert(ALLOWED_ADDRESS_TYPES.has(at), 'addressType.required',
      'Creditor address type must be S (structured) or K (combined).');
  } else if (at) {
    assert(ALLOWED_ADDRESS_TYPES.has(at), 'addressType.invalid',
      'Address type must be S, K, or empty.');
  }

  const name = sanitize(party && party.name, MAX.name);
  const street = sanitize(party && party.street, at === 'K' ? MAX.street : MAX.street);
  const building = sanitize(party && party.building, at === 'K' ? MAX.buildingK : MAX.building);
  const postal = at === 'S' ? sanitize(party && party.postal, MAX.postal) : '';
  const town = at === 'S' ? sanitize(party && party.town, MAX.town) : '';
  const country = sanitize(party && party.country, MAX.country).toUpperCase();

  if (required) {
    assert(name, 'name.required', 'Creditor name is required.');
    assert(country.length === 2, 'country.required', 'Creditor country (2-letter ISO code) is required.');
    if (at === 'S') {
      assert(postal, 'postal.required', 'Creditor postal code is required (structured address).');
      assert(town, 'town.required', 'Creditor town is required (structured address).');
    }
  } else if (at || name || street || building || postal || town || country) {
    assert(at, 'addressType.required', 'Ultimate debtor address type must be set if any debtor field is filled.');
    assert(name, 'name.required', 'Ultimate debtor name is required if any debtor field is filled.');
    assert(country.length === 2, 'country.required', 'Ultimate debtor country (2-letter ISO code) is required if any debtor field is filled.');
  }

  return [at, name, street, building, postal, town, country];
}

function emptyParty() {
  return ['', '', '', '', '', '', ''];
}

// Build the SPC payload string from a structured form-data object.
//
// Input shape:
// {
//   iban: 'CH...',
//   creditor: { addressType:'S', name, street, building, postal, town, country },
//   amount: '12.50' | '' ,
//   currency: 'CHF' | 'EUR',
//   debtor: { addressType, name, street, building, postal, town, country } | null,
//   reference: { type: 'QRR'|'SCOR'|'NON', value: '...' },
//   message: '...',
//   billInfo: '...',
// }
export function buildSpc(data) {
  const lines = [];

  // 01-03 Header
  lines.push('SPC');
  lines.push('0200');
  lines.push('1');

  // 04 IBAN
  const ibanResult = validateIban(data && data.iban);
  assert(ibanResult.ok, 'iban.' + (ibanResult.code || 'invalid'), ibanResult.message || 'Invalid IBAN.');
  const iban = ibanResult.iban;
  lines.push(iban);

  // 05-11 Creditor
  const cdtr = partyLines(data && data.creditor, 'cdtr');
  lines.push(...cdtr);

  // 12-18 Ultimate creditor — kept empty per v2.3 ("for future use")
  lines.push(...emptyParty());

  // 19-20 Amount + Currency
  const amount = formatAmount(data && data.amount);
  assert(amount.length <= MAX.amount, 'amount.length', 'Amount string is too long.');
  lines.push(amount);
  const ccy = String((data && data.currency) || '').toUpperCase();
  assert(ALLOWED_CURRENCIES.has(ccy), 'currency.invalid', 'Currency must be CHF or EUR.');
  lines.push(ccy);

  // 21-27 Ultimate debtor (optional)
  if (data && data.debtor && hasAnyField(data.debtor)) {
    lines.push(...partyLines(data.debtor, 'ultmtDbtr'));
  } else {
    lines.push(...emptyParty());
  }

  // 28-29 Reference
  const refType = String((data && data.reference && data.reference.type) || '').toUpperCase();
  assert(ALLOWED_REFERENCE_TYPES.has(refType), 'reference.type', 'Reference type must be QRR, SCOR, or NON.');
  const refVal = (data && data.reference && data.reference.value) || '';
  if (refType === 'QRR') {
    assert(isQrIban(iban), 'reference.qrIbanRequired',
      'A QR-Reference (QRR) requires a QR-IBAN (institution ID 30000–31999).');
    const r = validateQrr(refVal);
    assert(r.ok, 'reference.' + (r.code || 'invalid'), r.message || 'Invalid QR reference.');
    lines.push('QRR');
    lines.push(normalizeQrr(refVal));
  } else if (refType === 'SCOR') {
    assert(!isQrIban(iban), 'reference.regularIbanRequired',
      'A Creditor Reference (SCOR) requires a regular IBAN (not a QR-IBAN).');
    const r = validateScor(refVal);
    assert(r.ok, 'reference.' + (r.code || 'invalid'), r.message || 'Invalid creditor reference.');
    lines.push('SCOR');
    lines.push(normalizeScor(refVal));
  } else {
    assert(!isQrIban(iban), 'reference.regularIbanRequired',
      'Reference type NON cannot be used with a QR-IBAN — choose QRR or use a regular IBAN.');
    lines.push('NON');
    lines.push('');
  }

  // 30-32 Additional information
  lines.push(sanitize(data && data.message, MAX.message));
  lines.push('EPD');
  lines.push(sanitize(data && data.billInfo, MAX.billInfo));

  // No AltPmt lines in MVP — total = 32 lines.
  return lines.join('\r\n');
}

function hasAnyField(party) {
  if (!party) return false;
  return Boolean(
    party.addressType || party.name || party.street ||
    party.building || party.postal || party.town || party.country
  );
}
