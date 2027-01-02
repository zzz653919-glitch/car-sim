// Synthesised engine and wind noise (no audio files).
export function createAudio() {
  let ctx, engine, engine2, filter, gain, wind, turbo, turboGain, squeal;
  function init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    gain = ctx.createGain(); gain.gain.value = 0;
    filter = ctx.createBiquadFilter(); filter.type = 'lowpass';
    engine = ctx.createOscillator(); engine.type = 'sawtooth';
    engine2 = ctx.createOscillator(); engine2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    engine.connect(filter); engine2.connect(g2).connect(filter); filter.connect(gain).connect(ctx.destination);
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 700;
    wind = ctx.createGain(); wind.gain.value = 0;
    noise.connect(low).connect(wind).connect(ctx.destination);
    turbo = ctx.createOscillator(); turboGain = ctx.createGain(); turboGain.gain.value = 0;
    turbo.connect(turboGain).connect(ctx.destination);
    const band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 1150; band.Q.value = 7;
    squeal = ctx.createGain(); squeal.gain.value = 0;
    noise.connect(band).connect(squeal).connect(ctx.destination);
    engine.start(); engine2.start(); noise.start(); turbo.start();
  }
  return {
    /** Bang, body thump and, for a hard hit, ringing metal. strength: 0..1 */
    crash(strength) {
      if (!ctx) return;
      const t = ctx.currentTime, play = (node, peak, length) => {
        const level = ctx.createGain();
        level.gain.setValueAtTime(peak, t); level.gain.exponentialRampToValueAtTime(0.001, t + length);
        node.connect(level).connect(ctx.destination); node.start(t); node.stop(t + length);
      };
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.6), ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp((-7 * i) / data.length);
      const bang = ctx.createBufferSource(); bang.buffer = buffer; play(bang, 0.15 + strength * 0.55, 0.6);
      const thump = ctx.createOscillator(); thump.frequency.setValueAtTime(110, t); thump.frequency.exponentialRampToValueAtTime(38, t + 0.25); play(thump, 0.2 + strength * 0.5, 0.35);
      if (strength > 0.4) for (const f of [620, 987, 1480]) { const ring = ctx.createOscillator(); ring.type = 'triangle'; ring.frequency.value = f; play(ring, 0.05 * strength, 0.7); }
    },
    /** Rolling noise: later and quieter the farther the strike. */
    thunder(distance) {
      if (!ctx) return;
      const length = 2.8, buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * length), ctx.sampleRate), data = buffer.getChannelData(0);
      for (let i = 0, low = 0; i < data.length; i++) { low = low * 0.985 + (Math.random() * 2 - 1) * 0.12; data[i] = low * Math.exp((-3 * i) / data.length) * (0.7 + 0.3 * Math.sin(i / 2300)); }
      const source = ctx.createBufferSource(), level = ctx.createGain();
      source.buffer = buffer; level.gain.value = Math.min(0.9, 260 / distance);
      source.connect(level).connect(ctx.destination);
      source.start(ctx.currentTime + distance / 343);
    },
    update(car, throttle, audible) {
      if (!ctx) { if (!audible) return; init(); if (!ctx) return; }
      if (audible && ctx.state === 'suspended') ctx.resume();
      const t = ctx.currentTime, hz = (car.rpm / 60) * 2;
      engine.frequency.setTargetAtTime(hz, t, 0.04);
      engine2.frequency.setTargetAtTime(hz / 2, t, 0.04);
      filter.frequency.setTargetAtTime(250 + throttle * 900 + car.rpm * 0.12, t, 0.08);
      gain.gain.setTargetAtTime(audible ? (0.035 + throttle * 0.04) * (car.shift > 0 ? 0.35 : 1) : 0, t, car.shift > 0 ? 0.015 : 0.08); // ignition cut while shifting
      turbo.frequency.setTargetAtTime(1800 + car.turbo * 3800, t, 0.05);
      turboGain.gain.setTargetAtTime(audible ? car.turbo * car.turbo * 0.007 : 0, t, 0.08);
      const slide = car.v > 4 ? Math.max(0, ...car.wheels.map((w) => w.usage - 1.15)) : 0;
      squeal.gain.setTargetAtTime(audible ? Math.min(0.25, slide * 0.12) : 0, t, 0.05);
      wind.gain.setTargetAtTime(audible ? Math.min(0.12, car.v * car.v * 0.000028) : 0, t, 0.15);
    },
  };
}
