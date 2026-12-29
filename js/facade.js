// Real 3D facade detail for nearby buildings: instanced boxes, one architectural style per building face.
import { K } from './geometry.js';

const STEEL = [0.16, 0.17, 0.2], DARK = [0.05, 0.055, 0.07], CONCRETE = [0.22, 0.21, 0.2], COPPER = [0.3, 0.14, 0.07];
const WARM = [1, 0.6, 0.25], CYAN = [0.05, 0.85, 1], PINK = [1, 0.08, 0.55], VIOLET = [0.55, 0.15, 1], NEON = [CYAN, PINK, VIOLET, WARM];
// 3 x 5 block letters, rows top to bottom
const FONT = { A: '25755', C: '34443', E: '74647', I: '72227', K: '55655', N: '57775', O: '25552', R: '65655', T: '72222', V: '55552', X: '55255', Z: '71247' };
const BRANDS = ['NOVA', 'ARC', 'ZEN', 'VOX', 'KITE', 'ONIX', 'AKIRO', 'VANTA'];

/** box(t, y, along, high, depth, out, color, kind): t runs along the face, out is how far it stands proud. */
export function facade(box, width, height, r) {
  const top = Math.min(height - 1, 42), style = Math.floor(r() * 5), span = width * 0.94, accent = NEON[Math.floor(r() * NEON.length)];
  const floor = [3.2, 3.6, 4.4, 3, 3.4][style], bay = [2.4, 3.6, 5.5, 2, 3][style];
  const cols = Math.max(2, Math.round(span / bay)), step = span / cols, frame = style === 2 ? COPPER : style === 1 ? CONCRETE : STEEL;
  for (let i = 0; i <= cols; i++) box(-span / 2 + i * step, 4, style === 2 ? 0.3 : 0.14, top - 4, 0.34, 0.2, frame); // piers and mullions
  for (let y = 4.2; y < top; y += floor) {
    box(0, y, span, style === 1 ? 0.3 : 0.16, style === 1 ? 0.5 : 0.28, 0.18, frame); // floor slab
    for (let i = 0; i < cols; i++) {
      const t = -span / 2 + (i + 0.5) * step, roll = r();
      box(t, y + floor * 0.72, step * 0.86, 0.06, 0.2, 0.14, DARK); // transom
      if (roll < 0.1) { box(t, y + 0.35, 0.85, 0.55, 0.42, 0.34, CONCRETE); box(t, y + 0.45, 0.6, 0.06, 0.06, 0.57, DARK); } // air conditioner
      else if (roll < 0.17) for (let k = 0; k < 4; k++) box(t, y + 0.4 + k * 0.16, step * 0.5, 0.07, 0.14, 0.24, DARK); // vent grille
      else if (roll < 0.26) box(t, y + floor * 0.45, step * 0.8, floor * 0.25, 0.04, 0.1, [0.25, 0.14, 0.08], K.PLAIN); // blind
      else if (roll < 0.36 && (style === 1 || style === 3)) { // balcony with railing
        box(t, y, step * 0.9, 0.14, 1.1, 0.7, CONCRETE);
        box(t, y + 1.05, step * 0.9, 0.07, 0.07, 1.22, STEEL);
        for (let k = -2; k <= 2; k++) box(t + k * step * 0.2, y + 0.12, 0.05, 0.95, 0.05, 1.22, STEEL);
      }
    }
    if (style === 4) { // service gantry and stair flights
      box(span * 0.32, y, 3.4, 0.12, 1.2, 0.8, STEEL); box(span * 0.32, y + 1, 3.4, 0.06, 0.06, 1.4, COPPER);
      for (let k = 0; k < 7; k++) box(span * 0.32 - 1.4 + k * 0.45, y - floor + 0.4 + k * floor / 7.5, 0.45, 0.08, 0.7, 0.85, STEEL);
    }
  }
  for (const t of [-span / 2 + 0.45, -span / 2 + 0.85]) { // riser pipes with brackets
    box(t, 0, 0.24, top, 0.24, 0.42, t < -span / 2 + 0.6 ? COPPER : STEEL);
    for (let y = 3; y < top; y += 6) box(t, y, 0.36, 0.14, 0.36, 0.42, DARK);
  }
  box(0, 3.75, span, 0.3, 1.5, 0.75, DARK); box(0, 3.72, span, 0.06, 0.06, 1.52, accent, K.NEON); // canopy
  if (r() < 0.4 && width > 8) { // 3D neon lettering on a standing backboard
    const word = BRANDS[Math.floor(r() * BRANDS.length)], px = Math.min(0.34, (span * 0.8) / (word.length * 4));
    const y0 = 7 + r() * Math.max(0, Math.min(top - 14, 8)), w = word.length * 4 * px;
    box(0, y0 - px, w + px, px * 7, 0.12, 0.85, DARK);
    [...word].forEach((ch, n) => [...FONT[ch]].forEach((row, j) => {
      for (let i = 0; i < 3; i++) if (Number(row) & (4 >> i)) box(-w / 2 + (n * 4 + i + 0.5) * px, y0 + (4 - j) * px, px * 0.92, px * 0.92, 0.2, 1.02, accent, K.NEON);
    }));
  }
}
