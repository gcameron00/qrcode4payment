// Form glue: read form values → build SPC payload → render QR + downloads.

import { buildSpc } from './spc.js';
import { renderToCanvas, renderToSvg, canvasToPngBlob, downloadBlob } from './qr-render.js';
import { validateIban, isQrIban, formatIban } from './iban.js';
import { validateQrr, validateScor } from './reference.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function readForm(form) {
  const fd = new FormData(form);
  const get = (name) => (fd.get(name) || '').toString().trim();

  const debtorName = get('debtor-name');
  const debtorStreet = get('debtor-street');
  const debtorBuilding = get('debtor-building');
  const debtorPostal = get('debtor-postal');
  const debtorTown = get('debtor-town');
  const debtorCountry = get('debtor-country');
  const debtorAny = debtorName || debtorStreet || debtorBuilding || debtorPostal || debtorTown || debtorCountry;

  return {
    iban: get('iban'),
    creditor: {
      addressType: 'S',
      name: get('creditor-name'),
      street: get('creditor-street'),
      building: get('creditor-building'),
      postal: get('creditor-postal'),
      town: get('creditor-town'),
      country: get('creditor-country') || 'CH',
    },
    amount: get('amount'),
    currency: get('currency') || 'CHF',
    debtor: debtorAny
      ? {
          addressType: 'S',
          name: debtorName,
          street: debtorStreet,
          building: debtorBuilding,
          postal: debtorPostal,
          town: debtorTown,
          country: debtorCountry || 'CH',
        }
      : null,
    reference: {
      type: get('reference-type') || 'NON',
      value: get('reference-value'),
    },
    message: get('message'),
    billInfo: get('bill-info'),
  };
}

// Map an error.code to the form field it belongs to. Anything unmatched
// shows up in the global error banner.
const ERROR_FIELD = {
  'iban.empty': 'iban',
  'iban.shape': 'iban',
  'iban.country': 'iban',
  'iban.length': 'iban',
  'iban.chars': 'iban',
  'iban.checksum': 'iban',
  'name.required': 'creditor-name',
  'country.required': 'creditor-country',
  'postal.required': 'creditor-postal',
  'town.required': 'creditor-town',
  'amount.shape': 'amount',
  'amount.range': 'amount',
  'amount.length': 'amount',
  'currency.invalid': 'currency',
  'reference.type': 'reference-type',
  'reference.empty': 'reference-value',
  'reference.shape': 'reference-value',
  'reference.length': 'reference-value',
  'reference.checksum': 'reference-value',
  'reference.chars': 'reference-value',
  'reference.qrIbanRequired': 'iban',
  'reference.regularIbanRequired': 'iban',
};

function clearErrors(form) {
  $$('[data-error-for]', form).forEach((el) => { el.textContent = ''; });
  $('#global-error').textContent = '';
  $('#global-error').hidden = true;
}

function showFieldError(form, fieldName, message) {
  const slot = $(`[data-error-for="${fieldName}"]`, form);
  if (slot) slot.textContent = message;
  else showGlobalError(message);
}

function showGlobalError(message) {
  const g = $('#global-error');
  g.textContent = message;
  g.hidden = false;
}

function updateReferenceUI() {
  const type = $('input[name="reference-type"]:checked').value;
  const refInput = $('#reference-value');
  const refLabel = $('#reference-value-label');
  if (type === 'NON') {
    refInput.disabled = true;
    refInput.required = false;
    refInput.value = '';
    refInput.placeholder = '';
    refLabel.textContent = 'Reference (none — leave blank)';
  } else if (type === 'QRR') {
    refInput.disabled = false;
    refInput.required = true;
    refInput.placeholder = '21 00000 00003 13947 14300 09017';
    refLabel.textContent = 'QR-Reference (27 digits)';
  } else {
    refInput.disabled = false;
    refInput.required = true;
    refInput.placeholder = 'RF18 5390 0754 7034';
    refLabel.textContent = 'Creditor Reference (ISO 11649)';
  }
}

function liveIbanHint() {
  const v = $('#iban').value;
  const out = $('#iban-hint');
  if (!v) { out.textContent = ''; return; }
  const r = validateIban(v);
  if (!r.ok) { out.textContent = r.message; out.className = 'hint hint-error'; return; }
  const tag = r.isQrIban ? 'QR-IBAN' : 'IBAN';
  out.textContent = `Valid ${tag} — ${formatIban(r.iban)}`;
  out.className = 'hint hint-ok';
}

let lastRender = null; // { payload, svgString }

async function onSubmit(ev) {
  ev.preventDefault();
  const form = ev.currentTarget;
  clearErrors(form);

  const data = readForm(form);

  let payload;
  try {
    payload = buildSpc(data);
  } catch (err) {
    const field = ERROR_FIELD[err.code];
    if (field) showFieldError(form, field, err.message);
    else showGlobalError(err.message || 'Failed to build payload.');
    return;
  }

  const canvas = $('#qr-canvas');
  try {
    renderToCanvas(payload, canvas, 1024);
  } catch (err) {
    showGlobalError(err.message || 'Failed to render QR.');
    return;
  }

  const svgString = renderToSvg(payload, 512);
  lastRender = { payload, svgString };

  $('#result').hidden = false;
  $('#payload-output').value = payload;
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function onDownloadPng() {
  const canvas = $('#qr-canvas');
  const blob = await canvasToPngBlob(canvas);
  if (blob) downloadBlob(blob, 'swiss-qr-bill.png');
}

function onDownloadSvg() {
  if (!lastRender) return;
  const blob = new Blob([lastRender.svgString], { type: 'image/svg+xml' });
  downloadBlob(blob, 'swiss-qr-bill.svg');
}

function onCopyPayload() {
  const ta = $('#payload-output');
  ta.select();
  navigator.clipboard?.writeText(ta.value).catch(() => {
    document.execCommand && document.execCommand('copy');
  });
  const btn = $('#copy-payload');
  const old = btn.textContent;
  btn.textContent = 'Copied!';
  setTimeout(() => { btn.textContent = old; }, 1200);
}

function init() {
  const form = $('#qr-form');
  if (!form) return;

  form.addEventListener('submit', onSubmit);
  $('#iban').addEventListener('input', liveIbanHint);
  $$('input[name="reference-type"]').forEach((r) => r.addEventListener('change', updateReferenceUI));
  $('#download-png').addEventListener('click', onDownloadPng);
  $('#download-svg').addEventListener('click', onDownloadSvg);
  $('#copy-payload').addEventListener('click', onCopyPayload);

  updateReferenceUI();
}

document.addEventListener('DOMContentLoaded', init);
