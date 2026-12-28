import { cross, sub, normalize } from './math.js';

/** Material kinds understood by the shader. */
export const K = { PLAIN: 0, PAINT: 1, GLASS: 2, HEAD: 3, TAIL: 4, ASPHALT: 5, GRASS: 6, WINDOW: 7, LAMP: 8, FACADE: 9, NEON: 10, BILLBOARD: 11, HOLO: 12, SHOP: 13, SMOKE: 14, PAVEMENT: 15 };
const STRIDE = 12; // pos3 normal3 color3 rough metal kind

export class Mesh {
  constructor() { this.data = []; }
  get count() { return this.data.length / STRIDE; }
  vertex(p, n, m) { this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], m.c[0], m.c[1], m.c[2], m.r ?? 0.8, m.m ?? 0, m.k ?? 0); }
  tri(a, b, c, m, na, nb, nc) {
    const n = na ? null : normalize(cross(sub(b, a), sub(c, a)));
    this.vertex(a, na || n, m); this.vertex(b, nb || n, m); this.vertex(c, nc || n, m);
  }
  quad(a, b, c, d, m) { this.tri(a, b, c, m); this.tri(a, c, d, m); }
  box(cx, cy, cz, w, h, d, m, ry = 0) {
    const co = Math.cos(ry), si = Math.sin(ry);
    const p = (x, y, z) => { const X = (x * w) / 2, Z = (z * d) / 2; return [cx + X * co + Z * si, cy + (y * h) / 2, cz - X * si + Z * co]; };
    this.quad(p(-1,-1,1), p(1,-1,1), p(1,1,1), p(-1,1,1), m);
    this.quad(p(1,-1,-1), p(-1,-1,-1), p(-1,1,-1), p(1,1,-1), m);
    this.quad(p(1,-1,1), p(1,-1,-1), p(1,1,-1), p(1,1,1), m);
    this.quad(p(-1,-1,-1), p(-1,-1,1), p(-1,1,1), p(-1,1,-1), m);
    this.quad(p(-1,1,1), p(1,1,1), p(1,1,-1), p(-1,1,-1), m);
    this.quad(p(-1,-1,-1), p(1,-1,-1), p(1,-1,1), p(-1,-1,1), m);
  }
  /** Vertical cone / cylinder. */
  cone(cx, y0, cz, r0, r1, h, seg, m) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
      const P = (t, r, y) => [cx + Math.cos(t) * r, y, cz + Math.sin(t) * r];
      const N = (t) => normalize([Math.cos(t) * h, r0 - r1, Math.sin(t) * h]);
      this.tri(P(a, r0, y0), P(b, r0, y0), P(b, r1, y0 + h), m, N(a), N(b), N(b));
      this.tri(P(a, r0, y0), P(b, r1, y0 + h), P(a, r1, y0 + h), m, N(a), N(b), N(a));
    }
  }
  blob(cx, cy, cz, rx, ry, seg, m) {
    const P = (i, j) => {
      const t = (i / seg) * Math.PI * 2, f = (j / seg) * Math.PI - Math.PI / 2;
      const n = [Math.cos(f) * Math.cos(t), Math.sin(f), Math.cos(f) * Math.sin(t)];
      return [[cx + n[0] * rx, cy + n[1] * ry, cz + n[2] * rx], n];
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < seg; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      this.tri(a[0], b[0], c[0], m, a[1], b[1], c[1]); this.tri(a[0], c[0], d[0], m, a[1], c[1], d[1]);
    }
  }
  /** Skin a list of equal-length cross-sections with smooth normals. matFor(i, j) picks a material. */
  loft(rings, matFor) {
    const R = rings.length, N = rings[0].length;
    const at = (i, j) => rings[Math.max(0, Math.min(R - 1, i))][(j + N) % N];
    const normal = (i, j) => normalize(cross(sub(at(i, j + 1), at(i, j - 1)), sub(at(i + 1, j), at(i - 1, j))));
    for (let i = 0; i < R - 1; i++) for (let j = 0; j < N; j++) {
      const m = matFor(i, j), a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), d = at(i + 1, j);
      this.tri(a, b, c, m, normal(i, j), normal(i, j + 1), normal(i + 1, j + 1));
      this.tri(a, c, d, m, normal(i, j), normal(i + 1, j + 1), normal(i + 1, j));
    }
  }
  cap(ring, m) {
    const c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length, s[2] + p[2] / ring.length], [0, 0, 0]);
    ring.forEach((p, i) => this.tri(c, p, ring[(i + 1) % ring.length], m));
  }
}
