# Implementation plan

This document is the build-out plan for qrcode4payment. It is checked in so future contributors can see the order of work and what is intentionally out of scope.

## Phase 0 — Skeleton (done by the Cloudflare template)

- Static `index.html`, `about/`, `assets/css`, `assets/js`, `assets/favicon.svg`.
- Cloudflare Pages picks up the root as the build output.

## Phase 1 — Documentation (this PR)

- `README.md` — what the project is, who it's for, how to run/deploy.
- `docs/SWISS_QR_SPEC.md` — quick reference to the SPC field list, character set, and reference rules used by validation.
- `docs/IMPLEMENTATION_PLAN.md` — this file.
- `about/index.html` — user-facing About page with provenance and a "no data leaves your browser" guarantee.

## Phase 2 — Front-end MVP (this PR)

Goal: a working single-page form that produces a downloadable Swiss QR-bill QR.

### 2.1 Form

- Sections:
  - **Account & creditor** (mandatory): IBAN, name, address type, street, no, postal code, town, country.
  - **Amount** (optional but recommended): amount, currency (CHF default).
  - **Reference** (mandatory choice of type): radio for QRR / SCOR / NON, reference input enabled by type.
  - **Debtor** (optional): name, address (used as Ultimate Debtor).
  - **Message** (optional): unstructured message (140 chars) + bill information (140 chars).
- Native HTML validation (`required`, `pattern`, `maxlength`) as a first line of defense.
- Inline custom validation messages for IBAN / reference checks.

### 2.2 Validation modules

- `iban.js` — strips spaces/uppercases, structural check, mod-97 check, QR-IBAN detection.
- `reference.js` — QRR mod-10 recursive, SCOR ISO 11649 mod-97-10, IBAN-vs-reference cross-validation.

### 2.3 Payload builder — `spc.js`

- Pure function: `buildSpc(formData) → string`.
- Emits exactly 32 lines (no AltPmt support in MVP).
- Joins with `\r\n`.
- Sanitizes any character outside the Swiss QR Latin set.
- Throws structured errors that the UI maps to per-field messages.

### 2.4 QR rendering — `qr-render.js`

- Loads `qrcode-generator` (Kazuhiko Arase, MIT) from the jsDelivr CDN with SRI integrity.
- Generates QR with `typeNumber=0` (auto-fit), error correction level **`M`**.
- Renders to an HTML `<canvas>` at high resolution (≥1024 px).
- Overlays the Swiss cross:
  - White square ~16 % of QR width.
  - Red square ~13 % of QR width inside the white square.
  - White plus sign inside the red square.
- Exposes:
  - `Download PNG` (canvas → `toBlob` → `<a download>`).
  - `Download SVG` (build SVG from the QR module matrix + overlay group).

### 2.5 Glue — `main.js`

- Wires submit handler.
- On submit: validate → build payload → render → reveal "Result" panel and download buttons.
- Auto-builds on input changes after the first successful render so the user can iterate quickly.

### 2.6 Styling — `styles.css`

- Mobile-first single column; widens to two columns on `min-width: 720px`.
- High-contrast form controls.
- Result panel sticky on desktop so the QR stays visible while editing.
- Respects existing `prefers-color-scheme: dark`.

## Phase 3 — Hardening (later PRs)

- Vendor the QR library locally instead of using the CDN, so the page works fully offline.
- Add real unit tests for `iban.js`, `reference.js`, `spc.js` using a small browser test runner (e.g. `uvu` via ESM or `mocha` in a `tests/` page).
- Add `_headers` rules for stricter CSP that disallows the CDN once vendored.
- Add a "Load example" button populating the form with a known-good SIX test payload for quick smoke checks.
- Add print stylesheet that prints a proper 46 × 46 mm QR with quiet zone and the standard Swiss QR-bill payment slip layout (210 × 105 mm).

## Phase 4 — Optional features (parking lot)

- Multi-language UI (DE / FR / IT / EN). Strings already isolated to make this straightforward.
- Save / reload form state via `localStorage` (with explicit opt-in — privacy posture matters).
- Address book of frequent creditors (also `localStorage`, opt-in).
- Decoder: paste a QR payload string and the form fills itself in.
- PDF export of a fully-formatted Swiss QR-bill payment slip.

## Out of scope

- Server-side anything. No backend, no API, no analytics.
- Currencies other than CHF and EUR (the spec disallows them).
- IBANs outside CH/LI (the spec disallows them).
- Bulk generation, CSV upload, accounting integrations.

## Vendoring the QR library

The MVP loads `qrcode-generator@1.4.4` from jsDelivr:

```html
<script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"
        crossorigin="anonymous"></script>
```

Before promoting to production, compute the SRI hash and pin it:

```bash
curl -sL https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js \
  | openssl dgst -sha384 -binary | openssl base64 -A
```

Add the returned hash to the `<script>` tag as `integrity="sha384-…"`. For a fully offline deployment, save the file to `assets/vendor/qrcode.min.js` and update the `<script src>` accordingly.
