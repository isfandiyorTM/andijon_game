import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

export const MEN = ['male02', 'male03', 'male06', 'male07', 'male08', 'male10', 'male11', 'male13', 'male14', 'male15', 'male20'], WOMEN = ['female05', 'female06', 'female07', 'female09', 'female14', 'female15'], COP = 'policemale03';
export type Move = 'idle' | 'idle2' | 'wait' | 'angry' | 'talk' | 'listen' | 'phone' | 'walk' | 'walk2' | 'cool' | 'run' | 'sprint' | 'sit' | 'wave' | 'dance' | 'cheer' | 'crouch';
const FILES: Record<Move, [man: string, woman?: string]> = { idle: ['m_idle_neutral_01', 'f_idle_neutral_01'], idle2: ['m_idle_neutral_03', 'f_idle_neutral_01'], wait: ['m_idle_waiting_01', 'f_idle_neutral_01'], angry: ['m_idle_angry_01'], talk: ['m_gestic_talk_neutral_01', 'f_gestic_talk_neutral_01'], listen: ['m_gestic_listen_neutral_01', 'f_gestic_talk_neutral_01'], phone: ['m_cell_phone_talk_01'], walk: ['m_walk_neutral_01', 'f_walk_neutral_01'], walk2: ['m_walk_neutral_02', 'f_walk_neutral_02'], cool: ['m_walk_cool_01', 'f_walk_neutral_02'], run: ['m_run_neutral_01', 'f_run_neutral_01'], sprint: ['m_run_fast_01', 'f_run_neutral_01'], sit: ['m_sit_chair_idle_neutral_01'], wave: ['m_wave_01'], dance: ['m_dancing_cool'], cheer: ['m_cheer_01'], crouch: ['m_crouch_idle'] };
interface Head { fps: number; clips: Record<string, { n: number; bones: string[]; at: number }> }
interface Clip { clip: T.AnimationClip; speed: number }
let clips: Promise<Map<string, Clip>> | null = null; const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), models = new Map<string, Promise<T.Group>>();
/** all movements; the forward motion is taken out and kept as a speed, so feet do not slide */
export function loadMoves() {
  return (clips ??= Promise.all([fetch('./people/moves.json').then((r) => r.json() as Promise<Head>), fetch('./people/moves.bin').then((r) => r.arrayBuffer())]).then(([h, bin]) => {
    const out = new Map<string, Clip>(); for (const [name, c] of Object.entries(h.clips)) {
      const B = c.bones.length, q = new Int16Array(bin, c.at, c.n * B * 4), m = new Int16Array(bin, c.at + q.byteLength, c.n * 3), times = Float32Array.from({ length: c.n }, (_, i) => i / h.fps), tracks: T.KeyframeTrack[] = []; const len = times[c.n - 1], dz = (m[(c.n - 1) * 3 + 2] - m[2]) / 8000, far = Math.abs(dz) > 0.5 ? dz : 0;
      c.bones.forEach((b, k) => { const v = new Float32Array(c.n * 4); for (let i = 0; i < c.n; i++) for (let a = 0; a < 4; a++) v[i * 4 + a] = q[(i * B + k) * 4 + a] / 32767; tracks.push(new T.QuaternionKeyframeTrack(`${b.replace(/ /g, '_')}.quaternion`, times, v)); });
      const p = new Float32Array(c.n * 3); for (let i = 0; i < c.n; i++) { p[i * 3] = m[i * 3] / 8000; p[i * 3 + 1] = m[i * 3 + 1] / 8000; p[i * 3 + 2] = m[i * 3 + 2] / 8000 - (far * i) / (c.n - 1); } tracks.push(new T.VectorKeyframeTrack('Bip01.position', times, p)); out.set(name, { clip: new T.AnimationClip(name, len, tracks), speed: far / len });
    } return out;
  }).catch((e) => { clips = null; throw e; }));
}
const model = (id: string) => { let p = models.get(id); if (!p) { p = loader.loadAsync(`./people/${id}.glb`).then((g) => { g.scene.traverse((o) => { const m = o as T.SkinnedMesh; if (m.isMesh) { m.frustumCulled = false; const mat = m.material as T.MeshStandardMaterial; mat.envMapIntensity = 0.8; } }); return g.scene; }); models.set(id, p); p.catch(() => models.delete(id)); } return p; };

/** A person who can be seen: model, skeleton and movements that blend into each other. */
export class Figure {
  readonly root = new T.Group(); readonly tilt = new T.Group(); ready = false; readonly loaded: Promise<void>; private mixer?: T.AnimationMixer; private acts = new Map<string, T.AnimationAction>(); private set!: Map<string, Clip>; private now: T.AnimationAction | null = null; private want: Move = 'idle'; private woman: boolean; private meshes: T.Mesh[] = []; private skip = 0;
  constructor(readonly id: string) {
    this.woman = id.startsWith('female'); this.root.add(this.tilt); this.loaded = Promise.all([model(id), loadMoves()]).then(([src, set]) => { const g = clone(src); this.tilt.add(g); this.set = set; this.mixer = new T.AnimationMixer(g); g.traverse((o) => { const m = o as T.Mesh; if (m.isMesh) this.meshes.push(m); }); this.ready = true; const w = this.want; this.want = 'sit'; this.play(w, 0); this.mixer.update(Math.random() * 3); }); this.loaded.catch((e) => console.warn(e));
  }
  /** natural speed of a movement in metres a second */
  speedOf(m: Move) { if (!this.set) return 1.3; const f = FILES[m]; return this.set.get((this.woman && f[1]) || f[0])?.speed || 1; }
  play(m: Move, fade = 0.22, speed = 0) {
    if (this.ready && (m !== this.want || !this.now)) { const f = FILES[m], n = (this.woman && f[1]) || f[0], c = this.set.get(n); if (c) { let a = this.acts.get(n); if (!a) this.acts.set(n, (a = this.mixer!.clipAction(c.clip))); if (a !== this.now) { a.reset().setEffectiveWeight(1).play(); if (this.now && fade) this.now.crossFadeTo(a, fade, false); else this.now?.stop(); this.now = a; } } } this.want = m; if (this.now) this.now.timeScale = speed ? speed / this.speedOf(m) : 1;
  }
  get move() { return this.want; }
  face(dx: number, dz: number, k = 1) { const a = Math.atan2(dx, dz); let d = a - this.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); this.root.rotation.y += d * k; }
  update(dt: number, dist: number) { if (!this.mixer) return; const s = dist < 28; for (const m of this.meshes) m.castShadow = s; this.skip += dt; if (dist > 45 && this.skip < 0.05) return; this.mixer.update(this.skip); this.skip = 0; }
  dispose() { this.mixer?.stopAllAction(); this.root.removeFromParent(); for (const m of this.meshes) (m as T.SkinnedMesh).skeleton?.dispose(); }
}
