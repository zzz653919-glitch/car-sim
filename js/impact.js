// What a crash looks and sounds like: sparks, debris, smoke, camera shake, screen flash and damage.
import { K } from './geometry.js';

export function createImpact(random = Math.random) {
  let particles = [], shake = 0, flash = 0, damage = 0, clock = 0, smokeDue = 0;
  const spread = (v) => (random() * 2 - 1) * v;
  const add = (kind, at, vel, life, size) => particles.push({ kind, x: at[0] + spread(0.3), y: at[1] + spread(0.2), z: at[2] + spread(0.3), vx: vel[0], vy: vel[1], vz: vel[2], age: 0, life, size });
  /** at: world point of contact, forward: player velocity [x, z] m/s, closing: speed difference m/s. */
  function burst(at, forward, closing) {
    const s = Math.min(1, Math.max(0.12, closing / 35));
    for (let i = 0; i < 20 + s * 90; i++) add('spark', at, [forward[0] * 0.5 + spread(9), 1 + random() * 7 * (0.4 + s), forward[1] * 0.5 + spread(9)], 0.25 + random() * 0.6, 0.03);
    for (let i = 0; i < s * 30; i++) add('debris', at, [forward[0] * 0.6 + spread(6), 2 + random() * 5, forward[1] * 0.6 + spread(6)], 0.8 + random(), 0.05 + random() * 0.12);
    for (let i = 0; i < 4 + s * 14; i++) add('smoke', at, [spread(1.5), 0.6 + random(), spread(1.5)], 1 + random() * 1.5, 0.5 + random() * 0.7);
    shake = Math.max(shake, 0.15 + s * 0.6);
    flash = Math.max(flash, s);
    damage = Math.min(100, damage + s * s * 30);
    return s;
  }
  /** Metal dragging along metal: a steady stream of sparks. */
  function scrape(at, forward) {
    for (let i = 0; i < 3; i++) add('spark', at, [forward[0] * 0.6 + spread(3), random() * 3, forward[1] * 0.6 + spread(3)], 0.2 + random() * 0.3, 0.025);
    shake = Math.max(shake, 0.06);
  }
  function step(dt, car) {
    clock += dt;
    shake *= Math.exp(-6 * dt);
    flash *= Math.exp(-5 * dt);
    if (damage > 45 && (smokeDue -= dt) <= 0) { // a badly hit car keeps smoking
      smokeDue = 0.12;
      add('smoke', [car.x - Math.sin(car.heading) * 1.8, 0.9, car.z + Math.cos(car.heading) * 1.8], [spread(0.4), 1.2, spread(0.4)], 1.6, 0.5);
    }
    for (const p of particles) {
      p.age += dt;
      if (p.kind !== 'smoke') p.vy -= 9.81 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.03) { p.y = 0.03; p.vy *= -0.4; p.vx *= 0.7; p.vz *= 0.7; }
    }
    particles = particles.filter((p) => p.age < p.life).slice(-700);
  }
  /** Instance data for the renderer: solid (sparks, debris) and transparent (smoke). */
  function instances(origin) {
    const solid = [], soft = [];
    for (const p of particles) {
      const left = 1 - p.age / p.life, x = p.x - origin[0], z = p.z - origin[1], s = p.size;
      if (p.kind === 'spark') {
        const c = [2 * left + 0.4, 0.9 * left, 0.15 * left];
        solid.push(s, 0, 0, 0, s, 0, p.vx * 0.03, p.vy * 0.03, p.vz * 0.03, x, p.y, z, ...c, ...c, K.NEON, 0);
      } else if (p.kind === 'debris') {
        const a = p.age * 11, co = Math.cos(a) * s, si = Math.sin(a) * s;
        solid.push(co, si, 0, -si * 0.4, co * 0.4, 0, 0, 0, s, x, p.y, z, 0.03, 0.03, 0.035, 0, 0, 0, K.PLAIN, 0);
      } else {
        const g = s * (1 + p.age * 2), tone = 0.35 * left;
        soft.push(g, 0, 0, 0, g, 0, 0, 0, g * 0.1, x, p.y - g / 2, z, tone, tone, tone * 1.1, 0, 0, 0, K.SMOKE, p.age % 1);
      }
    }
    return { solid, soft };
  }
  return {
    burst, scrape, step, instances,
    reset() { particles = []; shake = flash = damage = 0; },
    /** Camera offset in metres. */
    offset: () => [Math.sin(clock * 71) * shake * 0.25, Math.sin(clock * 97 + 2) * shake * 0.18, Math.sin(clock * 53 + 4) * shake * 0.1],
    get flash() { return flash; },
    get damage() { return Math.round(damage); },
    get count() { return particles.length; },
  };
}
