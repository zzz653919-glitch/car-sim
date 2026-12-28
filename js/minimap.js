// Heading-up street map around the player.
import { B } from './city.js';

export function drawMinimap(canvas, city, car, plan, traffic) {
  const g = canvas.getContext('2d'), size = canvas.width, scale = size / 420;
  const [u, v] = plan;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, size, size);
  g.save();
  g.translate(size / 2, size / 2);
  g.rotate(-car.heading);
  g.scale(scale, -scale);
  g.translate(-u, -v);
  const i0 = Math.round(u / B), j0 = Math.round(v / B);
  const line = (axis, l, k) => {
    if (!city.hasEdge(axis, l, k)) return;
    const h = city.height(axis, l, (k + 0.5) * B);
    g.strokeStyle = h > 3 ? '#19e6ff' : h < -3 ? '#ff2e88' : '#59617a';
    g.lineWidth = l % 4 === 0 ? 18 : l % 2 === 0 ? 13 : 8;
    g.beginPath();
    if (axis === 'u') { g.moveTo(k * B, l * B); g.lineTo((k + 1) * B, l * B); }
    else { g.moveTo(l * B, k * B); g.lineTo(l * B, (k + 1) * B); }
    g.stroke();
  };
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { line('u', j0 + b, i0 + a); line('v', i0 + a, j0 + b); }
  g.fillStyle = '#ffd54a';
  for (const c of traffic) g.fillRect(c.u - 4, c.v - 4, 8, 8);
  g.restore();
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(size / 2, size / 2 - 8); g.lineTo(size / 2 + 6, size / 2 + 7); g.lineTo(size / 2 - 6, size / 2 + 7);
  g.fill();
}
