// Instrument cluster drawn on a 2D canvas.
import { clamp, damp } from './math.js';
import { formatDistance } from './storage.js';

const W = 760, H = 300, START = Math.PI * 0.75, SWEEP = Math.PI * 1.5;
export const needleAngle = (value, max) => START + SWEEP * clamp(value / max, 0, 1);
const FONT = 'system-ui, "Segoe UI", Roboto, sans-serif';

export class Dashboard {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.shown = { speed: 0, rpm: 0 };
    this.face = document.createElement('canvas');
    this.scale = 0;
  }
  resize() {
    const scale = (this.canvas.clientWidth / W) * Math.min(window.devicePixelRatio || 1, 2);
    if (!scale || Math.abs(scale - this.scale) < 0.001) return;
    this.scale = scale;
    for (const c of [this.canvas, this.face]) { c.width = Math.round(W * scale); c.height = Math.round(H * scale); }
    const g = this.face.getContext('2d');
    g.setTransform(scale, 0, 0, scale, 0, 0);
    this.drawFace(g);
  }
  dial(g, x, y, r) {
    const rim = g.createLinearGradient(x, y - r, x, y + r);
    rim.addColorStop(0, '#aeb6c0'); rim.addColorStop(0.5, '#2a2f37'); rim.addColorStop(1, '#6b737d');
    g.fillStyle = rim; g.beginPath(); g.arc(x, y, r + 6, 0, 7); g.fill();
    const face = g.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
    face.addColorStop(0, '#1b212a'); face.addColorStop(1, '#05070a');
    g.fillStyle = face; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  ticks(g, x, y, r, max, minor, major, label, redFrom = Infinity) {
    for (let v = 0; v <= max + 0.001; v += minor) {
      const a = needleAngle(v, max), big = Math.abs(v / major - Math.round(v / major)) < 0.001, c = Math.cos(a), s = Math.sin(a);
      g.strokeStyle = v >= redFrom ? '#ff4133' : big ? '#eef2f7' : '#687381';
      g.lineWidth = big ? 3 : 1.5;
      g.beginPath(); g.moveTo(x + c * (r - 5), y + s * (r - 5)); g.lineTo(x + c * (r - (big ? 19 : 12)), y + s * (r - (big ? 19 : 12))); g.stroke();
      if (big) {
        g.fillStyle = v >= redFrom ? '#ff6a5e' : '#d6dde6';
        g.fillText(label(v), x + c * (r - 34), y + s * (r - 34));
      }
    }
  }
  drawFace(g) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const panel = g.createLinearGradient(0, 40, 0, H);
    panel.addColorStop(0, 'rgba(34,39,48,.94)'); panel.addColorStop(1, 'rgba(8,9,12,.97)');
    g.fillStyle = panel;
    g.beginPath();
    g.moveTo(8, H); g.lineTo(8, 150); g.quadraticCurveTo(30, 52, 170, 56); g.quadraticCurveTo(250, 56, 270, 30);
    g.quadraticCurveTo(380, -18, 490, 30); g.quadraticCurveTo(510, 56, 590, 56); g.quadraticCurveTo(730, 52, 752, 150); g.lineTo(752, H);
    g.fill();
    this.dial(g, 380, 158, 134);
    this.dial(g, 137, 182, 96);
    this.dial(g, 623, 182, 96);
    g.font = `600 17px ${FONT}`;
    this.ticks(g, 380, 158, 134, 420, 20, 60, String);
    g.font = `600 14px ${FONT}`;
    this.ticks(g, 137, 182, 96, 8000, 250, 1000, (v) => String(v / 1000), 6750);
    g.fillStyle = '#8793a3'; g.font = `600 11px ${FONT}`;
    g.fillText('km/h', 380, 116); g.fillText('RPM × 1000', 137, 160);
    // fuel and temperature scales
    for (const [y, a, b, name] of [[150, 'E', 'F', 'FUEL'], [218, 'C', 'H', 'ENGINE TEMP']]) {
      g.fillStyle = '#8793a3'; g.fillText(name, 623, y - 17);
      g.fillText(a, 560, y); g.fillText(b, 686, y);
      g.fillStyle = '#242b35'; g.fillRect(573, y - 5, 100, 10);
    }
  }
  needle(g, x, y, len, angle) {
    g.save();
    g.translate(x, y); g.rotate(angle);
    g.shadowColor = 'rgba(255,70,40,.8)'; g.shadowBlur = 12;
    g.fillStyle = '#ff4a2e';
    g.beginPath(); g.moveTo(-18, -4); g.lineTo(len, -1.2); g.lineTo(len, 1.2); g.lineTo(-18, 4); g.fill();
    g.shadowBlur = 0;
    const cap = g.createRadialGradient(-3, -3, 1, 0, 0, 14);
    cap.addColorStop(0, '#9aa2ad'); cap.addColorStop(1, '#14171c');
    g.fillStyle = cap; g.beginPath(); g.arc(0, 0, 13, 0, 7); g.fill();
    g.restore();
  }
  draw(car, dt) {
    this.resize();
    if (!this.scale) return;
    const g = this.ctx, kmh = car.v * 3.6;
    this.shown.speed = car.v === 0 && this.shown.speed < 1 ? 0 : damp(this.shown.speed, kmh, 14, dt);
    this.shown.rpm = damp(this.shown.rpm, car.rpm, 14, dt);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    g.drawImage(this.face, 0, 0);
    g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    g.textAlign = 'center'; g.textBaseline = 'middle';

    // fuel and temperature
    g.fillStyle = car.fuel < 0.15 ? '#ff5b3d' : '#e7b94a';
    g.fillRect(573, 145, 100 * car.fuel, 10);
    const t = clamp((car.temp - 20) / 110, 0, 1);
    g.fillStyle = car.temp > 110 ? '#ff5b3d' : car.temp < 60 ? '#5aa9ff' : '#6fd08c';
    g.fillRect(573, 213, 100 * t, 10);
    g.fillStyle = '#d6dde6'; g.font = `600 12px ${FONT}`;
    g.fillText(`${Math.round(car.temp)} °C`, 623, 240);

    this.needle(g, 380, 158, 112, needleAngle(this.shown.speed, 420));
    this.needle(g, 137, 182, 76, needleAngle(this.shown.rpm, 8000));

    // central digital display
    g.fillStyle = '#020305';
    g.beginPath(); g.roundRect(326, 186, 108, 74, 10); g.fill();
    g.fillStyle = '#fff'; g.font = `700 38px ${FONT}`;
    g.fillText(String(Math.round(kmh)), 380, 209);
    g.fillStyle = '#7fd4ff'; g.font = `700 14px ${FONT}`;
    const gear = car.reverse ? 'R' : car.manual ? `M${car.gear}` : car.v < 0.1 ? 'N' : `D${car.gear}`;
    g.fillText(gear, 380, 238);
    // warning lamps: lit while the system is working
    g.font = `700 10px ${FONT}`;
    for (const [name, active, x] of [['TC', car.tcActive, 345], ['ABS', car.absActive, 380], ['ESC', car.escActive, 415]]) {
      g.fillStyle = active ? '#ffb020' : '#343c48';
      g.fillText(name, x, 252);
    }
    g.fillStyle = '#aab4c2'; g.font = `600 12px ${FONT}`;
    g.fillText(`TRIP ${formatDistance(car.distance)}`, 380, 276);
    g.fillStyle = '#7fd4ff'; g.font = `700 20px ${FONT}`;
    g.fillText(gear, 137, 232);
  }
}
