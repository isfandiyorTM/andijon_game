import * as T from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { CarInfo } from './specs';

export interface Controls { gas: number; brake: number; steer: number; hand: boolean }
export interface Wheel { x: number; z: number; front: boolean; driven: boolean; comp: number; load: number; spin: number; omega: number; slip: number; contact: T.Vector3 }

/** Driving numbers of one car. The base is a Daewoo Nexia 1.5 SOHC: about 1000 kg, front-wheel drive, 75 hp, 5-speed; others are scaled from it. */
export function specOf(c: CarInfo) {
  const m = c.kg / 1070, wb = c.xf - c.xr, share = c.drive === 'f' ? 0.552 : 0.5; // part of the weight on the front wheels
  const gears = [3.545, 2.048, 1.346, 0.971, 0.763], final = ((6050 / 9.5493) * c.r) / (c.top / 3.6) / gears[4];
  return {
    mass: c.kg, power: c.hp / 75, wheelR: c.r, xf: c.xf, xr: c.xr, wheelZ: c.z, share, comX: c.xr + share * wb, comH: 0.5 + Math.max(0, c.H - 1.4) * 0.28, lowered: c.low, L: c.L, W: c.W, H: c.H, van: c.H > 1.9, front: c.drive === 'f',
    spring: [34000 * m, 27500 * m * ((1 - share) / 0.448)], bump: [2300 * m, 2000 * m], rebound: [3300 * m, 2900 * m], antiroll: [13000 * m, 9000 * m],
    gears, reverse: 3.333, final: c.low ? 3.72 : final, driveEff: 0.9, idle: 850, redline: 6200, shiftTime: 0.22,
    grip: 1.02 + Math.min(0.1, Math.max(0, c.hp - 90) / 900), maxSteer: c.id === 'nexiadrift' ? 0.82 : 0.62, brakeForce: 11500 * m * (c.hp > 160 ? 1.12 : 1), dragK: 0.41 * ((c.W * c.H) / 2.3) * (c.top > 200 ? 0.8 : 1), roll: 0.014,
  };
}
export type Spec = ReturnType<typeof specOf>;
const TORQUE: [number, number][] = [[0, 70], [1000, 88], [2000, 110], [3200, 123], [4500, 114], [5400, 99], [6000, 82], [6500, 0]];
const torqueAt = (rpm: number) => { for (let i = 1; i < TORQUE.length; i++) if (rpm <= TORQUE[i][0]) { const [a, b] = [TORQUE[i - 1], TORQUE[i]]; return a[1] + ((b[1] - a[1]) * (rpm - a[0])) / (b[0] - a[0]); } return 0; };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Vehicle {
  readonly body: RAPIER.RigidBody;
  readonly wheels: Wheel[];
  readonly pos = new T.Vector3(); readonly quat = new T.Quaternion();
  readonly prevPos = new T.Vector3(); readonly prevQuat = new T.Quaternion();
  readonly spec: Spec; /** upgrades, damage and weather */ readonly tune = { power: 1, grip: 1, brake: 1, wet: 1 };
  steer = 0; gear = 1; rpm = 850; speed = 0; side = 0; throttle = 0; braking = false; slide = 0; impact = 0;
  /** which way the last knock came from, in world space */ readonly knock = new T.Vector3(); /** ground height, for ramps */ height: (x: number, z: number) => number = () => 0;
  private shift = 0; private lastV = new T.Vector3(); private hold = 0;

  constructor(R: typeof RAPIER, world: RAPIER.World, private onRoad: (x: number, z: number) => boolean, readonly info: CarInfo) {
    const g = (this.spec = specOf(info)), m = g.mass, k = m / 1070, k2 = (k * (g.L / 4.48) ** 2);
    this.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true).setCanSleep(false).setAngularDamping(0.15)
      .setAdditionalMassProperties(m, { x: g.comX, y: g.comH, z: 0 }, { x: 400 * k, y: 1550 * k2, z: 1400 * k2 }, { x: 0, y: 0, z: 0, w: 1 }));
    world.createCollider(R.ColliderDesc.roundCuboid(g.L / 2 - 0.14, 0.22, Math.min(g.W, 1.9) / 2 - 0.09, 0.08).setTranslation(0.02 - 0.07 * +(g.lowered > 0), 0.56, 0).setDensity(0).setFriction(0.3).setRestitution(0.08), this.body);
    world.createCollider(R.ColliderDesc.roundCuboid(g.van ? g.L / 2 - 0.3 : g.L * 0.223, (g.H - 0.83) / 2 - 0.08, 0.55, 0.08).setTranslation(g.van ? 0 : -0.35, (g.H + 0.83) / 2, 0).setDensity(0).setFriction(0.3), this.body);
    this.wheels = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([f, s]) => ({ x: f > 0 ? g.xf : g.xr, z: s * g.wheelZ, front: f > 0, driven: f > 0 === g.front, comp: 0, load: 0, spin: 0, omega: 0, slip: 0, contact: new T.Vector3() }));
  }

  place(x: number, z: number, dx: number, dz: number) {
    const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(-dz, dx)), y = -this.spec.lowered + 0.01;
    this.body.setTranslation({ x, y, z }, true); this.body.setRotation(q, true); this.body.setLinvel({ x: 0, y: 0, z: 0 }, true); this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.pos.set(x, y, z); this.quat.copy(q); this.prevPos.copy(this.pos); this.prevQuat.copy(q); this.lastV.set(0, 0, 0); this.gear = 1; this.steer = 0; this.speed = 0; this.rpm = this.spec.idle; this.gear = 1; this.throttle = 0;
  }

  /** call before world.step() */
  step(dt: number, c: Controls) {
    const b = this.body, t = b.translation(), r = b.rotation(), lv = b.linvel(), av = b.angvel(), com = b.worldCom();
    const q = new T.Quaternion(r.x, r.y, r.z, r.w), fwd = new T.Vector3(1, 0, 0).applyQuaternion(q), up = new T.Vector3(0, 1, 0).applyQuaternion(q), right = new T.Vector3(0, 0, 1).applyQuaternion(q);
    const v = new T.Vector3(lv.x, lv.y, lv.z), w = new T.Vector3(av.x, av.y, av.z);
    const vf = (this.speed = v.dot(fwd)); this.side = v.dot(right);
    const g = this.spec, tune = this.tune, av0 = Math.abs(vf);

    // --- pedals: the brake pedal becomes reverse once stopped
    let gas = c.gas, brake = c.brake;
    if (this.gear >= 0) { if (c.brake > 0.1 && vf < 0.6 && c.gas < 0.1) { this.hold += dt; if (this.hold > 0.12) this.gear = -1; } else this.hold = 0; }
    else if (c.gas > 0.1 && vf > -0.8) this.gear = 1;
    if (this.gear < 0) { gas = c.brake; brake = c.gas; }
    this.braking = brake > 0.05; this.throttle += (gas - this.throttle) * Math.min(1, dt * 9);

    // --- steering: slower and smaller at speed, with a little automatic counter-steer in slides
    const slipAngle = av0 > 4 ? Math.atan2(this.side, av0) : 0;
    const lim = g.maxSteer / (1 + (av0 / 13.5) ** 1.55), aim = clamp(c.steer * lim + (vf > 0 ? slipAngle * 0.55 : 0), -g.maxSteer, g.maxSteer);
    const rate = (Math.abs(c.steer) > 0.05 ? 2.1 : 3.2) / (1 + av0 / 40); this.steer += clamp(aim - this.steer, -rate * dt, rate * dt);

    // --- engine and automatic gearbox
    const ratio = (this.gear < 0 ? -g.reverse : g.gears[this.gear - 1]) * g.final;
    const road = (vf / g.wheelR) * ratio * 9.5493; const launch = g.idle + this.throttle * 1700;
    const target = this.shift > 0 ? Math.max(g.idle, road) : Math.max(road, launch); this.rpm += (clamp(target, g.idle, g.redline + 150) - this.rpm) * Math.min(1, dt * 14);
    this.shift = Math.max(0, this.shift - dt);
    if (this.gear > 0 && this.shift === 0) {
      const upAt = 2500 + this.throttle * 3350, downAt = 1250 + this.throttle * 1500;
      if (road > upAt && this.gear < 5 && this.slide < 0.6) { this.gear++; this.shift = g.shiftTime; } else if (road < downAt && this.gear > 1 && (road * g.gears[this.gear - 2]) / g.gears[this.gear - 1] < upAt * 0.88) { this.gear--; this.shift = g.shiftTime * 0.7; }
    }
    let drive = 0;
    if (this.shift === 0) { drive = (torqueAt(Math.max(this.rpm, road)) * g.power * tune.power * this.throttle * ratio * g.driveEff) / g.wheelR; if (this.gear < 0) drive *= clamp(1 + vf / 9, 0, 1); drive -= (1 - this.throttle) * clamp(vf, -1, 1) * (8 + (this.rpm / 6000) * 26) * Math.abs(ratio) / g.wheelR; }

    // --- suspension
    const I = (f: T.Vector3, p: T.Vector3) => b.applyImpulseAtPoint({ x: f.x * dt, y: f.y * dt, z: f.z * dt }, p, true);
    const P = new T.Vector3(), C = new T.Vector3(com.x, com.y, com.z), rel = new T.Vector3(), pv = new T.Vector3();
    for (const wh of this.wheels) {
      const ax = wh.front ? 0 : 1, free = g.wheelR + g.lowered - this.sag(ax);
      P.set(wh.x, free, wh.z).applyQuaternion(q).add(t as T.Vector3); const old = wh.comp; const rough = this.onRoad(P.x, P.z);
      const bumps = rough ? 0.0035 * (Math.sin(P.x * 2.1) * Math.sin(P.z * 1.7) + 0.6 * Math.sin(P.x * 5.3 + P.z * 4.1)) : 0.014 * (Math.sin(P.x * 1.9 + 1) * Math.sin(P.z * 2.3) + 0.5 * Math.sin(P.x * 4.7 - P.z * 3.9));
      let h = this.height(P.x, P.z); if (h - P.y + g.wheelR > 0.42) h = 0; wh.comp = up.y > 0.25 ? clamp(g.wheelR - (P.y - h) / up.y + (h ? 0 : bumps), 0, 0.2) : 0; wh.contact.set(P.x, h, P.z); wh.slip = rough ? 0 : -1;
      const rateC = (wh.comp - old) / dt; wh.load = wh.comp > 0 ? Math.max(0, g.spring[ax] * wh.comp + (rateC > 0 ? g.bump[ax] : g.rebound[ax]) * clamp(rateC, -3, 3) + (wh.comp > 0.15 ? (wh.comp - 0.15) * 160000 : 0)) : 0;
    }
    for (const i of [0, 2]) { const [l, r2] = [this.wheels[i], this.wheels[i + 1]], f = (l.comp - r2.comp) * g.antiroll[i / 2]; if (l.load > 0) l.load = Math.max(0, l.load + f); if (r2.load > 0) r2.load = Math.max(0, r2.load - f); }

    // --- tyres
    const F = new T.Vector3(), S = new T.Vector3(); let slide = 0;
    for (const wh of this.wheels) {
      const offroad = wh.slip < 0; wh.slip = 0; if (wh.load <= 0) { wh.omega *= 0.995; wh.spin += wh.omega * dt; continue; }
      const a = wh.front ? this.steer : 0; F.copy(fwd).applyAxisAngle(up, -a); F.y = 0; F.normalize(); S.set(-F.z, 0, F.x);
      rel.copy(wh.contact).sub(C); pv.copy(w).cross(rel).add(v); const lon = pv.dot(F), lat = pv.dot(S), mShare = wh.load / 9.81;
      const max = wh.load * g.grip * (offroad ? 0.68 : 1) * (1 - (0.000012 * wh.load * 1070) / g.mass) * tune.grip * tune.wet;
      let fx = 0, fy = 0; const locked = !wh.front && c.hand;
      if (locked) { const sp = Math.hypot(lon, lat); const k = Math.min(max * 0.72, (sp * mShare) / dt * 0.45) / (sp || 1); fx = -lon * k; fy = -lat * k; wh.omega = 0; wh.slip = Math.min(1, sp / 6); }
      else {
        fy = -max * Math.sin(1.45 * Math.atan(8.5 * (lat / (Math.abs(lon) + 0.9)))); fy = clamp(fy, (-Math.abs(lat) * mShare) / dt * 0.45, (Math.abs(lat) * mShare) / dt * 0.45);
        if (wh.driven) fx += drive / 2;
        const bf = brake * g.brakeForce * tune.brake * (wh.front ? 0.34 : 0.16); fx -= clamp(lon * mShare / dt * 0.45, -bf, bf);
        const limit = max * (brake > 0 ? 0.93 : 0.97); let spinUp = 0;
        if (Math.abs(fx) > limit) { spinUp = Math.sign(fx) * Math.min(1, Math.abs(fx) / limit - 1); fx = Math.sign(fx) * limit * 0.94; }
        fy *= Math.max(0.3, Math.sqrt(Math.max(0, 1 - (fx / max) ** 2)));
        wh.omega = (lon + (wh.driven && brake < 0.05 ? spinUp * 7 : spinUp * Math.min(3, Math.abs(lon)) * 0.6)) / g.wheelR;
        wh.slip = clamp(Math.max(Math.abs(Math.atan2(lat, Math.abs(lon) + 1.5)) * 3.4 - 0.55, Math.abs(spinUp) * 1.6), 0, 1) * Math.min(1, Math.hypot(lon, lat) / 3 + Math.abs(spinUp));
      }
      wh.spin += wh.omega * dt; slide = Math.max(slide, offroad ? wh.slip * 0.25 : wh.slip);
      P.copy(wh.contact); if (P.y > 0.02) { const e = 0.3; rel.set((this.height(P.x - e, P.z) - P.y) / e, 1, (this.height(P.x, P.z - e) - P.y) / e); if (Math.abs(rel.x) > 0.6) rel.x = 0; if (Math.abs(rel.z) > 0.6) rel.z = 0; rel.normalize().multiplyScalar(wh.load); } else rel.set(0, wh.load, 0); I(rel, P); P.y += 0.1; I(rel.copy(F).multiplyScalar(fx).addScaledVector(S, fy), P);
    }
    this.slide += (slide - this.slide) * Math.min(1, dt * 12);

    // --- air drag and rolling resistance
    const sp = v.length(); if (sp > 0.05) { const k = Math.min(g.dragK * sp * sp + g.roll * g.mass * 9.81, (sp * g.mass) / dt * 0.2); I(rel.copy(v).multiplyScalar(-k / sp), C); }

    // --- crash detection from sudden changes of speed
    const jolt = v.distanceTo(this.lastV); if (jolt > 0.7 && jolt > this.impact) { this.impact = jolt; this.knock.copy(v).sub(this.lastV); } this.lastV.copy(v);
  }
  /** how far the springs of an axle (0 front, 1 rear) are pressed at rest */
  sag(i: number) { const g = this.spec; return (((g.mass * 9.81) / 2) * (i ? 1 - g.share : g.share)) / g.spring[i]; }
  /** call after world.step() */
  sync() { this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); const t = this.body.translation(), r = this.body.rotation(); this.pos.set(t.x, t.y, t.z); this.quat.set(r.x, r.y, r.z, r.w); }
  get kmh() { return Math.abs(this.speed) * 3.6; }
}
