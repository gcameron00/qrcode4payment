// QR rendering with the Swiss-cross overlay, plus PNG/SVG download helpers.
//
// Depends on the global `qrcode` factory from qrcode-generator
// (Kazuhiko Arase, MIT). Loaded via <script> in index.html.

const ECC_LEVEL = 'M';     // Swiss QR-bill requires error correction level M.
const QUIET_MODULES = 4;    // Standard QR quiet zone in modules.
const DEFAULT_SIZE = 1024;  // Target canvas size in pixels.

// Swiss-cross dimensions on a 46 mm code (per the QR-bill style guide):
//   White square overlay: 7   mm  → 7/46  ≈ 0.1522 of QR width
//   Red square inside:    6   mm  → 6/46  ≈ 0.1304
//   White cross arms:     1.2 mm wide × 4.2 mm long → 1.2/46 ≈ 0.0261
const CROSS_OUTER_RATIO = 7 / 46;
const CROSS_INNER_RATIO = 6 / 46;
const CROSS_ARM_W_RATIO = 1.2 / 46;
const CROSS_ARM_L_RATIO = 4.2 / 46;

function buildQr(payload) {
  if (typeof qrcode !== 'function') {
    throw new Error('QR library not loaded.');
  }
  // typeNumber = 0 means auto-select the smallest version that fits.
  const qr = qrcode(0, ECC_LEVEL);
  qr.addData(payload, 'Byte');
  qr.make();
  return qr;
}

// Render the QR to a <canvas>, with the Swiss cross overlay drawn on top.
export function renderToCanvas(payload, canvas, size = DEFAULT_SIZE) {
  const qr = buildQr(payload);
  const count = qr.getModuleCount();
  const totalModules = count + QUIET_MODULES * 2;
  const px = Math.floor(size / totalModules);
  const realSize = px * totalModules;

  canvas.width = realSize;
  canvas.height = realSize;
  const ctx = canvas.getContext('2d');

  // White background (also serves as the quiet zone).
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, realSize, realSize);

  // QR modules.
  ctx.fillStyle = '#000000';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        const x = (c + QUIET_MODULES) * px;
        const y = (r + QUIET_MODULES) * px;
        ctx.fillRect(x, y, px, px);
      }
    }
  }

  // Swiss-cross overlay, centered on the QR (not the canvas including quiet
  // zone — but they share the same center, so the math is identical).
  drawSwissCross(ctx, realSize);

  return { qr, modules: count, pixelsPerModule: px, size: realSize };
}

function drawSwissCross(ctx, size) {
  const cx = size / 2;
  const cy = size / 2;
  const outer = size * CROSS_OUTER_RATIO;
  const inner = size * CROSS_INNER_RATIO;
  const armW = size * CROSS_ARM_W_RATIO;
  const armL = size * CROSS_ARM_L_RATIO;

  // White square
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - outer / 2, cy - outer / 2, outer, outer);

  // Red square
  ctx.fillStyle = '#dc0018'; // Swiss flag red (Pantone 485 approx.)
  ctx.fillRect(cx - inner / 2, cy - inner / 2, inner, inner);

  // White cross (plus sign)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(cx - armW / 2, cy - armL / 2, armW, armL);
  ctx.fillRect(cx - armL / 2, cy - armW / 2, armL, armW);
}

// Build an SVG string for the QR + overlay. Useful for crisp downloads.
export function renderToSvg(payload, viewSize = 512) {
  const qr = buildQr(payload);
  const count = qr.getModuleCount();
  const totalModules = count + QUIET_MODULES * 2;
  const m = viewSize / totalModules; // module size in user units

  const parts = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" ` +
    `shape-rendering="crispEdges" role="img" aria-label="Swiss QR-bill code">`
  );
  parts.push(`<rect width="${viewSize}" height="${viewSize}" fill="#ffffff"/>`);

  // Build a single <path> with all module rectangles for compactness.
  let d = '';
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (qr.isDark(r, c)) {
        const x = (c + QUIET_MODULES) * m;
        const y = (r + QUIET_MODULES) * m;
        d += `M${x.toFixed(2)} ${y.toFixed(2)}h${m.toFixed(2)}v${m.toFixed(2)}h-${m.toFixed(2)}z`;
      }
    }
  }
  parts.push(`<path d="${d}" fill="#000000"/>`);

  // Swiss-cross overlay
  const cx = viewSize / 2;
  const cy = viewSize / 2;
  const outer = viewSize * CROSS_OUTER_RATIO;
  const inner = viewSize * CROSS_INNER_RATIO;
  const armW = viewSize * CROSS_ARM_W_RATIO;
  const armL = viewSize * CROSS_ARM_L_RATIO;

  parts.push(`<rect x="${cx - outer / 2}" y="${cy - outer / 2}" width="${outer}" height="${outer}" fill="#ffffff"/>`);
  parts.push(`<rect x="${cx - inner / 2}" y="${cy - inner / 2}" width="${inner}" height="${inner}" fill="#dc0018"/>`);
  parts.push(`<rect x="${cx - armW / 2}" y="${cy - armL / 2}" width="${armW}" height="${armL}" fill="#ffffff"/>`);
  parts.push(`<rect x="${cx - armL / 2}" y="${cy - armW / 2}" width="${armL}" height="${armW}" fill="#ffffff"/>`);

  parts.push('</svg>');
  return parts.join('');
}

export function canvasToPngBlob(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoke after a tick so the click has time to trigger the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
