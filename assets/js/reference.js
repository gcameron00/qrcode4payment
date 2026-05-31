// Reference validation: QRR (Modulo-10 recursive) and SCOR (ISO 11649, mod 97-10).

export function normalizeQrr(raw) {
  return (raw || '').replace(/\s+/g, '');
}

export function formatQrr(raw) {
  // Display in 5-char groups from the right (standard QR-bill rendering).
  const n = normalizeQrr(raw);
  const reversed = n.split('').reverse().join('');
  const grouped = reversed.replace(/(.{5})/g, '$1 ').trim();
  return grouped.split('').reverse().join('');
}

// Modulo-10 recursive lookup table (ISO 7064 / Swiss QR-bill).
const M10R = [
  [0, 9, 4, 6, 8, 2, 7, 1, 3, 5],
  [9, 4, 6, 8, 2, 7, 1, 3, 5, 0],
  [4, 6, 8, 2, 7, 1, 3, 5, 0, 9],
  [6, 8, 2, 7, 1, 3, 5, 0, 9, 4],
  [8, 2, 7, 1, 3, 5, 0, 9, 4, 6],
  [2, 7, 1, 3, 5, 0, 9, 4, 6, 8],
  [7, 1, 3, 5, 0, 9, 4, 6, 8, 2],
  [1, 3, 5, 0, 9, 4, 6, 8, 2, 7],
  [3, 5, 0, 9, 4, 6, 8, 2, 7, 1],
  [5, 0, 9, 4, 6, 8, 2, 7, 1, 3],
];

// Compute the mod-10-R check digit for a digit string.
export function mod10RCheckDigit(digits) {
  let carry = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) throw new Error('mod10R: non-digit input');
    carry = M10R[carry][d];
  }
  return (10 - carry) % 10;
}

export function validateQrr(raw) {
  const n = normalizeQrr(raw);
  if (!n) return { ok: false, code: 'empty', message: 'QR reference is required when type is QRR.' };
  if (!/^\d+$/.test(n)) return { ok: false, code: 'shape', message: 'QR reference must contain digits only.' };
  if (n.length !== 27) return { ok: false, code: 'length', message: 'QR reference must be exactly 27 digits.' };
  const body = n.slice(0, 26);
  const expected = mod10RCheckDigit(body);
  const actual = parseInt(n[26], 10);
  if (expected !== actual) {
    return { ok: false, code: 'checksum', message: 'QR reference check digit is invalid.' };
  }
  return { ok: true, reference: n };
}

// SCOR — ISO 11649 Creditor Reference. Format: "RF" + 2-digit check + up to 21 alphanumeric.
export function normalizeScor(raw) {
  return (raw || '').replace(/\s+/g, '').toUpperCase();
}

function mod97(numeric) {
  let r = 0;
  for (let i = 0; i < numeric.length; i++) {
    r = (r * 10 + (numeric.charCodeAt(i) - 48)) % 97;
  }
  return r;
}

function scorToNumeric(scor) {
  // Move "RFkk" to the end, then encode letters as 10..35.
  const rearranged = scor.slice(4) + scor.slice(0, 4);
  let out = '';
  for (let i = 0; i < rearranged.length; i++) {
    const c = rearranged.charCodeAt(i);
    if (c >= 48 && c <= 57) out += rearranged[i];
    else if (c >= 65 && c <= 90) out += (c - 55).toString();
    else return null;
  }
  return out;
}

export function validateScor(raw) {
  const s = normalizeScor(raw);
  if (!s) return { ok: false, code: 'empty', message: 'Creditor reference is required when type is SCOR.' };
  if (!/^RF\d{2}[A-Z0-9]+$/.test(s)) {
    return { ok: false, code: 'shape', message: 'Creditor reference must start with "RF" + 2 check digits + alphanumerics.' };
  }
  if (s.length < 5 || s.length > 25) {
    return { ok: false, code: 'length', message: 'Creditor reference must be 5–25 characters.' };
  }
  const numeric = scorToNumeric(s);
  if (numeric === null) return { ok: false, code: 'chars', message: 'Creditor reference has invalid characters.' };
  if (mod97(numeric) !== 1) {
    return { ok: false, code: 'checksum', message: 'Creditor reference check digits are invalid.' };
  }
  return { ok: true, reference: s };
}

// Compute a valid SCOR check digits for a body — useful for tests/examples.
export function buildScor(body) {
  const cleaned = (body || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const numeric = scorToNumeric('RF00' + cleaned);
  const check = 98 - mod97(numeric);
  const cc = check.toString().padStart(2, '0');
  return 'RF' + cc + cleaned;
}
