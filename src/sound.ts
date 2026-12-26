import type { Vehicle } from './vehicle';
import { Radio } from './radio';

export interface Ears { x: number; z: number; rx: number; rz: number }
/** Everything is synthesised: engines, tyres, wind, rain, horns, siren, doors, thunder, steps and the radio. */
export class Sound {
  private ctx?: AudioContext; private master!: GainNode; private osc: { o: OscillatorNode; m: number }[] = []; private engine!: GainNode; private filter!: BiquadFilterNode; private tyre!: GainNode; private wind!: GainNode; private rumble!: GainNode; private horn!: GainNode; private noise!: AudioBuffer; private rain!: GainNode; private night!: GainNode; private sirenG!: GainNode; private sirenP!: StereoPannerNode; private bird = 3; private hornOsc: OscillatorNode[] = []; private turbo!: GainNode; private turboO!: OscillatorNode; private ears: Ears = { x: 0, z: 0, rx: 1, rz: 0 };
  muted = false; volume = 0.8; readonly radio = new Radio(); private paused = false;
  start() {
    if (this.ctx) { void this.ctx.resume(); return; } const x = (this.ctx = new AudioContext()); this.master = x.createGain(); this.master.gain.value = 0; const comp = x.createDynamicsCompressor(); this.master.connect(comp).connect(x.destination);
    this.noise = x.createBuffer(1, x.sampleRate * 2, x.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.engine = x.createGain(); this.engine.gain.value = 0; this.filter = x.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.Q.value = 1.1; const shaper = x.createWaveShaper(); shaper.curve = new Float32Array(257).map((_, i) => Math.tanh(((i - 128) / 128) * 2.2)); shaper.connect(this.filter).connect(this.engine).connect(this.master);
    for (const [m, g, type] of [[0.5, 0.42, 'sawtooth'], [1, 0.5, 'sawtooth'], [1.5, 0.12, 'square'], [2, 0.2, 'sawtooth'], [0.25, 0.22, 'triangle']] as [number, number, OscillatorType][]) { const o = x.createOscillator(), a = x.createGain(); o.type = type; a.gain.value = g; o.detune.value = Math.random() * 10 - 5; o.connect(a).connect(shaper); o.start(); this.osc.push({ o, m }); }
    const loop = (type: BiquadFilterType, f: number, q: number) => { const s = x.createBufferSource(); s.buffer = this.noise; s.loop = true; const b = x.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = x.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.master); s.start(0, Math.random()); return g; };
    this.tyre = loop('bandpass', 1050, 7); this.wind = loop('bandpass', 520, 0.5); this.rumble = loop('lowpass', 150, 0.6); this.rain = loop('highpass', 1800, 0.4);
    this.horn = x.createGain(); this.horn.gain.value = 0; for (const f of [415, 523]) { const o = x.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(this.horn); o.start(); this.hornOsc.push(o); } const hf = x.createBiquadFilter(); hf.frequency.value = 2400; this.horn.connect(hf).connect(this.master);
    { this.sirenG = x.createGain(); this.sirenG.gain.value = 0; this.sirenP = x.createStereoPanner(); const o = x.createOscillator(), l = x.createOscillator(), lg = x.createGain(), f = x.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 900; l.frequency.value = 0.28; lg.gain.value = 380; l.connect(lg).connect(o.frequency); f.type = 'lowpass'; f.frequency.value = 2100; o.connect(f).connect(this.sirenG).connect(this.sirenP).connect(this.master); o.start(); l.start(); }
    { this.night = x.createGain(); this.night.gain.value = 0; const o = x.createOscillator(), am = x.createGain(), l = x.createOscillator(), lg = x.createGain(); o.frequency.value = 4300; l.type = 'square'; l.frequency.value = 17; lg.gain.value = 0.5; am.gain.value = 0.5; l.connect(lg).connect(am.gain); o.connect(am).connect(this.night).connect(this.master); o.start(); l.start(); }
    { this.turbo = x.createGain(); this.turbo.gain.value = 0; this.turboO = x.createOscillator(); this.turboO.type = 'triangle'; this.turboO.connect(this.turbo).connect(this.master); this.turboO.start(); }
    this.radio.start(x, this.master); this.level();
  }
  private level() { if (this.ctx) this.master.gain.setTargetAtTime(this.muted || this.paused ? 0 : this.volume * 0.7, this.ctx.currentTime, 0.05); }
  setVolume(v: number) { this.volume = v; this.level(); }
  mute() { this.muted = !this.muted; this.level(); return this.muted; }
  /** silence while the map or a menu is open */
  pause(on: boolean) { this.paused = on; this.level(); }
  update(v: Vehicle | null, horn: boolean, road: boolean, o: { rain: number; wind: number; night: number; siren: { x: number; z: number } | null; me: Ears; sirenOwn: boolean; dead: boolean }) {
    const x = this.ctx; if (!x) return; this.ears = o.me; const t = x.currentTime, set = (p: AudioParam, val: number, k = 0.04) => p.setTargetAtTime(val, t, k); set(this.rain.gain, o.rain * (v ? 0.1 : 0.16), 0.5); set(this.night.gain, o.night > 0.7 && o.rain < 0.1 ? (v ? 0.003 : 0.011) : 0, 0.6);
    const s = o.siren, d = s ? Math.hypot(s.x - o.me.x, s.z - o.me.z) : 999; set(this.sirenG.gain, o.sirenOwn ? 0.07 : s ? 0.13 * Math.max(0, 1 - d / 240) ** 2 : 0, 0.08); if (s) set(this.sirenP.pan, Math.max(-0.9, Math.min(0.9, ((s.x - o.me.x) * o.me.rx + (s.z - o.me.z) * o.me.rz) / Math.max(12, d)))); if ((this.bird -= 0.016) < 0) { this.bird = 2 + Math.random() * 7; if (o.night < 0.3 && o.rain < 0.1) this.chirp(v ? 0.012 : 0.03); }
    if (!v) { set(this.engine.gain, 0, 0.1); for (const g of [this.tyre, this.wind, this.rumble, this.turbo, this.horn]) set(g.gain, 0); return; } const size = v.info.kg / 1070, f = (v.rpm / 30) * (v.info.kg < 900 ? 1.12 : 1 / size ** 0.25); for (const { o: q, m } of this.osc) set(q.frequency, f * m, 0.02);
    set(this.filter.frequency, 220 + v.throttle * 900 + v.rpm * 0.22); set(this.engine.gain, o.dead ? 0 : 0.13 + v.throttle * 0.15 + v.rpm / 45000); set(this.turboO.frequency, 900 + v.rpm * 1.1, 0.12); set(this.turbo.gain, !o.dead && v.info.hp * v.tune.power > 112 ? v.throttle * 0.012 * Math.min(1, v.rpm / 4000) : 0, 0.15);
    set(this.tyre.gain, v.slide > 0.25 && road ? Math.min(0.5, (v.slide - 0.25) * 0.75) * (v.tune.wet < 0.9 ? 0.45 : 1) : 0, 0.05); set(this.wind.gain, Math.min(0.22, (v.speed / 45) ** 2 * 0.3) + o.wind * 0.012); set(this.rumble.gain, Math.min(road ? 0.25 : 0.7, Math.abs(v.speed) * (road ? 0.012 : 0.06))); set(this.horn.gain, horn ? 0.12 : 0, 0.01); const hp = v.info.kg < 900 ? 1.2 : 1; this.hornOsc[0].frequency.value = 415 * hp; this.hornOsc[1].frequency.value = 523 * hp;
  }
  /** how loud and on which side something is */
  private place(x: number, z: number, far: number) { const c = this.ctx!, d = Math.hypot(x - this.ears.x, z - this.ears.z), g = c.createGain(), p = c.createStereoPanner(); g.gain.value = Math.max(0, 1 - d / far) ** 1.6; p.pan.value = Math.max(-0.9, Math.min(0.9, ((x - this.ears.x) * this.ears.rx + (z - this.ears.z) * this.ears.rz) / Math.max(8, d))); g.connect(p).connect(this.master); return g; }
  private burst(type: BiquadFilterType, f: number, q: number, gain: number, len: number, out: AudioNode = this.master, f1 = f) { const x = this.ctx; if (!x) return; const s = x.createBufferSource(), b = x.createBiquadFilter(), g = x.createGain(), t = x.currentTime; s.buffer = this.noise; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + len); g.gain.setValueAtTime(Math.max(0.0002, gain), t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + len + 0.05); }
  private tone(f: number, len: number, gain: number, type: OscillatorType = 'sine', at = 0, f1 = f, out: AudioNode = this.master) { const x = this.ctx; if (!x) return; const o = x.createOscillator(), g = x.createGain(), t = x.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f1, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05); }
  crash(power: number) { if (!this.ctx) return; this.burst('lowpass', 500 + power * 260, 0.7, Math.min(1, 0.12 * power), 0.35); if (power > 3) { this.burst('bandpass', 2600, 3, Math.min(0.3, 0.03 * power), 0.5); for (let i = 0; i < 4; i++) this.tone(1800 + Math.random() * 2600, 0.25, 0.018, 'triangle', Math.random() * 0.25); } }
  thud(x: number, z: number, k: number) { if (this.ctx) this.burst('lowpass', 420, 0.8, Math.min(0.9, k), 0.25, this.place(x, z, 70)); }
  boom(x: number, z: number) { if (this.ctx) this.burst('lowpass', 900, 0.5, 1.6, 1.8, this.place(x, z, 400), 60); }
  thunder(far: number) { if (this.ctx) this.burst('lowpass', 260 / Math.max(0.6, far * 0.6), 0.4, 0.9 / Math.max(0.7, far), 2.6 + far * 0.4, this.master, 45); }
  door() { this.burst('lowpass', 700, 1, 0.35, 0.12); this.burst('bandpass', 1500, 4, 0.1, 0.06); }
  step(run: boolean) { this.burst('lowpass', run ? 900 : 700, 1, run ? 0.07 : 0.035, 0.07); }
  /** another driver hoots */
  honk(x: number, z: number) { const c = this.ctx; if (!c) return; const out = this.place(x, z, 90), f = 380 + Math.random() * 120, l = 0.22 + Math.random() * 0.5; for (const k of [1, 1.26]) this.tone(f * k, l, 0.07, 'square', 0, f * k, out); if (Math.random() < 0.4) for (const k of [1, 1.26]) this.tone(f * k, 0.2, 0.07, 'square', l + 0.12, f * k, out); }
  scream(x: number, z: number) { const c = this.ctx; if (!c) return; const f = 480 + Math.random() * 380; this.tone(f, 0.45, 0.07, 'sawtooth', 0, f * 1.35, this.place(x, z, 60)); }
  coin() { this.tone(988, 0.12, 0.12, 'triangle'); this.tone(1319, 0.35, 0.12, 'triangle', 0.09); }
  tick() { this.tone(1500, 0.04, 0.04, 'square'); }
  bad() { this.tone(220, 0.4, 0.14, 'sawtooth', 0, 110); }
  win() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i === 3 ? 0.8 : 0.22, 0.12, 'triangle', i * 0.13)); }
  start321(go: boolean) { this.tone(go ? 880 : 440, go ? 0.7 : 0.25, 0.16, 'square'); }
  roller() { this.burst('bandpass', 420, 1.5, 0.22, 1.5, this.master, 900); for (let i = 0; i < 14; i++) this.tone(150 + (i % 3) * 40, 0.05, 0.03, 'square', i * 0.1); }
  starter() { for (let i = 0; i < 5; i++) this.burst('bandpass', 300, 3, 0.12, 0.08); this.tone(70, 0.5, 0.12, 'sawtooth', 0, 95); }
  private chirp(k: number) { const f = 2600 + Math.random() * 1800, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) this.tone(f, 0.08, k, 'sine', i * 0.13, f * (0.8 + Math.random() * 0.5)); }
}
