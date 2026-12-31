// Keyboard and on-screen controls.
const KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], hand: ['Space'] };

export function createInput(actions) {
  const keys = new Set(), touch = new Map(); // pointerId -> control name
  const clear = () => { keys.clear(); touch.clear(); document.querySelectorAll('[data-control]').forEach((b) => b.classList.remove('on')); };

  window.addEventListener('keydown', (e) => {
    if (!actions.driving()) { if (e.code === 'Escape') actions.back(); return; }
    if (Object.values(KEYS).flat().includes(e.code)) { e.preventDefault(); keys.add(e.code); }
    if (e.repeat) return;
    if (e.code === 'KeyC') actions.camera();
    if (e.code === 'KeyL') actions.lights();
    if (e.code === 'KeyM') actions.magnetic();
    if (e.code === 'KeyB') actions.boost();
    if (e.code === 'KeyR') actions.reverse();
    if (e.code === 'KeyV') actions.mode();
    if (e.code === 'KeyT') actions.aid('tc');
    if (e.code === 'KeyY') actions.aid('abs');
    if (e.code === 'KeyU') actions.aid('esc');
    if (e.code === 'KeyG') actions.gearbox();
    if (e.code === 'KeyE') actions.shift(1);
    if (e.code === 'KeyQ') actions.shift(-1);
    if (e.code === 'KeyH') actions.telemetry();
    if (e.code === 'Escape' || e.code === 'KeyP') actions.pause();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', clear);

  for (const button of document.querySelectorAll('[data-control]')) {
    const release = (e) => { touch.delete(e.pointerId); button.classList.remove('on'); };
    button.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { button.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      touch.set(e.pointerId, button.dataset.control);
      button.classList.add('on');
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(type, release);
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  const held = (name) => KEYS[name].some((k) => keys.has(k)) || [...touch.values()].includes(name);
  return {
    clear,
    read: () => ({ throttle: held('up') ? 1 : 0, brake: held('down') ? 1 : 0, steer: (held('right') ? 1 : 0) - (held('left') ? 1 : 0), handbrake: held('hand') }),
  };
}
