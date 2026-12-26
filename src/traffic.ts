import * as T from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { City, Road } from './city';
import type { TileMesh } from './cityBuild';
import type { Pose } from './fleet';
import type { Signals } from './signals';
import { slice, type Leg } from './route';
import { FLEET, PAINTS, type CarInfo } from './specs';

/** anything a driver has to stop for */
export interface Thing { x: number; z: number; vx: number; vz: number; r: number; who?: unknown }
interface Stop { s: number; exit: number; node: number; from: Leg; to: Leg; c0: number; c1: number; ok: boolean; wait: number }
export interface Npc extends Pose {
  id: number; info: CarInfo; kind: number; mode: 'drive' | 'parked' | 'hit' | 'wreck'; v: number; pts: number[]; cum: number[]; lim: number[]; s: number; at: number; leg: Leg; lane: number; stops: Stop[]; sig: number;
  body: RAPIER.RigidBody | null; vx: number; vz: number; w: number; set: { x: number; z: number; w: number } | null; gap: number; lead: number; leadThing: Thing | null; stuck: number; rest: number; dodge: number; dodgeTo: number; hurry: number; keep: boolean; spot: string; gone: boolean; mood: number; /** seconds without moving */ jam: number; /** drives through other cars for a moment, to undo a knot far from the player */ ghost: number;
}
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const LIMIT = [18, 15, 12, 7.5, 4];

/** cars that follow their lane do not push each other; everything else pushes everything */
const ONLANE = 0x0002fffd, LOOSE = 0x0004ffff;
/** The other cars of Andijan: they keep to their lane, follow each other, stop at red lights and give way. */
export class Traffic {
  readonly cars: Npc[] = []; density = 1; onHit: (n: Npc, dv: number) => void = () => {}; onHorn: (x: number, z: number) => void = () => {};
  private nodeR: Float32Array; private degree: Uint8Array; private inside = new Map<number, Npc[]>(); private spots = new Map<string, { x: number; z: number; dx: number; dz: number }[]>(); private taken = new Set<string>(); private pick: number[] = []; private paints: { c: T.Color; n: number }[]; private id = 1; private tick = 0; private grid = new Map<number, Npc[]>(); private max: number; private maxParked: number;
  constructor(private city: City, private signals: Signals, private R: typeof RAPIER, private world: RAPIER.World, hq: boolean) {
    this.max = hq ? 64 : 20; this.maxParked = hq ? 70 : 24; this.degree = new Uint8Array(city.nodes.length); this.nodeR = new Float32Array(city.nodes.length); city.nodes.forEach((n, i) => { const l = n.out.filter((r) => r.cls < 4); this.degree[i] = l.length; this.nodeR[i] = l.length > 2 ? Math.max(...l.map((r) => r.w)) * 0.55 + 2.2 : l.length === 2 ? 1 : 1.5; });
    FLEET.forEach((c, i) => { for (let k = 0; k < c.often; k++) this.pick.push(i); }); this.paints = PAINTS.map(([, h, n]) => ({ c: new T.Color(h), n })); const old = city.onTile; city.onTile = (t, add) => { old(t, add); this.tile(t, add); };
  }
  /** parked cars come and go with their map tile */
  private tile(t: TileMesh, add: boolean) { if (!add) { this.spots.delete(t.key); for (const n of this.cars) if (n.mode === 'parked' && n.spot.startsWith(t.key + ':')) this.remove(n); return; } const l = []; for (let i = 0; i < t.parks.length; i += 4) l.push({ x: t.parks[i], z: t.parks[i + 1], dx: t.parks[i + 2], dz: t.parks[i + 3] }); this.spots.set(t.key, l); }
  private colour(rnd: number) { let k = rnd * this.paints.reduce((s, p) => s + p.n, 0); for (const p of this.paints) if ((k -= p.n) < 0) return p.c; return this.paints[0].c; }
  make(kind: number, x: number, z: number, yaw: number, mode: Npc['mode'], paint?: T.Color): Npc {
    const n: Npc = { id: this.id++, info: FLEET[kind], kind, mode, x, y: 0, z, yaw, steer: 0, spin: Math.random() * 6, paint: paint ?? this.colour(Math.random()), head: 0, tail: 0, left: 0, right: 0, v: 0, pts: [], cum: [], lim: [], s: 0, at: 0, leg: { road: this.city.roads[0], dir: 1 }, lane: 0, stops: [], sig: -1, body: null, vx: 0, vz: 0, w: 0, set: null, gap: 99, lead: 99, leadThing: null, stuck: 0, rest: 0, dodge: 0, dodgeTo: 0, hurry: 0.85 + Math.random() * 0.3, keep: false, spot: '', gone: false, mood: 0, jam: 0, ghost: 0 }; this.cars.push(n); return n;
  }
  remove(n: Npc) { if (n.gone) return; n.gone = true; if (n.body) { this.world.removeRigidBody(n.body); n.body = null; } for (const st of n.stops) this.leave(n, st.node); const i = this.cars.indexOf(n); if (i >= 0) this.cars.splice(i, 1); }
  /** a parked car that was taken does not come back */
  take(n: Npc) { if (n.spot) this.taken.add(n.spot); this.remove(n); }

