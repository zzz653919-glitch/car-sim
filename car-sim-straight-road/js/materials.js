// PBR texture sets: five maps each, packed into three texture arrays (colour, normal, AO/rough/metal).
export const MAPS = ['basecolor', 'normal', 'roughness', 'metalness', 'ao'];
// name, grain frequency, albedo variation, bump, roughness, metalness, x-stretch
export const SETS = [
  ['asphalt', 64, 0.5, 2.5, 0.85, 0, 1], ['concrete', 16, 0.22, 1.2, 0.8, 0, 1],
  ['steel', 64, 0.12, 0.5, 0.35, 1, 16], ['panels', 8, 0.15, 0.8, 0.5, 0.7, 1],
  ['stone', 12, 0.4, 3, 0.75, 0, 1], ['ceramic', 8, 0.06, 0.2, 0.2, 0, 1],
  ['rubber', 48, 0.12, 1, 0.95, 0, 1], ['paint', 96, 0.04, 0.12, 0.3, 0.75, 1],
  ['glass', 4, 0.02, 0.04, 0.05, 0, 1],
];
const hash = (x, y, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
function noise(u, v, fx, fy, s) { // tileable value noise
  const x = u * fx, y = v * fy, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j;
  const h = (p, q) => hash(p % fx, q % fy, s), mix = (p, q, t) => p + (q - p) * t * t * (3 - 2 * t);
  return mix(mix(h(i, j), h(i + 1, j), a), mix(h(i, j + 1), h(i + 1, j + 1), a), b);
}
function generate([name, f, vary, bump, rough, metal, stretch], n, seed) {
  const height = new Float32Array(n * n), out = Object.fromEntries(MAPS.map((m) => [m, new Uint8Array(n * n * 4).fill(255)]));
  const fx = Math.max(1, Math.round(f / stretch)), seam = name === 'panels' || name === 'ceramic';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / n, v = y / n;
    let h = noise(u, v, fx, f, seed) * 0.65 + noise(u, v, fx * 4, f * 4, seed + 1) * 0.35;
    if (seam && ((u * 4) % 1 < 0.02 || (v * 4) % 1 < 0.02)) h -= 0.8;
    if (name === 'asphalt' || name === 'concrete') h -= Math.max(0, 1 - Math.abs(noise(u, v, 6, 6, seed + 2) - 0.5) * 60) * noise(u, v, 3, 3, seed + 3); // cracks
    height[y * n + x] = h;
  }
  const H = (x, y) => height[((y + n) % n) * n + ((x + n) % n)];
  const put = (map, i, r, g = r, b = r) => { out[map][i] = r * 255; out[map][i + 1] = g * 255; out[map][i + 2] = b * 255; };
  const clamp = (v) => Math.min(1, Math.max(0.02, v));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4, h = H(x, y), wear = noise(x / n, y / n, 5, 5, seed + 4);
    const dx = (H(x + 1, y) - H(x - 1, y)) * bump, dy = (H(x, y + 1) - H(x, y - 1)) * bump, l = Math.hypot(dx, dy, 1);
    put('basecolor', i, clamp(0.72 + (h - 0.5) * vary + (wear - 0.5) * vary * 0.5));
    put('normal', i, 0.5 - dx / l / 2, 0.5 - dy / l / 2, 0.5 + 0.5 / l);
    put('roughness', i, clamp(rough + (wear - 0.5) * 0.25));
    put('metalness', i, metal * (name === 'panels' && wear > 0.65 ? 0.4 : 1));
    put('ao', i, clamp(0.75 + h * 0.35));
  }
  return out;
}

/** A file set is accepted only if all five maps load as equal, square, power-of-two images. */
export function validateSet(images) {
  const w = images[0]?.width;
  return images.length === MAPS.length && w > 0 && (w & (w - 1)) === 0 && images.every((im) => im && im.width === w && im.height === w);
}
async function loadSet(name, n) {
  const images = await Promise.all(MAPS.map(async (m) => {
    const r = await fetch(`textures/${name}/${m}.jpg`);
    return r.ok ? createImageBitmap(await r.blob(), { colorSpaceConversion: 'none' }) : null;
  }));
  if (!validateSet(images)) return null;
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true });
  return Object.fromEntries(images.map((im, i) => { g.drawImage(im, 0, 0, n, n); return [MAPS[i], g.getImageData(0, 0, n, n).data]; }));
}
const linear = (v) => Math.pow(v / 255, 2.2);

export function createMaterials(gl, size) {
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const levels = Math.log2(size) + 1;
  const textures = [gl.SRGB8_ALPHA8, gl.RGBA8, gl.RGBA8].map((format) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, format, size, size, SETS.length);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D_ARRAY, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  });
  const scale = new Float32Array(SETS.length); // keeps each map's mean colour neutral
  let alive = true;
  const upload = (layer, set) => {
    const orm = new Uint8Array(size * size * 4).fill(255);
    let sum = 0;
    for (let i = 0; i < orm.length; i += 4) {
      orm[i] = set.ao[i]; orm[i + 1] = set.roughness[i]; orm[i + 2] = set.metalness[i];
      sum += linear(set.basecolor[i]) * 0.2126 + linear(set.basecolor[i + 1]) * 0.7152 + linear(set.basecolor[i + 2]) * 0.0722;
    }
    scale[layer] = 1 / Math.max(0.02, sum / (size * size));
    [set.basecolor, set.normal, orm].forEach((data, k) => {
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, textures[k]);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, size, size, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer));
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    });
  };
  SETS.forEach((s, i) => upload(i, generate(s, size, i * 11)));
  fetch('textures/manifest.json').then((r) => r.json()).then(async (names) => {
    for (const name of names) {
      const layer = SETS.findIndex((s) => s[0] === name), set = layer < 0 ? null : await loadSet(name, size);
      if (set && alive) upload(layer, set); else if (!set) console.warn(`PBR set "${name}" rejected`);
    }
  }).catch((e) => console.warn('PBR manifest:', e.message));
  return { textures, scale, dispose() { alive = false; textures.forEach((t) => gl.deleteTexture(t)); } };
}
