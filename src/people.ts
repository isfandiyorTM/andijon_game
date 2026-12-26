import * as T from 'three';
import type { City, Road } from './city';
import { Figure, MEN, WOMEN, type Move } from './figure';
import type { Npc, Thing } from './traffic';

export interface Mover { x: number; z: number; yaw: number; vx: number; vz: number; L: number; W: number; player: boolean }
interface Way { road: Road; dir: 1 | -1; side: 1 | -1; s: number }
export interface Ped { fig: Figure; x: number; z: number; y: number; yaw: number; state: 'walk' | 'stand' | 'flee' | 'down' | 'up' | 'hold'; way: Way | null; to: { x: number; z: number } | null; v: number; t: number; pace: Move; keep: boolean; vx: number; vz: number; vy: number; spin: number; roll: number; gone: boolean; scared: number; who: string }

/** People on the pavements: they walk round the blocks, stand and talk, and jump away from fast cars. */
export class People {
  readonly all: Ped[] = []; readonly group = new T.Group(); density = 1; onKnock: (p: Ped, speed: number, player: boolean) => void = () => {}; onScream: (x: number, z: number) => void = () => {}; private max: number; private tick = 0;
  constructor(private city: City, hq: boolean) { this.max = hq ? 26 : 8; }
  add(id: string, x: number, z: number, yaw: number, state: Ped['state'] = 'hold'): Ped { const fig = new Figure(id), p: Ped = { fig, x, z, y: 0, yaw, state, way: null, to: null, v: 0, t: 0, pace: 'walk', keep: false, vx: 0, vz: 0, vy: 0, spin: 0, roll: 0, gone: false, scared: 0, who: '' }; fig.root.position.set(x, 0, z); fig.root.rotation.y = yaw; this.group.add(fig.root); this.all.push(p); return p; }
  remove(p: Ped) { p.gone = true; p.fig.dispose(); const i = this.all.indexOf(p); if (i >= 0) this.all.splice(i, 1); }
  /** half of the street plus half of the pavement */
  private edge(r: Road) { return r.cls < 3 ? r.w / 2 + 1.45 : Math.max(1.2, r.w / 2 - 0.35); }
  private point(w: Way, s = w.s): [number, number, number, number] { const p = w.road.pts; let run = 0; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz) || 1e-6; if (run + l >= s || i === p.length - 2) { const t = Math.max(0, Math.min(1, (s - run) / l)), o = this.edge(w.road) * w.side; return [p[i - 2] + dx * t - (dz / l) * o, p[i - 1] + dz * t + (dx / l) * o, (dx / l) * w.dir, (dz / l) * w.dir]; } run += l; } return [p[0], p[1], 1, 0]; }
  /** at a corner: go on along the next street on the same hand, so nobody has to cross */
  private corner(w: Way) {
    const node = w.dir > 0 ? w.road.b : w.road.a, r = w.road, p = r.pts, k = p.length, out = (q: Road, end: boolean) => { const t = q.pts, m = t.length; return end ? Math.atan2(t[m - 3] - t[m - 1], t[m - 4] - t[m - 2]) : Math.atan2(t[3] - t[1], t[2] - t[0]); }; const a0 = w.dir > 0 ? Math.atan2(p[k - 3] - p[k - 1], p[k - 4] - p[k - 2]) : Math.atan2(p[3] - p[1], p[2] - p[0]), hand = w.side * w.dir; // +1: walking with the houses on the right
    let best: Way | null = null, turn = 99; for (const q of this.city.nodes[node].out) { if (q === r || q.cls > 3) continue; const end = q.b === node && q.a !== node; let d = (out(q, end) - a0) * -hand; d = ((d % 6.2832) + 6.2832) % 6.2832; if (d < turn) { turn = d; const dir = end ? -1 : 1; best = { road: q, dir: dir as 1 | -1, side: (hand * dir) as 1 | -1, s: end ? q.len - Math.min(q.len * 0.4, this.edge(r)) : Math.min(q.len * 0.4, this.edge(r)) }; } }
    if (best && Math.random() < 0.85) { p.length; Object.assign(w, best); } else w.dir = -w.dir as 1 | -1;
  }
  scare(x: number, z: number, r: number, by: { x: number; z: number } = { x, z }) { for (const p of this.all) if ((p.state === 'walk' || p.state === 'stand') && Math.hypot(p.x - x, p.z - z) < r) this.flee(p, by); }
  flee(p: Ped, by: { x: number; z: number }) { if (p.state === 'down' || p.state === 'hold') return; p.state = 'flee'; p.t = 4 + Math.random() * 4; const a = Math.atan2(p.z - by.z, p.x - by.x) + (Math.random() - 0.5) * 0.9; p.vx = Math.cos(a); p.vz = Math.sin(a); if (Math.random() < 0.4) this.onScream(p.x, p.z); }
  knock(p: Ped, vx: number, vz: number, player: boolean) { if (p.state === 'down') return; const v = Math.hypot(vx, vz); p.state = 'down'; p.t = 3.5 + Math.random() * 3; p.vx = vx * 0.75; p.vz = vz * 0.75; p.vy = Math.min(5, 1.2 + v * 0.22); p.spin = Math.min(9, v * 0.6); p.fig.play('idle2', 0.1); this.onKnock(p, v, player); }

  /** things drivers must stop for: people who are on the road */
  onRoad(out: Thing[]) { for (const p of this.all) if (p.state !== 'walk' && p.state !== 'stand') out.push({ x: p.x, z: p.z, vx: p.state === 'flee' ? p.vx * 4 : 0, vz: p.state === 'flee' ? p.vz * 4 : 0, r: 0.45 }); }

  update(dt: number, at: { x: number; z: number }, cam: { x: number; z: number; dx: number; dz: number }, movers: Mover[], cars: Npc[], hour: number, wet: number) {
    if (++this.tick % 12 === 0) this.fill(at, cam, hour, wet);
    for (let i = this.all.length - 1; i >= 0; i--) {
      const p = this.all[i], d = Math.hypot(p.x - at.x, p.z - at.z); if (d > 165 && !p.keep) { this.remove(p); continue; } const ox = p.x, oz = p.z; p.t -= dt;
      if (p.state === 'walk') {
        const w = p.way!; const sp = p.pace === 'cool' ? 1.05 : p.pace === 'walk2' ? 1.3 : 1.15; w.s += w.dir * sp * dt; if (w.s < 0.3 || w.s > w.road.len - 0.3) this.corner(w); const [x, z] = this.point(w), e = Math.hypot(x - p.x, z - p.z), step = Math.min(e, sp * (e > 1.5 ? 1.5 : 1.02) * dt); if (e > 4) w.s -= w.dir * sp * dt; if (e > 1e-4) { p.x += ((x - p.x) / e) * step; p.z += ((z - p.z) / e) * step; } p.v = step / Math.max(dt, 1e-4); p.fig.play(p.pace, 0.25, Math.max(0.5, p.v)); if (Math.random() < dt * 0.006) { p.state = 'stand'; p.t = 5 + Math.random() * 12; p.fig.play((['idle', 'phone', 'wait', 'idle2'] as Move[])[Math.floor(Math.random() * 4)], 0.4); }
      } else if (p.state === 'stand') { if (p.t < 0) { if (p.way) p.state = 'walk'; else p.t = 9; } }
      else if (p.state === 'flee') { p.x += p.vx * 4.2 * dt; p.z += p.vz * 4.2 * dt; p.fig.play('sprint', 0.15, 4.6); if (p.t < 0) { const n = this.city.nearest(p.x, p.z, 3); if (n && n.d < 18) { p.way = this.wayAt(n.road, p.x, p.z); p.state = 'walk'; } else { p.state = 'stand'; p.t = 20; p.fig.play('wait'); if (!p.keep) p.way = null; } } }
      else if (p.state === 'down') { // thrown, lies for a moment, then gets up and runs
        p.x += p.vx * dt; p.z += p.vz * dt; p.y = Math.max(0, p.y + p.vy * dt); p.vy -= 9.8 * dt; if (p.y <= 0) { const k = Math.exp(-dt * 3.2); p.vx *= k; p.vz *= k; p.vy = Math.max(0, -p.vy * 0.2); p.spin *= k; } p.roll = Math.min(1, p.roll + dt * 4.5); p.fig.root.rotation.y += p.spin * dt; if (p.t < 0) { p.state = 'up'; p.t = 0.9; p.fig.play('crouch', 0.1); }
      } else if (p.state === 'up') { p.roll = Math.max(0, p.roll - dt * 2.2); if (p.t < 0) { p.roll = 0; p.state = 'stand'; this.flee(p, at); } }
      else if (p.to) { const e = Math.hypot(p.to.x - p.x, p.to.z - p.z), sp = e > 9 ? 3 : 1.35; if (e < 0.25) { p.to = null; p.fig.play('idle'); } else { const st = Math.min(e, sp * dt); p.x += ((p.to.x - p.x) / e) * st; p.z += ((p.to.z - p.z) / e) * st; p.fig.play(e > 9 ? 'run' : 'walk', 0.2, sp); } }
      if (p.state !== 'down' && p.state !== 'up') {
        for (const m of movers) { const dx = p.x - m.x, dz = p.z - m.z; if (dx * dx + dz * dz > 700) continue; const c = Math.cos(m.yaw), s = -Math.sin(m.yaw), lx = dx * c + dz * s, lz = -dx * s + dz * c, v = Math.hypot(m.vx, m.vz); if (Math.abs(lx) < m.L / 2 + 0.25 && Math.abs(lz) < m.W / 2 + 0.25) { if (v > 2.6) this.knock(p, m.vx, m.vz, m.player); else { p.x += -s * Math.sign(lz) * 1.6 * dt; p.z += c * Math.sign(lz) * 1.6 * dt; } } else if (v > 6 && p.state !== 'flee') { const vf = m.vx * c + m.vz * s, ahead = lx * Math.sign(vf); if (ahead > 0 && ahead < v * 1.15 + 2 && Math.abs(lz) < m.W / 2 + 1.1) this.flee(p, { x: p.x + s * Math.sign(lz || 1), z: p.z - c * Math.sign(lz || 1) }); } }
        if (d < 60) for (const n of cars) { const dx = p.x - n.x, dz = p.z - n.z; if (dx * dx + dz * dz > 12) continue; const c = Math.cos(n.yaw), s = -Math.sin(n.yaw), lx = dx * c + dz * s, lz = -dx * s + dz * c, w = n.info.W / 2 + 0.38; if (Math.abs(lx) < n.info.L / 2 + 0.3 && Math.abs(lz) < w) { const push = (w - Math.abs(lz)) * Math.min(1, dt * 9) * Math.sign(lz || 1); p.x += -s * push; p.z += c * push; } }
        const mx = p.x - ox, mz = p.z - oz; if (Math.hypot(mx, mz) > 0.3 * dt) p.fig.face(mx, mz, Math.min(1, dt * 8));
      }
      p.fig.root.position.set(p.x, p.y, p.z); p.fig.tilt.rotation.x = -p.roll * 1.5; p.fig.tilt.position.y = p.roll * 0.16; p.fig.root.visible = (p.x - cam.x) * cam.dx + (p.z - cam.z) * cam.dz > -4; p.fig.update(dt, d);
    }
  }
  private wayAt(road: Road, x: number, z: number): Way { let best = 1e9, s = 0, run = 0, side: 1 | -1 = 1; const p = road.pts; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz) || 1e-6, t = Math.max(0, Math.min(1, ((x - p[i - 2]) * dx + (z - p[i - 1]) * dz) / (l * l))), ex = x - p[i - 2] - dx * t, ez = z - p[i - 1] - dz * t, d = Math.hypot(ex, ez); if (d < best) { best = d; s = run + t * l; side = -ex * dz + ez * dx > 0 ? 1 : -1; } run += l; } return { road, dir: Math.random() < 0.5 ? 1 : -1, side, s }; }
  private fill(at: { x: number; z: number }, cam: { x: number; z: number; dx: number; dz: number }, hour: number, wet: number) {
    const busy = (hour < 5.5 ? 0.12 : hour < 8 ? 0.6 : hour < 21 ? 1 : hour < 23 ? 0.5 : 0.2) * (1 - 0.5 * wet); if (this.all.filter((p) => !p.keep).length >= this.max * this.density * busy) return;
    for (let k = 0; k < 5; k++) {
      const a = Math.random() * 6.28, d = 35 + Math.random() * 90, x = at.x + Math.cos(a) * d, z = at.z + Math.sin(a) * d, n = this.city.nearest(x, z, 3, false, (r) => r.len > 12); if (!n || n.d > 40) continue; const w = this.wayAt(n.road, n.x, n.z); w.side = Math.random() < 0.5 ? 1 : -1; const [px, pz] = this.point(w), dx = px - cam.x, dz = pz - cam.z, l = Math.hypot(dx, dz); if (Math.hypot(px - at.x, pz - at.z) < 24 || (l < 75 && (dx * cam.dx + dz * cam.dz) / l > 0.5)) continue;
      const pick = (l: string[]) => l[Math.floor(Math.random() * l.length)], man = Math.random() < 0.58, p = this.add(pick(man ? MEN : WOMEN), px, pz, Math.random() * 6.28, 'walk'); p.way = w; p.pace = (['walk', 'walk2', 'cool'] as Move[])[Math.floor(Math.random() * 3)];
      if (Math.random() < 0.16) { const f = Math.random() * 6.28, q = this.add(pick(man ? MEN : WOMEN), px + Math.sin(f) * 1.05, pz + Math.cos(f) * 1.05, f + Math.PI, 'stand'); p.state = 'stand'; p.fig.root.rotation.y = f; p.t = q.t = 25 + Math.random() * 40; q.way = { ...w }; p.fig.play('talk'); q.fig.play('listen'); } return;
    }
  }
}
