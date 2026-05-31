// IBAN utilities for Swiss QR-bill.
//
// References:
//   ISO 13616-1 (IBAN structure and check digit)
//   Swiss Implementation Guidelines QR-bill v2.3 (CH/LI only; QR-IBAN range)

export function normalizeIban(raw) {
  return (raw || '').replace(/\s+/g, '').toUpperCase();
}

export function formatIban(iban) {
  const n = normalizeIban(iban);
  return n.replace(/(.{4})/g, '$1 ').trim();
}

// CH: 21, LI: 21. Both are accepted by the SPC.
const ALLOWED_COUNTRIES = new Set(['CH', 'LI']);

// Mod-97 over the rearranged numeric string. Done piecewise so we never
// overflow Number — we keep the running remainder mod 97 as we walk
// the (already long) digit string.
function mod97(numeric) {
  let r = 0;
  for (let i = 0; i < numeric.length; i++) {
    r = (r * 10 + (numeric.charCodeAt(i) - 48)) % 97;
  }
  return r;
}

function ibanToNumeric(iban) {
  // Move first 4 chars to the end, then replace letters A..Z with 10..35.
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let out = '';
  for (let i = 0; i < rearranged.length; i++) {
    const c = rearranged.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      out += rearranged[i];
    } else if (c >= 65 && c <= 90) {
      out += (c - 55).toString();
    } else {
      return null; // invalid character
    }
  }
  return out;
}

export function validateIban(raw) {
  const iban = normalizeIban(raw);
  if (!iban) return { ok: false, code: 'empty', message: 'IBAN is required.' };
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) {
    return { ok: false, code: 'shape', message: 'IBAN has an invalid format.' };
  }
  const country = iban.slice(0, 2);
  if (!ALLOWED_COUNTRIES.has(country)) {
    return { ok: false, code: 'country', message: 'Swiss QR-bill IBANs must start with CH or LI.' };
  }
  if (iban.length !== 21) {
    return { ok: false, code: 'length', message: 'CH/LI IBANs must be 21 characters.' };
  }
  const numeric = ibanToNumeric(iban);
  if (numeric === null) {
    return { ok: false, code: 'chars', message: 'IBAN contains invalid characters.' };
  }
  if (mod97(numeric) !== 1) {
    return { ok: false, code: 'checksum', message: 'IBAN check digit is invalid.' };
  }
  return { ok: true, iban, isQrIban: isQrIban(iban) };
}

// QR-IBAN: institution identifier (positions 5–9 of the IBAN, i.e. the
// 5 digits after country code + check digits) is between 30000 and 31999.
export function isQrIban(iban) {
  const n = normalizeIban(iban);
  if (n.length < 9) return false;
  const iid = n.slice(4, 9);
  if (!/^\d{5}$/.test(iid)) return false;
  const v = parseInt(iid, 10);
  return v >= 30000 && v <= 31999;
}
