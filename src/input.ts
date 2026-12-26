import type { Controls } from './vehicle';

export type Action = 'camera' | 'lights' | 'time' | 'reset' | 'map' | 'mute' | 'car' | 'fullscreen' | 'close' | 'in' | 'out' | 'enter' | 'use' | 'radio' | 'radioBack' | 'job' | 'phone' | 'photo' | 'left' | 'right' | 'hazard' | 'up' | 'down' | 'ok' | `n${number}`;
const KEYS: Record<string, Action> = { KeyC: 'camera', KeyL: 'lights', KeyT: 'time', KeyR: 'reset', KeyM: 'map', KeyN: 'mute', KeyG: 'car', KeyF: 'enter', KeyE: 'use', KeyQ: 'radio', KeyJ: 'job', KeyP: 'phone', KeyK: 'photo', KeyZ: 'left', KeyX: 'right', KeyV: 'hazard', Escape: 'close', Equal: 'in', NumpadAdd: 'in', Minus: 'out', NumpadSubtract: 'out', ArrowUp: 'up', ArrowDown: 'down', Enter: 'ok', NumpadEnter: 'ok' };
const PAD: Record<number, Action> = { 3: 'enter', 2: 'use', 1: 'job', 4: 'camera', 5: 'radio', 8: 'map', 9: 'close', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
/** Keyboard, mouse, on-screen touch buttons and gamepad, merged into one set of controls. */
export class Input {
  readonly c: Controls = { gas: 0, brake: 0, steer: 0, hand: false }; /** walking: x = right, y = forward */ readonly walk = { x: 0, y: 0, run: false, jump: false }; readonly look = { x: 0, y: 0 };
  horn = false; back = false; enabled = false; typed = ''; onCheat: (typed: string) => void = () => {};
  private keys = new Set<string>(); private touch = new Set<string>(); private steerSmooth = 0; private stick = { id: -1, x0: 0, y0: 0, x: 0, y: 0 }; private was: boolean[] = [];
  constructor(private action: (a: Action) => void) {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault(); if (e.repeat) return; this.keys.add(e.code); if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^Key[A-Z]$/.test(e.code)) { this.typed = (this.typed + e.code[3]).slice(-16); this.onCheat(this.typed); } const a = /^(Digit|Numpad)[1-9]$/.test(e.code) ? (`n${e.code.slice(-1)}` as Action) : KEYS[e.code]; if (a) this.action(a);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); addEventListener('blur', () => { this.keys.clear(); this.touch.clear(); });
    document.querySelectorAll<HTMLElement>('[data-hold]').forEach((el) => {
      const k = el.dataset.hold!; el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); this.touch.add(k); el.classList.add('on'); }); for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, () => { this.touch.delete(k); el.classList.remove('on'); });
    });
    document.querySelectorAll<HTMLElement>('[data-tap]').forEach((el) => el.addEventListener('click', () => { this.action(el.dataset.tap as Action); el.blur(); })); addEventListener('contextmenu', (e) => { if ((e.target as HTMLElement).closest?.('button, canvas')) e.preventDefault(); });
    const s = document.getElementById('stick'), knob = document.getElementById('knob'); if (s && knob) { const q = this.stick, end = (e: PointerEvent) => { if (e.pointerId !== q.id) return; q.id = -1; q.x = q.y = 0; knob.style.transform = ''; }; s.addEventListener('pointerdown', (e) => { e.preventDefault(); s.setPointerCapture(e.pointerId); q.id = e.pointerId; const r = s.getBoundingClientRect(); q.x0 = r.left + r.width / 2; q.y0 = r.top + r.height / 2; }); s.addEventListener('pointermove', (e) => { if (e.pointerId !== q.id) return; let x = (e.clientX - q.x0) / 52, y = (q.y0 - e.clientY) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } q.x = x; q.y = y; knob.style.transform = `translate(${x * 40}px, ${-y * 40}px)`; }); s.addEventListener('pointerup', end); s.addEventListener('pointercancel', end); }
  }
  update(dt: number) {
    const k = (...n: string[]) => n.some((x) => this.keys.has(x)), t = (n: string) => this.touch.has(n), c = this.c, w = this.walk; const p = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard'); if (p) p.buttons.forEach((b, i) => { if (b.pressed && !this.was[i] && PAD[i]) this.action(PAD[i]); this.was[i] = b.pressed; });
    if (!this.enabled) { c.gas = 0; c.brake = 1; c.steer = 0; c.hand = true; this.horn = this.back = false; w.x = w.y = 0; w.run = w.jump = false; return; }
    const L = k('KeyA', 'ArrowLeft') || t('left'), R = k('KeyD', 'ArrowRight') || t('right'), U = k('KeyW', 'ArrowUp') || t('gas'), D = k('KeyS', 'ArrowDown') || t('brake'); c.gas = U ? 1 : 0; c.brake = D ? 1 : 0; c.hand = k('Space') || t('hand'); this.horn = k('KeyH') || t('horn'); this.back = k('KeyB');
    const want = +R - +L; this.steerSmooth += Math.max(-dt * 5, Math.min(dt * 5, want - this.steerSmooth)); c.steer = this.steerSmooth; w.x = this.stick.x || want; w.y = this.stick.y || +U - +D; w.run = k('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.92; w.jump = k('Space') || t('jump');
    if (p) { const s = p.axes[0], dead = (v: number) => (Math.abs(v) > 0.14 ? v : 0); if (Math.abs(s) > 0.1) c.steer = Math.sign(s) * ((Math.abs(s) - 0.1) / 0.9) ** 1.4; c.gas = Math.max(c.gas, p.buttons[7].value); c.brake = Math.max(c.brake, p.buttons[6].value); c.hand ||= p.buttons[0].pressed; if (dead(p.axes[0]) || dead(p.axes[1])) { w.x = dead(p.axes[0]); w.y = -dead(p.axes[1]); } w.run ||= p.buttons[7].value > 0.3; w.jump ||= p.buttons[0].pressed; this.horn ||= p.buttons[10]?.pressed; this.look.x += dead(p.axes[2]) * dt * 620; this.look.y += dead(p.axes[3]) * dt * 420; }
  }
}
