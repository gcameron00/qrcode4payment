# qrcode4payment

Generate **Swiss QR-bill** payment QR codes — entirely in the browser, no server, no tracking, no framework.

End users fill out a short form (IBAN, creditor details, optional amount, optional reference and message), and the site renders a standards-compliant QR code that can be scanned by any Swiss eBanking app to initiate a payment.

The site is deployed as a static bundle on **Cloudflare Pages**.

## Live use cases

- Freelancers and small businesses generating one-off invoices.
- Associations and clubs collecting member dues.
- Private individuals requesting reimbursement from friends.
- Anyone in Switzerland or Liechtenstein who needs a quick, valid payment QR.

## Standard

The QR payload follows the **Swiss Implementation Guidelines QR-bill v2.3** (Swiss Payments Code / SPC), published by SIX and PaymentStandards.CH. Highlights:

| Property | Value |
|---|---|
| Payload header | `SPC` / version `0200` / coding type `1` (UTF-8) |
| Field separator | `CR LF` (parser accepts plain `LF` too) |
| QR symbol | Model 2, Error correction level **M** (15 %) |
| Logo overlay | Swiss cross, 7 × 7 mm on a 46 × 46 mm code |
| IBAN | Switzerland (`CH`) or Liechtenstein (`LI`) only |
| Currency | `CHF` or `EUR` only |
| Reference types | `QRR` (27-digit QR-Reference, requires a QR-IBAN), `SCOR` (ISO 11649 Creditor Reference), `NON` (no reference) |
| Character set | Swiss QR-bill Latin subset |

See [`docs/SWISS_QR_SPEC.md`](docs/SWISS_QR_SPEC.md) for the full field list and validation rules used by this site.

## What the site does

1. Asks the user for the data needed for a valid SPC payload.
2. Validates everything client-side:
   - IBAN: structure + ISO 13616 mod-97 check digit.
   - QR-Reference: 27 digits + Modulo-10 recursive check.
   - Creditor Reference: ISO 11649 mod-97-10 check.
   - Amount: 0.00–999 999 999.99, 2 decimals.
   - Field lengths against the SPC spec.
3. Assembles the SPC payload string.
4. Renders a QR code with **error correction level M**, overlays the **Swiss cross** in the center, and exposes it for download as PNG and SVG.

Nothing is sent over the network. The page is safe to use offline once loaded.

## Project layout

```
/                     Static site root
  index.html          Form + QR output
  about/index.html    About page
  assets/
    css/styles.css    Styling
    js/
      iban.js         IBAN + QR-IBAN validation
      reference.js    QRR (mod10R) and SCOR (mod97-10) validation
      spc.js          Swiss Payments Code payload builder
      qr-render.js    QR generation + Swiss-cross overlay + downloads
      main.js         Form glue
    favicon.svg
  _headers            Cloudflare Pages security headers
  docs/
    IMPLEMENTATION_PLAN.md
    SWISS_QR_SPEC.md
```

## Running locally

Any static file server works. For example:

```bash
python3 -m http.server 8080
# then open http://localhost:8080
```

Or use `npx serve .`, `caddy file-server`, etc.

## Deploying to Cloudflare Pages

1. Push to the GitHub repo connected to your Cloudflare Pages project.
2. Build settings:
   - **Build command:** *(none)*
   - **Build output directory:** `/`
3. Cloudflare picks up `_headers` automatically.

There is no server, no build step, and no runtime dependencies other than the QR-code library loaded from a CDN. To pin the dependency, see the "Vendoring the QR library" note in [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md).

## Browser support

Modern evergreen browsers (Chrome, Edge, Firefox, Safari) on desktop and mobile. The site uses standard DOM APIs, `<canvas>`, and ES2019. No transpilation required.

## Disclaimer

This is a community tool. It produces payloads that follow the public Swiss QR-bill specification, but the authors make no warranty that any specific eBanking app will accept any specific payload. Always test a QR code with your own bank before sharing it widely. The site does not transmit any data and does not process payments.

## License

To be decided. Until a license is added, all rights are reserved.
