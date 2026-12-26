import * as T from 'three';
import type { City, Road } from './city';

const GREEN = 16, YELLOW = 3, CLEAR = 2, HALF = GREEN + YELLOW + CLEAR;
/** Traffic lights at the real signal junctions: two directions take turns. */
export class Signals {
  /** light cluster of every street node, or -1 */ readonly node: Int16Array; readonly group = new T.Group(); private axis: number[] = []; private heads: { sig: number; a: number }[] = []; private lens!: T.InstancedMesh; private t = 0; private C = new T.Color(); private last = -1;
  constructor(city: City) {
    this.node = new Int16Array(city.nodes.length).fill(-1); const grid = new Map<string, number>(); for (const j of city.junctions) if (j.sig >= 0) grid.set(`${Math.round(j.x)},${Math.round(j.z)}`, j.sig); const members: number[][] = city.signals.map(() => []);
    city.nodes.forEach((n, i) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const s = grid.get(`${Math.round(n.x) + a},${Math.round(n.z) + b}`); if (s !== undefined && this.node[i] < 0) { this.node[i] = s; members[s].push(i); } } });
    const posts: { x: number; z: number; a: number; sig: number }[] = []; members.forEach((ns, s) => {
      const legs: { road: Road; a: number; x: number; z: number; w: number }[] = []; for (const i of ns) for (const r of city.nodes[i].out) { if (r.cls > 3) continue; const other = r.a === i ? r.b : r.a; if (this.node[other] === s) continue; if (r.one && r.a === i) continue; const p = r.pts, k = p.length, end = r.b === i; const dx = end ? p[k - 2] - p[k - 4] : p[0] - p[2], dz = end ? p[k - 1] - p[k - 3] : p[1] - p[3]; legs.push({ road: r, a: Math.atan2(dz, dx), x: city.nodes[i].x, z: city.nodes[i].z, w: r.w }); } // a = the way cars drive in
      const main = legs.reduce((m, l) => (!m || l.road.cls < m.road.cls ? l : m), legs[0]); this.axis[s] = main?.a ?? 0; for (const l of legs) { const back = 9 + l.w * 0.4, c = Math.cos(l.a), q = Math.sin(l.a), o = (l.road.one ? l.w / 2 : l.w / 2) + 1; posts.push({ x: l.x - c * back - q * o, z: l.z - q * back + c * o, a: l.a, sig: s }); }
    });
    const n = Math.max(1, posts.length), pole = new T.CylinderGeometry(0.06, 0.08, 3.6, 7); pole.translate(0, 1.8, 0); const box = new T.BoxGeometry(0.26, 0.95, 0.34); box.translate(0, 3.55, 0); const dark = new T.MeshStandardMaterial({ color: 0x1b1e20, roughness: 0.6 }), steel = new T.MeshStandardMaterial({ color: 0x8b9196, roughness: 0.5, metalness: 0.5 }), poles = new T.InstancedMesh(pole, steel, n), boxes = new T.InstancedMesh(box, dark, n), disc = new T.CircleGeometry(0.11, 14); disc.rotateY(-Math.PI / 2); disc.translate(-0.135, 0, 0);
    this.lens = new T.InstancedMesh(disc, new T.MeshBasicMaterial({ toneMapped: false }), n * 3); const M = new T.Matrix4(), P = new T.Matrix4(); posts.forEach((p, i) => { M.makeRotationY(-p.a).setPosition(p.x, 0, p.z); poles.setMatrixAt(i, M); boxes.setMatrixAt(i, M); for (let k = 0; k < 3; k++) this.lens.setMatrixAt(i * 3 + k, P.copy(M).multiply(new T.Matrix4().makeTranslation(0, 3.85 - k * 0.3, 0))); this.heads.push({ sig: p.sig, a: p.a }); }); poles.castShadow = boxes.castShadow = true; for (const m of [poles, boxes, this.lens]) { m.frustumCulled = false; if (!posts.length) m.count = 0; this.group.add(m); } this.paint(); this.posts = posts;
  }
  readonly posts: { x: number; z: number; a: number; sig: number }[];
  /** 0 red, 1 yellow, 2 green, for cars driving in direction a (radians) */
  state(sig: number, a: number): 0 | 1 | 2 { let t = (this.t + sig * 7.3) % (HALF * 2); const across = Math.abs(Math.sin(a - this.axis[sig])) > 0.7071; if (across) t = (t + HALF) % (HALF * 2); return t < GREEN ? 2 : t < GREEN + YELLOW ? 1 : 0; }
  update(dt: number) { this.t += dt; const k = Math.floor(this.t * 2); if (k !== this.last) { this.last = k; this.paint(); } }
  private paint() { this.heads.forEach((h, i) => { const s = this.state(h.sig, h.a); for (let k = 0; k < 3; k++) this.lens.setColorAt(i * 3 + k, k === s ? this.C.setRGB(...([[5, 0.12, 0.08], [5, 2.6, 0.1], [0.1, 4.5, 1.2]] as [number, number, number][])[s]) : k === 0 ? this.C.setRGB(0.09, 0.01, 0.01) : k === 1 ? this.C.setRGB(0.08, 0.05, 0.01) : this.C.setRGB(0.01, 0.07, 0.03)); }); if (this.lens.instanceColor) this.lens.instanceColor.needsUpdate = true; }
}
