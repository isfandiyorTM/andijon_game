import type { Game } from './game';
import { COP } from './figure';
import type { Ped } from './people';
import { findRoute } from './route';
import { FLEET, carInfo } from './specs';
import { Driver } from './driver';
import { Vehicle } from './vehicle';
import type { Pose } from './fleet';
import * as T from 'three';

interface Unit { v: Vehicle; kind: number; drv: Driver; route: number[] | null; next: number; pose: Pose; lost: number; hp: number; cop: Ped | null; out: number }
const CARS = ['gentra', 'lacetti', 'cobalt', 'nexia2', 'malibu2'].map((id) => FLEET.findIndex((c) => c.id === id)), WHITE = new T.Color(1, 1, 1);
/** Wanted stars and the cars that come after you. */
export class Police {
  heat = 0; units: Unit[] = []; private hide = 0; private held = 0; private spawnT = 0; private calm = 0; enabled = true;
  constructor(private g: Game) {}
  get stars() { return Math.min(5, Math.ceil(this.heat - 0.001)); }
  /** nobody can see you: the stars blink and then go out */
  get hidden() { return this.heat > 0 && this.hide > 2.5; }
  crime(k: number, why = '') { if (!this.enabled) return; const was = this.stars; this.heat = Math.min(5, this.heat + k); this.hide = -8; /* they need a moment to arrive */ this.calm = 0; if (this.stars > was && this.stars > 0) this.g.hud.toast(why || 'The police are after you', 2600); }
  clear() { this.heat = 0; this.hide = this.held = 0; for (const u of [...this.units]) this.remove(u); }
  private remove(u: Unit) { const i = this.units.indexOf(u); if (i < 0) return; this.units.splice(i, 1); this.g.world.removeRigidBody(u.v.body); if (u.cop) this.g.people.remove(u.cop); }
  private spawn() {
    const g = this.g, me = g.me; for (let k = 0; k < 8; k++) {
      const a = Math.atan2(me.vz, me.vx) + (Math.random() - 0.5) * 4, d = 110 + Math.random() * 90, n = g.city.nearest(me.x + Math.cos(a) * d, me.z + Math.sin(a) * d, 3, false, (r) => r.w > 5 && r.len > 20); if (!n || n.d > 40 || !g.city.loaded(n, 60) || g.inView(n.x, n.z, 160) || g.traffic.cars.some((c) => Math.hypot(c.x - n.x, c.z - n.z) < 9)) continue;
      const pick = CARS[Math.min(CARS.length - 1, Math.floor(Math.random() * (1 + this.stars)))], v = new Vehicle(g.R, g.world, g.ground, carInfo(FLEET[pick].id)); v.tune.power = 1.35 + this.stars * 0.12; v.tune.grip = 1.12; v.tune.brake = 1.2; const s = (me.x - n.x) * n.dx + (me.z - n.z) * n.dz > 0 ? 1 : -1, o = n.road.one ? 0 : n.road.w / 4; v.place(n.x - n.dz * o * s, n.z + n.dx * o * s, n.dx * s, n.dz * s);
      this.units.push({ v, kind: pick, drv: new Driver(), route: null, next: 0, pose: { x: n.x, y: 0, z: n.z, yaw: 0, steer: 0, spin: 0, paint: WHITE, head: 2, tail: 0, left: 0, right: 0, police: true }, lost: 0, hp: 1, cop: null, out: 0 }); return;
    }
  }
  /** physics: called for every small step */
  step(dt: number) { for (const u of this.units) u.v.step(dt, u.drv.c); }
  sync() { for (const u of this.units) u.v.sync(); }
  update(dt: number, now: number) {
    const g = this.g, me = g.me, stars = this.stars; for (const u of [...this.units]) {
      const v = u.v, d = Math.hypot(v.pos.x - me.x, v.pos.z - me.z); if (d > 420 || (!stars && d > 150) || u.hp <= 0 && d > 120) { this.remove(u); continue; } if (v.impact > 5) u.hp -= (v.impact - 4) * 0.05; v.impact = 0; if (u.hp < 0.4 && Math.random() < dt * 14) g.fx.smoke(v.pos.x + Math.cos(u.pose.yaw) * 1.6, 0.9, v.pos.z - Math.sin(u.pose.yaw) * 1.6, 0.8 - u.hp);
      const q = v.quat, p = u.pose; p.x = v.pos.x; p.y = v.pos.y; p.z = v.pos.z; p.yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z)); p.steer = v.steer; p.spin = v.wheels[0].spin; p.tail = v.braking ? 1 : 0.2; p.head = stars && u.hp > 0 ? 2 : g.sky.night > 0.25 ? 1 : 0;
      if (u.hp <= 0 || !stars) { u.drv.stop(); continue; }
      if (u.cop) { u.drv.stop(); const c = u.cop, e = Math.hypot(c.x - me.x, c.z - me.z); if (g.car || e > 45) { g.people.remove(c); u.cop = null; } else if (c.state === 'hold') { c.to = null; const sp = 4.7 + stars * 0.15; if (e > 1.1) { c.x += ((me.x - c.x) / e) * sp * dt; c.z += ((me.z - c.z) / e) * sp * dt; c.fig.play('sprint', 0.15, sp); } else { c.fig.play('angry'); this.held += dt * 2.2; } } continue; }
      if (now > u.next) { u.next = now + 900 + Math.random() * 500 + (d > 150 ? 900 : 0); if (d > 26) { const r = findRoute(g.city, { x: v.pos.x, z: v.pos.z, dx: Math.cos(p.yaw), dz: -Math.sin(p.yaw) }, { x: me.x + me.vx * 1.2, z: me.z + me.vz * 1.2 }); u.route = r && r.len < d * 6 + 250 ? r.pts : null; } }
      const near = d < 30 || !u.route; if (!g.car && d < 13) { u.drv.stop(); if (Math.abs(v.speed) < 2 && !u.cop && this.units.filter((q) => q.cop).length < 3) { u.cop = g.people.add(COP, v.pos.x + Math.sin(p.yaw) * -1.6, v.pos.z - Math.cos(p.yaw) * 1.6, 0, 'hold'); u.cop.keep = true; u.cop.who = 'cop'; } continue; }
      const slow = Math.hypot(me.vx, me.vz) < 3, lead = Math.min(0.9, d / 30); if (near) u.drv.follow(v, [v.pos.x, v.pos.z, me.x + me.vx * lead, me.z + me.vz * lead], dt, slow ? (d < 10 ? 3 : 9) : Math.hypot(me.vx, me.vz) + 4 + stars * 1.5, [], 0); else u.drv.follow(v, u.route!, dt, 21 + stars * 3.2, g.traffic.cars.filter((c) => c.mode !== 'parked')); if (near && slow && d < 6.4) u.drv.stop();
    }
    if (!stars) return; const seen = this.units.some((u) => u.hp > 0 && Math.hypot(u.v.pos.x - me.x, u.v.pos.z - me.z) < (g.car ? 80 : 50)); this.hide = seen ? Math.min(0, this.hide + dt) : this.hide + dt; if (this.hide > 9 + stars * 5) { this.clear(); g.hud.toast('You lost the police'); g.sound.win(); return; } if (!seen && (this.calm += dt) > 30) this.calm = 0;
    const want = this.hide > 4 ? 0 : Math.min(g.hq ? 6 : 3, [0, 1, 2, 3, 5, 6][stars]); if ((this.spawnT -= dt) < 0) { this.spawnT = 1.6; if (this.units.filter((u) => u.hp > 0).length < want) this.spawn(); for (const u of this.units) { const d = Math.hypot(u.v.pos.x - me.x, u.v.pos.z - me.z); u.lost = d > 210 ? u.lost + 1.6 : 0; if (u.lost > 8) this.remove(u); } }
    const close = this.units.some((u) => u.hp > 0 && Math.hypot(u.v.pos.x - me.x, u.v.pos.z - me.z) < 9.5), still = Math.hypot(me.vx, me.vz) < 1.6; if (g.car && close && still) this.held += dt; else if (this.held > 0) this.held -= dt * 0.7; if (this.held > 2.6) { this.held = 0; g.busted(); } else if (g.car && this.held > 0.6) g.hud.prompt(`Drive away or be arrested… ${Math.ceil((2.6 - this.held) / 0.9)}`);
  }
  /** the nearest car with its siren on */
  siren() { let best: { x: number; z: number } | null = null, d = 260; if (this.stars) for (const u of this.units) { if (u.hp <= 0) continue; const e = Math.hypot(u.v.pos.x - this.g.me.x, u.v.pos.z - this.g.me.z); if (e < d) { d = e; best = u.v.pos; } } return best; }
}