  // ------------------------------------------------------------------ the way ahead
  private offset(r: Road, dir: number, lane: number) { const half = r.one ? r.w : r.w / 2, n = Math.max(1, Math.floor(half / 3.3)), i = Math.min(lane, n - 1); return (r.one ? -r.w / 2 : 0) + ((i + 0.5) * half) / n || dir * 0; }
  private ends(l: Leg): [number, number] { const a = l.dir > 0 ? l.road.a : l.road.b, b = l.dir > 0 ? l.road.b : l.road.a, L = l.road.len; let r0 = this.nodeR[a], r1 = this.nodeR[b]; if (r0 + r1 > L * 0.8) { const k = (L * 0.8) / (r0 + r1); r0 *= k; r1 *= k; } return l.dir > 0 ? [r0, L - r1] : [L - r0, r1]; }
  private push(n: Npc, x: number, z: number, lim: number) { const k = n.pts.length; if (k) { const d = Math.hypot(x - n.pts[k - 2], z - n.pts[k - 1]); if (d < 0.25) return; n.cum.push(n.cum[n.cum.length - 1] + d); } else n.cum.push(0); n.pts.push(x, z); n.lim.push(lim); }
  private lay(n: Npc, l: Leg, s0: number, s1: number, bridge: boolean) {
    const c = slice(l.road, s0, s1), m = c.length / 2, o = this.offset(l.road, l.dir, n.lane), lim = LIMIT[l.road.cls] * (l.road.w < 5 ? 0.75 : 1), out: number[] = []; if (m < 2) return;
    for (let i = 0; i < m; i++) { const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1); let dx = c[b * 2] - c[a * 2], dz = c[b * 2 + 1] - c[a * 2 + 1]; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; out.push(c[i * 2] - dz * o, c[i * 2 + 1] + dx * o); }
    if (bridge && n.pts.length >= 4) { // a smooth curve through the junction
      const k = n.pts.length, x0 = n.pts[k - 2], z0 = n.pts[k - 1]; let ax = x0 - n.pts[k - 4], az = z0 - n.pts[k - 3], bx = out[2] - out[0], bz = out[3] - out[1]; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb; const d = Math.hypot(out[0] - x0, out[1] - z0), turn = Math.abs(wrap(Math.atan2(bz, bx) - Math.atan2(az, ax))), h = Math.max(d * 0.42, turn > 2.6 ? 4 : 0), v = turn < 0.35 ? lim : turn < 1.1 ? 8 : turn < 2.2 ? 5.6 : 3, q = Math.max(2, Math.ceil((d + turn * 3) / 1.8));
      for (let i = 1; i < q; i++) { const t = i / q, u = 1 - t, B = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; this.push(n, B[0] * x0 + B[1] * (x0 + ax * h) + B[2] * (out[0] - bx * h) + B[3] * out[0], B[0] * z0 + B[1] * (z0 + az * h) + B[2] * (out[1] - bz * h) + B[3] * out[1], v); }
    }
    for (let i = 0; i < m; i++) this.push(n, out[i * 2], out[i * 2 + 1], lim);
  }
  private extend(n: Npc) {
    let guard = 0; while (n.cum[n.cum.length - 1] - n.s < 75 && guard++ < 12) {
      const from = n.leg, node = from.dir > 0 ? from.road.b : from.road.a, to = this.choose(from, node), end = n.cum[n.cum.length - 1], c0 = n.cum.length - 1; if (to.road.w / (to.road.one ? 1 : 2) < 6.6) n.lane = 0; else if (Math.random() < 0.3) n.lane = Math.random() < 0.5 ? 0 : 1; const [s0, s1] = this.ends(to); const c = slice(to.road, s0, s1); if (c.length < 4) { n.leg = to; continue; } this.lay(n, to, s0, s1, true); n.leg = to;
      let c1 = c0; const first = this.firstOf(to, n, s0); for (let i = c0; i < n.cum.length; i++) { c1 = i; if (Math.hypot(n.pts[i * 2] - first[0], n.pts[i * 2 + 1] - first[1]) < 0.6) break; } if (this.degree[node] > 2 || this.signals.node[node] >= 0) n.stops.push({ s: end, exit: n.cum[c1], node, from, to, c0, c1, ok: false, wait: 0 });
    }
    if (n.at > 60) { const k = n.at - 20; n.pts.splice(0, k * 2); n.cum.splice(0, k); n.lim.splice(0, k); n.at -= k; for (const s of n.stops) { s.c0 = Math.max(0, s.c0 - k); s.c1 = Math.max(0, s.c1 - k); } }
  }
  private firstOf(l: Leg, n: Npc, s0: number) { const c = slice(l.road, s0, s0 + l.dir * 0.5), o = this.offset(l.road, l.dir, n.lane); let dx = c[2] - c[0], dz = c[3] - c[1]; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d; return [c[0] - dz * o, c[1] + dx * o]; }
  private choose(from: Leg, node: number): Leg {
    const p = from.road.pts, k = p.length, a0 = from.dir > 0 ? Math.atan2(p[k - 1] - p[k - 3], p[k - 2] - p[k - 4]) : Math.atan2(p[1] - p[3], p[0] - p[2]), opts: { l: Leg; w: number }[] = [];
    for (const r of this.city.nodes[node].out) { if (r === from.road || r.cls > 3 || (r.one && r.a !== node)) continue; const dir = r.a === node ? 1 : -1, q = r.pts, m = q.length, a = dir > 0 ? Math.atan2(q[3] - q[1], q[2] - q[0]) : Math.atan2(q[m - 3] - q[m - 1], q[m - 4] - q[m - 2]), t = Math.abs(wrap(a - a0)); if (t > 2.7) continue; opts.push({ l: { road: r, dir }, w: [12, 9, 5, 0.8][r.cls] * (t < 0.6 ? 3 : 1) * (r.w < 4.6 ? 0.15 : 1) }); }
    if (!opts.length) return { road: from.road, dir: from.road.one ? from.dir : (-from.dir as 1 | -1) }; let q = Math.random() * opts.reduce((s, o) => s + o.w, 0); for (const o of opts) if ((q -= o.w) <= 0) return o.l; return opts[0].l;
  }
  /** put a car on a lane */
  spawn(kind: number, road: Road, dir: 1 | -1, s: number, v: number, paint?: T.Color) { const n = this.make(kind, 0, 0, 0, 'drive', paint); n.lane = Math.random() < 0.45 ? 1 : 0; n.leg = { road, dir }; const [, s1] = this.ends(n.leg); this.lay(n, n.leg, s, s1, false); if (n.pts.length < 4) { this.remove(n); return null; } n.s = Math.min(n.info.xf - n.info.xr + 0.5, n.cum[n.cum.length - 1] * 0.5); n.v = v; this.extend(n); this.pose(n, 1); return n; }

  // ------------------------------------------------------------------ moving
  private sample(n: Npc, s: number, from = n.at): [number, number, number] { const c = n.cum; let i = Math.min(from, c.length - 2); while (i > 0 && c[i] > s) i--; while (i < c.length - 2 && c[i + 1] < s) i++; const l = c[i + 1] - c[i] || 1, t = (s - c[i]) / l, p = n.pts, k = i * 2; return [p[k] + (p[k + 2] - p[k]) * t, p[k + 1] + (p[k + 3] - p[k + 1]) * t, i]; }
  /** the back wheels follow the front ones along the lane */
  private target(n: Npc): [number, number, number] { const wb = n.info.xf - n.info.xr, f = this.sample(n, n.s), r = this.sample(n, n.s - wb); let dx = f[0] - r[0], dz = f[1] - r[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; n.at = f[2]; const side = n.dodge; return [r[0] - dx * n.info.xr - dz * side, r[1] - dz * n.info.xr + dx * side, Math.atan2(-dz, dx)]; }
  private pose(n: Npc, dt: number) { const [x, z, yaw] = this.target(n), q = this.sample(n, n.s + 1.2), p = this.sample(n, n.s), a = Math.atan2(-(q[1] - p[1]), q[0] - p[0]); n.steer += (Math.max(-0.6, Math.min(0.6, -wrap(a - yaw) * 1.3)) - n.steer) * Math.min(1, dt * 8); n.vx = Math.cos(yaw) * n.v; n.vz = -Math.sin(yaw) * n.v; n.x = x; n.z = z; n.yaw = yaw; }
  private leave(n: Npc, node: number) { const l = this.inside.get(node); if (!l) return; const i = l.indexOf(n); if (i >= 0) l.splice(i, 1); if (!l.length) this.inside.delete(node); }
  private cross(a: Npc, sa: Stop, b: Npc, sb: Stop) { if (sa.from.road === sb.from.road && sa.from.dir === sb.from.dir) return false; for (let i = sa.c0; i <= sa.c1; i++) for (let k = sb.c0; k <= sb.c1; k++) if (Math.hypot(a.pts[i * 2] - b.pts[k * 2], a.pts[i * 2 + 1] - b.pts[k * 2 + 1]) < 2.4) return true; return false; }
  private mayEnter(n: Npc, st: Stop, dist: number, dt: number) {
    if (st.ok) return true; const sig = this.signals.node[st.node]; if (sig >= 0 && n.sig !== sig) { const k = n.pts, i = st.c0 * 2, a = Math.atan2(k[i + 1] - k[i - 1], k[i] - k[i - 2]), g = this.signals.state(sig, a); if (g === 0 || (g === 1 && dist > (n.v * n.v) / 9)) return false; }
    if (dist > 13) return true; st.wait += dt; const others = this.inside.get(st.node) ?? []; if (st.wait < 14) for (const o of others) { const so = o.stops.find((q) => q.node === st.node); if (so && this.cross(n, st, o, so)) return false; }
    if (sig < 0 && st.wait < 7) for (const o of this.cars) { if (o === n || o.mode !== 'drive' || Math.abs(o.x - n.x) + Math.abs(o.z - n.z) > 60) continue; const so = o.stops[0]; if (so && so.node === st.node && !so.ok && so.from.road.cls < st.from.road.cls && so.s - o.s < o.v * 3 && o.v > 2 && this.cross(n, st, o, so)) return false; }
    st.ok = true; if (sig >= 0) n.sig = sig; others.push(n); this.inside.set(st.node, others); return true;
  }
  /** looks along its own lane for the nearest thing in the way */
  private look(n: Npc, things: Thing[]) {
    const front = n.info.L / 2 - n.info.xf, far = 7 + n.v * 2.2 + (n.v * n.v) / 12, pts: number[] = []; let i = n.at; const o = n.dodgeTo; for (let d = 0.5; d < far; d += 1.6) { const p = this.sample(n, n.s + front + d, i); const q = Math.min(p[2] * 2, n.pts.length - 4); let ox = 0, oz = 0; if (o) { const dx = n.pts[q + 2] - n.pts[q], dz = n.pts[q + 3] - n.pts[q + 1], l = Math.hypot(dx, dz) || 1; ox = (-dz / l) * o; oz = (dx / l) * o; } i = p[2]; pts.push(p[0] + ox, p[1] + oz); }
    n.gap = 99; n.lead = 99; n.leadThing = null; const hx = Math.cos(n.yaw), hz = -Math.sin(n.yaw), test = (x: number, z: number, vx: number, vz: number, r: number, what: Thing | null) => { const w = r + n.info.W / 2 + 0.25; for (let k = 0; k < pts.length; k += 2) { const e = Math.hypot(pts[k] - x, pts[k + 1] - z); if (e < w) { const g = Math.max(0, 0.5 + k * 0.8 - Math.sqrt(Math.max(0, w * w - e * e)) * 0.4 - r * 0.5); if (g < n.gap) { const a = Math.min(k, pts.length - 4), dx = pts[a + 2] - pts[a], dz = pts[a + 3] - pts[a + 1], l = Math.hypot(dx, dz) || 1; n.gap = g; n.lead = (vx * dx + vz * dz) / l; n.leadThing = what; } return; } } };
    const R = far + 6; if (n.ghost <= 0) for (let gx = Math.floor((n.x - R) / 24); gx <= Math.floor((n.x + R) / 24); gx++) for (let gz = Math.floor((n.z - R) / 24); gz <= Math.floor((n.z + R) / 24); gz++) for (const c of this.grid.get(gx * 7919 + gz) ?? []) { if (c === n) continue; const dx = c.x - n.x, dz = c.z - n.z; if (dx * hx + dz * hz < -2 || Math.hypot(dx, dz) > R) continue; const cx = Math.cos(c.yaw), cz = -Math.sin(c.yaw); if (c.mode === 'drive' && cx * hx + cz * hz < -0.5) continue; for (const k of [-0.36, 0, 0.36]) test(c.x + cx * c.info.L * k, c.z + cz * c.info.L * k, c.vx, c.vz, c.info.W / 2, c.mode === 'drive' ? null : { x: c.x, z: c.z, vx: c.vx, vz: c.vz, r: 1, who: c }); }
    for (const t of things) { const dx = t.x - n.x, dz = t.z - n.z; if (Math.hypot(dx, dz) < R && dx * hx + dz * hz > -1) test(t.x, t.z, t.vx, t.vz, t.r, t); }
  }
  private drive(n: Npc, dt: number, i: number, things: Thing[], sound: { x: number; z: number }) {
    if ((this.tick + i) % 3 === 0) this.look(n, things); this.extend(n); let top = LIMIT[0]; const front = n.info.L / 2 - n.info.xf; for (let k = n.at; k < n.cum.length && n.cum[k] - n.s < 45; k++) top = Math.min(top, Math.sqrt((n.lim[k] * n.hurry) ** 2 + 4.6 * Math.max(0, n.cum[k] - n.s))); if (n.dodgeTo) top = Math.min(top, 5);
    let gap = n.gap - 1.2, lead = n.lead; const st = n.stops[0]; if (st) { const d = st.s - n.s - front; if (d < 45 && !this.mayEnter(n, st, d, dt) && d > -3) { if (d < gap) { gap = Math.max(0.01, d - 0.4); lead = 0; } } if (n.s > st.exit + 2) { this.leave(n, st.node); n.stops.shift(); } }
    if (!n.stops.length && n.s > 0 && n.sig >= 0 && !st) n.sig = -1; const want = lead > 50 ? 0 : 1.6 + n.v * 1.15 + (n.v * (n.v - Math.max(0, lead))) / (2 * Math.sqrt(1.7 * 2.6)), acc = Math.max(-8, 2 * (1 - (n.v / Math.max(0.5, top)) ** 4 - (lead > 50 ? 0 : (Math.max(0, want) / Math.max(0.15, gap)) ** 2))); n.v = Math.max(0, n.v + acc * dt); if (gap < 0.3 && lead < 0.5) n.v = 0; n.tail = acc < -0.7 || n.v < 0.3 ? 1 : n.head ? 0.2 : 0; n.s += n.v * dt; n.spin += (n.v * dt) / n.info.r;
    const turn = st && st.s - n.s < 26 ? st : null; let t = 0; if (turn) { const p = n.pts, a = turn.c0 * 2, b = Math.min(turn.c1 * 2, p.length - 4); if (a >= 2) t = wrap(Math.atan2(p[b + 3] - p[b + 1], p[b + 2] - p[b]) - Math.atan2(p[a + 1] - p[a - 1], p[a] - p[a - 2])); } n.left = +(t < -0.5 || (n.dodgeTo < 0 && n.dodge > n.dodgeTo + 0.3)); n.right = +(t > 0.5);
    // stuck behind something that does not move: hoot, then drive round it
    n.stuck = n.v < 0.4 && n.leadThing && n.gap < 6 ? n.stuck + dt : Math.max(0, n.stuck - dt * 2); if (n.stuck > 3 && n.mood < 1) { n.mood = 1; if (Math.hypot(n.x - sound.x, n.z - sound.z) < 60) this.onHorn(n.x, n.z); } if (n.stuck > 6 && !n.dodgeTo && n.leg.road.w > 5) { n.dodgeTo = -(n.info.W / 2 + 1.7); n.rest = 7; n.stuck = 0; n.mood = 0; } if (n.dodgeTo) { n.rest -= dt; if (n.rest < 0) { n.dodgeTo = 0; } } n.dodge += Math.max(-dt * 1.3 * Math.min(1, n.v), Math.min(dt * 1.3 * Math.min(1, n.v), n.dodgeTo - n.dodge));
  }
  /** after a crash: drive on if the road is near and the car still points along it */
  private replan(n: Npc, any = false) {
    const q = this.city.nearest(n.x, n.z, 3); if (!q || q.d > q.road.w / 2 + 2.5) return false; const hx = Math.cos(n.yaw), hz = -Math.sin(n.yaw); const dir: 1 | -1 = q.road.one || q.dx * hx + q.dz * hz > 0 ? 1 : -1; if ((q.dx * hx + q.dz * hz) * dir < (any ? -0.6 : 0.35)) return false; let s = 0; { let best = 1e9, run = 0; const p = q.road.pts; for (let i = 2; i < p.length; i += 2) { const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]), t = Math.max(0, Math.min(1, ((q.x - p[i - 2]) * (p[i] - p[i - 2]) + (q.z - p[i - 1]) * (p[i + 1] - p[i - 1])) / (l * l || 1))), d = Math.hypot(p[i - 2] + (p[i] - p[i - 2]) * t - q.x, p[i - 1] + (p[i + 1] - p[i - 1]) * t - q.z); if (d < best) { best = d; s = run + t * l; } run += l; } }
    const leg: Leg = { road: q.road, dir }, [, s1] = this.ends(leg), s0 = s + dir * 11; if ((s1 - s0) * dir < 4) return false; for (const st of n.stops) this.leave(n, st.node); n.stops = []; n.pts = []; n.cum = []; n.lim = []; n.at = 0; n.sig = -1; const R = n.info.xr, F = n.info.xf; this.push(n, n.x + hx * (R - 0.5), n.z + hz * (R - 0.5), 4); this.push(n, n.x + hx * F, n.z + hz * F, 4); n.leg = leg; this.lay(n, leg, s0, s1, true); n.s = F - R + 0.5; n.v = 0; n.dodge = n.dodgeTo = 0; n.mode = 'drive'; n.body?.collider(0)?.setCollisionGroups(ONLANE); n.stuck = 0; this.extend(n); return true;
  }
  /** puts a car that cannot drive on back into its lane; for cars a mission needs */
  rescue(n: Npc) {
    const q = this.city.nearest(n.x, n.z, 3, true); if (!q) return false; const p = q.road.pts, dir: 1 | -1 = q.road.one || q.dx * Math.cos(n.yaw) - q.dz * Math.sin(n.yaw) > 0 ? 1 : -1; let s = 0, run = 0, best = 1e9; for (let i = 2; i < p.length; i += 2) { const ax = p[i - 2], az = p[i - 1], dx = p[i] - ax, dz = p[i + 1] - az, l = Math.hypot(dx, dz) || 1e-6, t = Math.max(0, Math.min(1, ((q.x - ax) * dx + (q.z - az) * dz) / (l * l))), d = Math.hypot(ax + dx * t - q.x, az + dz * t - q.z); if (d < best) { best = d; s = run + t * l; } run += l; }
    const leg: Leg = { road: q.road, dir }, [s0, s1] = this.ends(leg); if ((s1 - s) * dir < 12) s = s1 - dir * Math.min(12, Math.abs(s1 - s0)); if ((s - s0) * dir < 0) s = s0; if (n.body) { this.world.removeRigidBody(n.body); n.body = null; n.set = null; } for (const st of n.stops) this.leave(n, st.node);
    n.stops = []; n.pts = []; n.cum = []; n.lim = []; n.at = 0; n.sig = -1; n.leg = leg; this.lay(n, leg, s, s1, false); if (n.pts.length < 4) { n.mode = 'wreck'; return false; } n.s = Math.min(n.info.xf - n.info.xr + 0.5, n.cum[n.cum.length - 1] * 0.5); n.v = n.vx = n.vz = n.rest = n.stuck = n.jam = n.dodge = n.dodgeTo = n.left = n.right = 0; n.ghost = 3.5; n.gap = n.lead = 99; n.mode = 'drive'; this.extend(n); this.pose(n, 1); return true;
  }
  /** a crash or a push from the game */
  bump(n: Npc) { if (n.mode === 'hit' || n.mode === 'wreck') return; if (n.mode === 'parked') n.rest = -1e9; else n.rest = 0; n.mode = 'hit'; n.keep = true; n.body?.collider(0)?.setCollisionGroups(LOOSE); for (const s of n.stops) this.leave(n, s.node); }

  update(dt: number, p: { x: number; z: number }, dir: { x: number; z: number }, cam: { x: number; z: number; dx: number; dz: number }, things: Thing[], night: number, hour: number) {
    this.tick++; this.grid.clear(); for (const n of this.cars) { const k = Math.floor(n.x / 24) * 7919 + Math.floor(n.z / 24), a = this.grid.get(k); if (a) a.push(n); else this.grid.set(k, [n]); }
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const n = this.cars[i], d = Math.hypot(n.x - p.x, n.z - p.z), near = d < 42; if (!n.spot.startsWith('mission') && d > (n.keep && n.mode !== 'drive' ? 260 : 430) && !(n.mode === 'parked' && d < 520)) { this.remove(n); continue; } if (n.mode !== 'parked') { // knots and wrecks
        n.jam = Math.abs(n.v) < 0.25 ? n.jam + dt : 0; if (n.ghost > 0) n.ghost -= dt; const seen = d < 130 && (n.x - cam.x) * cam.dx + (n.z - cam.z) * cam.dz > d * 0.3; if (!n.spot.startsWith('mission') && !seen && d > 25 && (n.jam > 75 || (n.mode === 'wreck' && n.jam > 14))) { this.remove(n); continue; }
        if (n.mode === 'wreck' && n.jam > 9 && Math.floor(n.jam / 4) !== Math.floor((n.jam - dt) / 4)) this.replan(n, true); if (n.mode === 'drive' && n.jam > 14 && n.gap < 1 && n.lead < 0.4 && !near && !n.leadThing) { n.ghost = 3.5; n.jam = 0; n.gap = n.lead = 99; }
      } n.head = n.mode === 'parked' ? 0 : night > 0.25 ? 1 : 0;
      if (near && !n.body) { const c = n.info, b = (n.body = this.world.createRigidBody(this.R.RigidBodyDesc.dynamic().setTranslation(n.x, 0, n.z).setRotation({ x: 0, y: Math.sin(n.yaw / 2), z: 0, w: Math.cos(n.yaw / 2) }).enabledTranslations(true, false, true).enabledRotations(false, true, false).setAdditionalMassProperties(c.kg, { x: 0, y: 0.5, z: 0 }, { x: 400, y: c.kg * 1.4, z: 1400 }, { x: 0, y: 0, z: 0, w: 1 }).setCanSleep(true))); this.world.createCollider(this.R.ColliderDesc.roundCuboid(c.L / 2 - 0.1, 0.42, Math.min(1.85, c.W) / 2 - 0.1, 0.1).setTranslation(0, 0.75, 0).setDensity(0).setFriction(0.25).setRestitution(0.1).setCollisionGroups(n.mode === 'drive' ? ONLANE : LOOSE), b); n.set = { x: 0, z: 0, w: 0 }; }
      else if (!near && n.body && d > 55 && n.mode !== 'hit') { this.world.removeRigidBody(n.body); n.body = null; n.set = null; }
      if (n.body && n.set) { // did anything push it since the last frame?
        const v = n.body.linvel(), w = n.body.angvel().y, dv = Math.hypot(v.x - n.set.x, v.z - n.set.z); if (n.mode !== 'hit' && n.mode !== 'wreck' ? dv > 0.8 || Math.abs(w - n.set.w) > 0.9 : dv > 2.5) { this.onHit(n, dv); this.bump(n); }
        if (n.mode === 'hit' || n.mode === 'wreck') {
          const t = n.body.translation(), r = n.body.rotation(); n.x = t.x; n.z = t.z; n.yaw = 2 * Math.atan2(r.y, r.w); const c = Math.cos(n.yaw), s = -Math.sin(n.yaw); let lon = v.x * c + v.z * s, lat = -v.x * s + v.z * c; const drag = (q: number, a: number) => Math.sign(q) * Math.max(0, Math.abs(q) - a * dt); lon = drag(lon, 3.5); lat = drag(lat, 7.5); const nw = drag(w, 3.2) * Math.exp(-dt * 0.8); n.vx = lon * c - lat * s; n.vz = lon * s + lat * c; n.v = lon; n.spin += (lon * dt) / n.info.r; n.tail = n.rest > -1e6 ? 1 : 0; n.body.setLinvel({ x: n.vx, y: 0, z: n.vz }, false); n.body.setAngvel({ x: 0, y: nw, z: 0 }, false); n.set = { x: n.vx, z: n.vz, w: nw };
          if (n.mode === 'hit') { n.left = n.right = n.rest > -1e6 ? 1 : 0; if (Math.hypot(n.vx, n.vz) < 0.15) n.rest += dt; if (n.rest > 3 && !this.replan(n)) n.mode = 'wreck'; } continue;
        }
      } else if (n.mode === 'hit') n.mode = 'wreck';
      if (n.mode === 'drive') { this.drive(n, dt, i, things, p); const ox = n.x, oz = n.z; this.pose(n, dt); if (n.body && n.set) { const t = n.body.translation(), k = 1 / Math.max(dt, 1e-3), r = n.body.rotation(), yaw = 2 * Math.atan2(r.y, r.w), far = Math.hypot(n.x - t.x, n.z - t.z) > 3; if (far) { n.body.setTranslation({ x: ox, y: 0, z: oz }, true); } n.set = { x: (n.x - (far ? ox : t.x)) * k, z: (n.z - (far ? oz : t.z)) * k, w: wrap(n.yaw - yaw) * k }; const m = Math.hypot(n.set.x, n.set.z); if (m > 30) { n.set.x *= 30 / m; n.set.z *= 30 / m; } n.body.setLinvel({ x: n.set.x, y: 0, z: n.set.z }, true); n.body.setAngvel({ x: 0, y: n.set.w, z: 0 }, true); } }
    }
    if (this.tick % 6 === 0) this.fill(p, dir, cam, hour); if (this.tick % 20 === 0) this.park(p, cam);
  }
  /** cars must move the bodies with the same step the physics uses */
  private seen(x: number, z: number, cam: { x: number; z: number; dx: number; dz: number }) { const dx = x - cam.x, dz = z - cam.z, l = Math.hypot(dx, dz); return l < 25 || (l < 230 && (dx * cam.dx + dz * cam.dz) / l > 0.45); }
  private fill(p: { x: number; z: number }, dir: { x: number; z: number }, cam: { x: number; z: number; dx: number; dz: number }, hour: number) {
    const busy = hour < 5 ? 0.22 : hour < 7 ? 0.5 : hour < 9.5 ? 1 : hour < 16 ? 0.8 : hour < 20 ? 1 : hour < 22.5 ? 0.65 : 0.35; const want = this.max * this.density * busy; if (this.cars.filter((n) => n.mode !== 'parked').length >= want) return;
    for (let k = 0; k < 6; k++) {
      const a = Math.atan2(dir.z, dir.x) + (Math.random() - 0.5) * (Math.random() < 0.65 ? 2.2 : 6.28), d = 90 + Math.random() * 250, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, q = this.city.nearest(x, z, Math.random() < 0.72 ? 2 : 3, false, (r) => r.len > 25 && (r.cls < 3 || r.w > 5)); if (!q || q.d > 45 || this.seen(q.x, q.z, cam) || Math.hypot(q.x - p.x, q.z - p.z) < 70) continue;
      let s = 0; { let best = 1e9, run = 0; const t = q.road.pts; for (let i = 2; i < t.length; i += 2) { const l = Math.hypot(t[i] - t[i - 2], t[i + 1] - t[i - 1]), e = Math.hypot((t[i] + t[i - 2]) / 2 - q.x, (t[i + 1] + t[i - 1]) / 2 - q.z); if (e < best) { best = e; s = run + l / 2; } run += l; } } const leg: 1 | -1 = q.road.one || Math.random() < 0.5 ? 1 : -1; if (this.cars.some((c) => c.mode !== 'parked' && Math.hypot(c.x - q.x, c.z - q.z) < 16)) continue; const kind = this.pick[Math.floor(Math.random() * this.pick.length)], n = this.spawn(kind, q.road, leg, s, LIMIT[q.road.cls] * 0.7); if (n && this.cars.some((c) => c !== n && Math.hypot(c.x - n.x, c.z - n.z) < 8)) this.remove(n); else if (n && Math.random() < 0.09 && n.info.paint) n.taxi = true; return;
    }
  }
  private park(p: { x: number; z: number }, cam: { x: number; z: number; dx: number; dz: number }) {
    let count = 0; const have = new Set<string>(); for (const n of this.cars) if (n.spot) { have.add(n.spot); count++; } const first = !count; for (const [key, l] of this.spots) for (let i = 0; i < l.length && count < this.maxParked; i++) { const s = l[i], id = `${key}:${i}`, d = Math.hypot(s.x - p.x, s.z - p.z); if (d > 260 || have.has(id) || this.taken.has(id) || (!first && this.seen(s.x, s.z, cam))) continue; const h = Math.abs(Math.sin(s.x * 12.9898 + s.z * 78.233) * 43758.5453) % 1; if (h > 0.62 || this.cars.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < 5.4)) continue; const n = this.make(this.pick[Math.floor(h * 7919 * 13) % this.pick.length], s.x, s.z, Math.atan2(-s.dz, s.dx), 'parked', this.colour((h * 977) % 1)); n.spot = id; count++; }
  }
}
