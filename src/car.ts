import * as T from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import { CarModel } from './carModel';
import { Dents } from './carPaint';
import { newCar, type CarState } from './save';
import { carInfo, FLEET, type CarInfo } from './specs';
import type { Pose } from './fleet';
import { Vehicle, type Controls } from './vehicle';

/** A car the player can drive: physics, looks, fuel, damage and upgrades. */
export class Car {
  readonly info: CarInfo; readonly vehicle: Vehicle; readonly model: CarModel; readonly dents = new Dents(); readonly kind: number; readonly paint = new T.Color(); /** belongs to the player */ mine = false; police = false; siren = false; hot = false; lights = false; ind = 0; hazard = false; burning = 0; dead = false; gone = false; leaving = 0; private acc = 0; private bar?: T.Mesh[];
  constructor(R: typeof RAPIER, private world: RAPIER.World, scene: T.Object3D, onRoad: (x: number, z: number) => boolean, quality: 'high' | 'low', readonly state: CarState, prepare?: (g: T.Group) => Promise<unknown>, onProgress?: (f: number) => void) {
    this.info = carInfo(state.id); this.kind = FLEET.findIndex((c) => c.id === state.id); this.vehicle = new Vehicle(R, world, onRoad, this.info); this.model = new CarModel(this.info, quality, this.dents, onProgress, prepare); scene.add(this.model.root); this.apply(); if (state.damage > 0.25) for (const [x, z] of [[1, 0.3], [-1, -0.4]]) this.dents.hit(new T.Vector3((this.info.L / 2) * x, 0.55, this.info.W * z), state.damage * 0.12);
  }
  /** colour, tint and upgrades from the saved state */
  apply() { const s = this.state, t = this.vehicle.tune; this.paint.set(s.paint); this.model.setPaint(this.police ? this.paint.setRGB(-1, 1, 1) : this.paint); this.model.setTint(s.tint); t.power = 1 + s.engine * 0.28; t.brake = 1 + s.brakes * 0.14; t.grip = 1 + s.tyres * 0.07; }
  setPolice() { this.police = true; this.apply(); this.bar = [1, -1].map((s) => { const m = new T.Mesh(new T.BoxGeometry(0.2, 0.13, 0.5), new T.MeshBasicMaterial({ toneMapped: false })); m.position.set(-0.15, this.info.H + 0.05, s * 0.27); this.model.root.add(m); return m; }); }
  get x() { return this.vehicle.pos.x; } get z() { return this.vehicle.pos.z; }
  get yaw() { const q = this.vehicle.quat; return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.z * q.z)); }
  /** one physics step */
  step(dt: number, c: Controls) { const s = this.state, v = this.vehicle; let use = c; if (this.dead || s.fuel <= 0) use = { ...c, gas: v.gear < 0 ? c.gas : 0, brake: v.gear < 0 ? 0 : v.speed > 0.7 ? c.brake : 0 }; else if (s.damage > 0.75) { this.acc += dt; if (Math.sin(this.acc * 9) + Math.sin(this.acc * 5.3) > 1.2) use = { ...c, gas: c.gas * 0.3 }; } v.step(dt, use); }
  /** litres are used faster than in real life, so that filling stations matter */
  burn(dt: number) { const v = this.vehicle, s = this.state; if (this.dead || s.fuel <= 0) return; const l = (0.00028 + v.throttle * (v.rpm / 6000) * 0.0042 * (this.info.hp / 90) ** 0.5) * dt; s.fuel = Math.max(0, s.fuel - (l / 45) * 6); }
  draw(alpha: number, night: number, blink: boolean, driven: boolean) {
    this.model.update(this.vehicle, alpha); const v = this.vehicle, on = this.lights; this.model.lamps({ head: on ? 1 : 0, tail: v.braking && driven ? 1 : on ? 0.2 : 0, rev: driven && v.gear < 0, left: blink && (this.hazard || this.ind < 0), right: blink && (this.hazard || this.ind > 0) }); void night; if (this.bar) this.bar.forEach((m, i) => (m.material as T.MeshBasicMaterial).color.setRGB(...((i ? [0.02, 0.05, this.siren && !blink ? 7 : 0.3] : [this.siren && blink ? 6 : 0.25, 0.02, 0.02]) as [number, number, number])));
  }
  /** a simple copy for the street renderer, used until the detailed model has arrived */
  pose(): Pose { const v = this.vehicle; return { x: v.pos.x, y: v.pos.y, z: v.pos.z, yaw: this.yaw, steer: v.steer, spin: v.wheels[0].spin, paint: this.paint, head: this.lights ? 1 : 0, tail: v.braking ? 1 : 0, left: 0, right: 0, police: this.police }; }
  dispose() { if (this.gone) return; this.gone = true; this.world.removeRigidBody(this.vehicle.body); this.model.dispose(); }
}
export const strangerCar = (kind: number, paint: number): CarState => ({ ...newCar(FLEET[kind].id, paint), fuel: 0.25 + Math.random() * 0.6 });
