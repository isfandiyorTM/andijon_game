import type { Controls, Vehicle } from './vehicle';
import type { Npc } from './traffic';
import { wrap } from './traffic';

/** A computer driver for a car with full physics: follows a line of points, brakes before bends, steers round others, and turns in three moves when stuck. */
export class Driver {
  readonly c: Controls = { gas: 0, brake: 0, steer: 0, hand: false }; /** index of the last passed point */ at = 0; aside = Math.random() * 1.6 - 0.8;
  private pts: number[] = []; private line: number[] = []; private index: number[] = []; private cum: number[] = [0]; private s = 0; private stuck = 0; private back = 0; private flip = 1; private round = 0;
  /** a new line: points closer than half a metre to each other are left out */
  private lay(pts: number[]) { const l = [pts[0], pts[1]], ix = [0], cum = [0]; for (let i = 2; i < pts.length; i += 2) { const d = Math.hypot(pts[i] - l[l.length - 2], pts[i + 1] - l[l.length - 1]); if (d < 0.5) continue; l.push(pts[i], pts[i + 1]); ix.push(i / 2); cum.push(cum[cum.length - 1] + d); } this.pts = pts; this.line = l; this.index = ix; this.cum = cum; this.s = 0; this.at = 0; }
  private place(d: number): [number, number, number, number] { const { line: l, cum } = this, n = cum.length; let i = 0, j = n - 2; while (i < j) { const m = (i + j + 1) >> 1; if (cum[m] <= d) i = m; else j = m - 1; } const q = cum[i + 1] - cum[i], t = Math.min(1, Math.max(0, (d - cum[i]) / q)), dx = l[i * 2 + 2] - l[i * 2], dz = l[i * 2 + 3] - l[i * 2 + 1]; return [l[i * 2] + dx * t, l[i * 2 + 1] + dz * t, dx / q, dz / q]; }
  follow(v: Vehicle, pts: number[], dt: number, top: number, others: Npc[], side = 2) {
    if (pts.length < 4) return this.stop(); if (pts !== this.pts) this.lay(pts); const { c, line: l, cum } = this, n = cum.length; if (n < 2) return this.stop();
    const q = v.quat, hx = 1 - 2 * (q.y * q.y + q.z * q.z), hz = 2 * (q.x * q.z - q.w * q.y), x = v.pos.x, z = v.pos.z, sp = Math.max(0, v.speed), end = cum[n - 1];
    // how far along the line: only forwards, within the next 45 m
    let best = 1e9, s1 = this.s; for (let i = 0; i + 1 < n; i++) { if (cum[i + 1] < this.s - 1) continue; if (cum[i] > this.s + 45) break; const dx = l[i * 2 + 2] - l[i * 2], dz = l[i * 2 + 3] - l[i * 2 + 1], q2 = cum[i + 1] - cum[i], t = Math.max(0, Math.min(1, ((x - l[i * 2]) * dx + (z - l[i * 2 + 1]) * dz) / (q2 * q2))), s = cum[i] + t * q2; if (s < this.s) continue; const d = Math.hypot(l[i * 2] + dx * t - x, l[i * 2 + 1] + dz * t - z) + (s - this.s) * 0.12; if (d < best) { best = d; s1 = s; } }
    this.s = s1; while (this.at + 1 < pts.length / 2 && this.passed(this.at + 1)) this.at++;
    const [ax, az, ux, uz] = this.place(Math.min(end, this.s + 5 + sp * 0.5)); let off = side + this.aside, room = 99; for (const o of others) { const dx = o.x - x, dz = o.z - z, f = dx * hx + dz * hz, w = -dx * hz + dz * hx; if (f < 1 || f > 7 + sp * 1.1 || Math.abs(w) > 2.6) continue; off += w > 0 ? -2.9 : 2.9; if (Math.abs(w) < 1.8) room = Math.min(room, Math.max(4, Math.abs(o.v) + Math.sqrt(Math.max(0, f - 5)) * 4.2)); break; }
    off = Math.max(-3, Math.min(3.2, off));
    const tx = ax - uz * off, tz = az + ux * off, want = wrap(Math.atan2(tz - z, tx - x) - Math.atan2(hz, hx)); c.steer = Math.max(-1, Math.min(1, want * 2.6));
    // the bends of the next seconds: v² = a·r, and enough way to brake
    let vmax = Math.min(top, room); const far = 14 + sp * 2.6; let h0 = Math.atan2(uz, ux); for (let d = 4; d < far && this.s + d < end; d += 6) { const p = this.place(this.s + d + 9), h = Math.atan2(p[3], p[2]), turn = Math.abs(wrap(h - h0)); h0 = Math.atan2(this.place(this.s + d + 6)[3], this.place(this.s + d + 6)[2]); if (turn > 0.06) { const r = 13 / turn, ok = Math.max(4.8, Math.sqrt(6.6 * r)); vmax = Math.min(vmax, Math.sqrt(ok * ok + 2 * 5 * Math.max(0, d - 4))); } } if (Math.abs(want) > 0.5) vmax = Math.min(vmax, 8 - Math.min(3.5, Math.abs(want) * 2));
    c.gas = sp < vmax ? Math.min(1, (vmax - sp) * 0.5 + 0.15) : 0; c.brake = sp > vmax + 0.8 ? Math.min(1, (sp - vmax) * 0.3) : 0; c.hand = false; this.unstick(dt, sp, want, top); return c;
  }
  private passed(i: number) { const j = this.index.indexOf(i); return j < 0 || this.cum[j] <= this.s + 0.01; }
  private unstick(dt: number, sp: number, want: number, top: number) {
    const c = this.c; if (this.back > 0) { this.back -= dt; c.gas = 0; c.brake = 1; c.steer = -c.steer * this.flip; c.hand = false; return; }
    this.stuck = sp < 0.9 && c.gas > 0.1 && top > 1 ? this.stuck + dt : Math.max(0, this.stuck - dt * 2); this.round = Math.abs(want) > 1.1 ? this.round + dt : 0; if (this.stuck > 1.4 || this.round > 2.4) { this.back = 1.1 + Math.random() * 0.8; this.flip = this.round > 2.4 || Math.random() < 0.85 ? 1 : -1; this.stuck = this.round = 0; }
  }
  stop() { this.c.gas = 0; this.c.brake = 1; this.c.steer = 0; this.c.hand = true; return this.c; }
}
