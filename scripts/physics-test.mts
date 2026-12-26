// Drives the car on an empty flat plane, faster than real time, and checks it behaves like a Nexia.
import RAPIER from '@dimforge/rapier3d-compat';
import { Vehicle, type Controls } from '../src/vehicle.ts';
import { CARS, carInfo } from '../src/specs.ts';
await RAPIER.init();
const DT = 1 / 120;
function rig(id = 'v3') { const w = new RAPIER.World({ x: 0, y: -9.81, z: 0 }); w.timestep = DT; w.createCollider(RAPIER.ColliderDesc.cuboid(9000, 5, 9000).setTranslation(0, -5, 0)); const v = new Vehicle(RAPIER, w, () => true, carInfo(id)); v.place(0, 0, 1, 0); const c: Controls = { gas: 0, brake: 0, steer: 0, hand: false };
  return { v, c, w, run(t: number, stop?: () => boolean) { let s = 0; for (; s < t; s += DT) { v.step(DT, c); w.step(); v.sync(); if (stop?.()) break; } return s; } }; }
let bad = 0; const check = (n: string, val: number, lo: number, hi: number, u = '') => { const ok = val >= lo && val <= hi; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${n}: ${val.toFixed(2)}${u} (expected ${lo}..${hi})`); };
const upY = (v: Vehicle) => 1 - 2 * (v.quat.x ** 2 + v.quat.z ** 2);
{ const r = rig(); r.run(4); check('stands still, drift in 4 s', Math.hypot(r.v.pos.x, r.v.pos.z), 0, 0.03, ' m'); check('ride height', r.v.pos.y, -0.07, -0.02, ' m'); check('pitch at rest', Math.abs(r.v.quat.z), 0, 0.01); }
{ const r = rig(); r.run(1); r.c.gas = 1; const t = r.run(30, () => r.v.kmh >= 100); check('0-100 km/h', t, 10, 16, ' s'); r.run(70); check('top speed', r.v.kmh, 155, 190, ' km/h'); check('top gear', r.v.gear, 4, 5); check('goes straight at speed', Math.abs(r.v.pos.z), 0, 3, ' m');
  r.c.gas = 0; r.c.steer = 1; r.run(1.2); r.c.steer = -1; r.run(1.2); r.c.steer = 0; r.run(2); check('stays upright after a swerve at top speed', upY(r.v), 0.9, 1.01); }
{ const r = rig(); r.c.gas = 1; r.run(40, () => r.v.kmh >= 100); r.c.gas = 0; r.c.brake = 1; const x = r.v.pos.x; r.run(10, () => r.v.speed < 0.5); check('100-0 braking', r.v.pos.x - x, 38, 60, ' m'); }
{ const r = rig(); r.c.brake = 1; r.run(5); check('reverse speed', r.v.speed * 3.6, -40, -10, ' km/h'); check('reverse gear', r.v.gear, -1, -1); r.c.brake = 0; r.c.gas = 1; r.run(5); check('forward again', r.v.kmh, 10, 80, ' km/h'); }
{ const r = rig(); r.c.gas = 0.35; r.run(8, () => r.v.kmh > 25); r.c.gas = 0.3; r.c.steer = 1; r.run(3); let x0 = 1e9, x1 = -1e9; r.run(16, () => { x0 = Math.min(x0, r.v.pos.x); x1 = Math.max(x1, r.v.pos.x); return false; }); check('turning circle', x1 - x0, 8, 24, ' m'); check('speed while circling', r.v.kmh, 5, 45, ' km/h'); const y = r.v.body.angvel().y; check('right key turns right (yaw)', y, -3, -0.1); }
{ const r = rig(); r.c.gas = 1; r.run(30, () => r.v.kmh >= 70); r.c.gas = 0; r.c.steer = 1; r.c.hand = true; let m = 0; r.run(1.6, () => { m = Math.max(m, Math.abs(Math.atan2(r.v.side, r.v.speed)) * 57.3); return false; }); check('handbrake slide angle', m, 25, 180, ' deg'); check('upright after slide', upY(r.v), 0.9, 1.01); }
{ const r = rig(); r.w.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array([60, -1, -20, 60, -1, 20, 60, 5, 20, 60, 5, -20]), new Uint32Array([0, 1, 2, 0, 2, 3]))); r.run(0.5); r.v.body.setLinvel({ x: 45, y: 0, z: 0 }, true); r.run(3); check('160 km/h wall crash does not pass through', r.v.pos.x, 0, 59, ' m'); check('height after crash', r.v.pos.y, -0.4, 2.5, ' m'); }
for (const i of CARS) { const r = rig(i.id); r.run(2); check(`${i.id} stands still`, Math.hypot(r.v.pos.x, r.v.pos.z), 0, 0.05, ' m'); r.c.gas = 1; r.run(60); check(`${i.id} top speed (real ${i.top})`, r.v.kmh, i.top * 0.82, i.top * 1.15, ' km/h'); r.c.gas = 0; r.c.steer = 1; r.run(1); r.c.steer = -1; r.run(1); r.c.steer = 0; r.run(1.5); check(`${i.id} upright after a swerve`, upY(r.v), 0.9, 1.01); }
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0);
