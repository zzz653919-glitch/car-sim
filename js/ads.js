// Original, fictional advertising drawn at start-up into a 4 x 4 texture atlas.
const ADS = [
  ['VANTA', 'SOY NOODLES', '#ff2e88'], ['KIRA·9', 'DREAM LINK', '#19e6ff'], ['HALCYON', 'SLEEP CLINIC', '#8d5bff'], ['MOTH&CO', 'SYNTH SILK', '#ffb020'],
  ['LUMEN LOOP', 'TRANSIT PASS', '#6dff6a'], ['DRIFTWAVE', 'AUDIO SKIN', '#19e6ff'], ['ORBITAL', 'BAO HOUSE', '#ff5a36'], ['NULLPOINT', 'DATA VAULT', '#5b7cff'],
  ['SABLE', 'OPTICS', '#ff2e88'], ['PETRICHOR', 'RAIN COATS', '#3fa7ff'], ['ZEPHYRINE', 'FRESH AIR 24H', '#7dffd0'], ['BRASSKITE', 'DRONE COURIER', '#ffb020'],
  ['OCTAVE', 'NIGHT MARKET', '#ff4dd2'], ['HEXBLOOM', 'ROOF GARDENS', '#8dff4a'], ['CINDER', 'HOT RAMEN', '#ff5a36'], ['SEVENFOLD', 'INSURANCE', '#a9b8ff'],
];

export function adAtlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d');
  ADS.forEach(([name, line, color], i) => {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 256;
    g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, 256, 256); g.clip();
    const bg = g.createLinearGradient(0, 0, 256, 256);
    bg.addColorStop(0, '#07040f'); bg.addColorStop(1, `${color}55`);
    g.fillStyle = bg; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = color; g.lineWidth = 5; g.strokeRect(8, 8, 240, 240);
    g.globalAlpha = 0.55; g.lineWidth = 8;
    g.beginPath();
    if (i % 3 === 0) g.arc(128, 72, 44, 0, 7);
    else if (i % 3 === 1) { g.moveTo(128, 26); g.lineTo(178, 112); g.lineTo(78, 112); g.closePath(); }
    else for (let k = 0; k < 5; k++) { g.moveTo(40 + k * 40, 112); g.lineTo(76 + k * 40, 32); }
    g.stroke();
    g.globalAlpha = 1; g.textAlign = 'center'; g.fillStyle = '#fff'; g.shadowColor = color; g.shadowBlur = 18;
    g.font = '900 44px system-ui, sans-serif'; g.fillText(name, 128, 170, 226);
    g.fillStyle = color; g.font = '700 22px system-ui, sans-serif'; g.fillText(line, 128, 212, 220);
    g.restore();
  });
  return c;
}
