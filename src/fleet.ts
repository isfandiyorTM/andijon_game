import * as T from 'three';
import { carMaterial } from './carPaint';
import { loadCar } from './carModel';
import { FLEET } from './specs';
import { beam, glow } from './textures';

/** what one car in the street looks like right now */
export interface Pose { x: number; y: number; z: number; yaw: number; steer: number; spin: number; paint: T.Color; head: number; tail: number; left: number; right: number; police?: boolean; taxi?: boolean }
interface Kind { near: T.InstancedMesh[]; far: T.InstancedMesh[]; wheel: T.InstancedMesh; paint: T.InstancedBufferAttribute[]; state: T.InstancedBufferAttribute[]; nNear: number; nFar: number; nWheel: number; pf: T.InstancedBufferAttribute[]; sf: T.InstancedBufferAttribute[] }
const POLICE = new T.Color(-1, 1, 1);

/** Draws hundreds of cars with few draw calls: every model is one instanced mesh, detailed near the camera and simple far away. */
export class Fleet {
  readonly group = new T.Group(); ready = false; readonly loaded: Promise<void>; count = 0;
  private kinds: (Kind | null)[] = FLEET.map(() => null); private frustum = new T.Frustum(); private pv = new T.Matrix4(); private ball = new T.Sphere(new T.Vector3(), 3); private cam = new T.Vector3(); private M = new T.Matrix4(); private W = new T.Matrix4(); private Q = new T.Quaternion(); private E = new T.Euler(0, 0, 0, 'YZX'); private P = new T.Vector3(); private S = new T.Vector3(1, 1, 1);
  private pools: T.InstancedMesh; private bars: T.InstancedMesh; private signs: T.InstancedMesh; private flares: T.Points<T.BufferGeometry, T.PointsMaterial>; private nPool = 0; private nBar = 0; private nSign = 0; private nFlare = 0; private C = new T.Color(); private nearD: number;
  constructor(hq: boolean) {
    this.nearD = hq ? 62 : 26; const paintM = carMaterial(false, true), glass = new T.MeshStandardMaterial({ color: 0x0a0d0f, transparent: true, opacity: 0.78, roughness: 0.05, side: T.DoubleSide }), wheelM = carMaterial(false, true), nN = 26, nF = 70;
    this.loaded = Promise.all(FLEET.map(async (c, i) => {
      const g = await loadCar(`${c.id}-traffic`), inst = (m: T.Mesh, n: number, shadow: boolean, mat: T.Material) => { const o = new T.InstancedMesh(m.geometry, mat, n); o.count = 0; o.frustumCulled = false; o.castShadow = shadow; o.receiveShadow = shadow; o.visible = false; this.group.add(o); return o; }, attr = (m: T.InstancedMesh, name: string, size: number) => { const a = new T.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * size), size).setUsage(T.DynamicDrawUsage); m.geometry.setAttribute(name, a); return a; };
      const part = (n: string, count: number, shadow: boolean) => (g.getObjectByName(n)!.children as T.Mesh[]).map((m) => inst(m, count, shadow && m.name !== 'glass_windscreen', m.name === 'glass_windscreen' ? glass : paintM)), near = part('body0', nN, true), far = part('body1', nF, false), wm = g.getObjectByName(hq ? 'wheel0' : 'wheel1')!.children[0] as T.Mesh, wheel = inst(wm, nN * 4, hq, wheelM); attr(wheel, 'aPaint', 3); attr(wheel, 'aState', 4);
      const body = near.filter((m) => m.material === paintM), bf = far.filter((m) => m.material === paintM); this.kinds[i] = { near, far, wheel, paint: body.map((m) => attr(m, 'aPaint', 3)), state: body.map((m) => attr(m, 'aState', 4)), pf: bf.map((m) => attr(m, 'aPaint', 3)), sf: bf.map((m) => attr(m, 'aState', 4)), nNear: 0, nFar: 0, nWheel: 0 };
    })).then(() => { this.ready = true; });
    const flat = (map: T.Texture, l: number, w: number, dx: number) => { const p = new T.PlaneGeometry(l, w); p.rotateX(-Math.PI / 2); p.translate(dx, 0, 0); const o = new T.InstancedMesh(p, new T.MeshBasicMaterial({ map, color: 0xffffff, blending: T.AdditiveBlending, depthTest: false, depthWrite: false, fog: false }), 60); o.count = 0; o.frustumCulled = false; o.renderOrder = -19; this.group.add(o); return o; }; this.pools = flat(beam(), 22, 11, 13);
    const bar = new T.BoxGeometry(0.2, 0.13, 0.5), sign = new T.BoxGeometry(0.16, 0.16, 0.46); this.bars = new T.InstancedMesh(bar, new T.MeshBasicMaterial({ toneMapped: false }), 40); this.signs = new T.InstancedMesh(sign, new T.MeshBasicMaterial({ color: 0xffc21a }), 40); for (const m of [this.bars, this.signs]) { m.count = 0; m.frustumCulled = false; this.group.add(m); }
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(new Float32Array(600 * 3), 3).setUsage(T.DynamicDrawUsage)); fg.setAttribute('color', new T.BufferAttribute(new Float32Array(600 * 3), 3).setUsage(T.DynamicDrawUsage)); this.flares = new T.Points(fg, new T.PointsMaterial({ map: glow(), size: 1.5, vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false })); this.flares.frustumCulled = false; this.group.add(this.flares);
  }
  begin(camera: T.PerspectiveCamera) { this.cam.copy(camera.position); this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv); for (const k of this.kinds) if (k) k.nNear = k.nFar = k.nWheel = 0; this.nPool = this.nBar = this.nSign = this.nFlare = this.count = 0; }
  add(kind: number, p: Pose, night: number, blink: boolean) {
    const k = this.kinds[kind]; if (!k) return; const d = Math.hypot(p.x - this.cam.x, p.z - this.cam.z); if (d > 34) { this.ball.center.set(p.x, 0.8, p.z); if (!this.frustum.intersectsSphere(this.ball)) return; } this.count++;
    const c = FLEET[kind], near = d < this.nearD && k.nNear < 26, n = near ? k.nNear : k.nFar; if (!near && n >= 70) return; this.M.compose(this.P.set(p.x, p.y, p.z), this.Q.setFromEuler(this.E.set(0, p.yaw, 0)), this.S); for (const m of near ? k.near : k.far) m.setMatrixAt(n, this.M);
    const col = p.police ? POLICE : p.paint; for (const a of near ? k.paint : k.pf) a.setXYZ(n, col.r, col.g, col.b); for (const a of near ? k.state : k.sf) a.setXYZW(n, p.head * 4.5, p.tail * 2.4, blink ? p.left * 4 : 0, blink ? p.right * 4 : 0); if (near) k.nNear++; else k.nFar++;
    if (near) for (let i = 0; i < 4; i++) { const f = i < 2, s = i % 2 ? -1 : 1; this.W.makeRotationFromEuler(this.E.set(0, (f ? -p.steer : 0) + (s === c.side ? 0 : Math.PI), -p.spin * (s === c.side ? 1 : -1))); this.W.setPosition(f ? c.xf : c.xr, c.r, c.z * s); k.wheel.setMatrixAt(k.nWheel++, this.W.premultiply(this.M)); }
    const cs = Math.cos(p.yaw), sn = -Math.sin(p.yaw); if (night > 0.15 && p.head > 0 && d < 170 && this.nPool < 60) { this.pools.setColorAt(this.nPool, this.C.setScalar(0.42 * night)); this.W.makeRotationY(p.yaw).setPosition(p.x, 0, p.z); this.pools.setMatrixAt(this.nPool++, this.W); }
    if (night > 0.1 && p.head > 0) for (const s of [1, -1]) for (const f of [1, -1]) { if (this.nFlare >= 600) break; const lx = f * (c.L / 2 + 0.03), lz = s * c.W * 0.36, a = this.nFlare++; this.flares.geometry.attributes.position.setXYZ(a, p.x + cs * lx - sn * lz, 0.72, p.z + sn * lx + cs * lz); const vis = (this.cam.x - p.x) * cs * f + (this.cam.z - p.z) * sn * f > 0 ? night * Math.min(1, d / 40) : 0; if (f > 0) this.flares.geometry.attributes.color.setXYZ(a, 0.75 * vis, 0.68 * vis, 0.5 * vis); else this.flares.geometry.attributes.color.setXYZ(a, 0.5 * vis * Math.max(0.5, p.tail), 0.03 * vis, 0.02 * vis); }
    if (p.police && this.nBar < 38) for (const s of [1, -1]) { const on = p.head > 1.5 && blink === s > 0; this.W.makeTranslation(-0.15, c.H + 0.05, s * 0.27); this.bars.setColorAt(this.nBar, s > 0 ? this.C.setRGB(on ? 6 : 0.25, 0.02, 0.02) : this.C.setRGB(0.02, 0.05, on ? 7 : 0.3)); this.bars.setMatrixAt(this.nBar++, this.W.premultiply(this.M)); }
    if (p.taxi && this.nSign < 40) { this.W.makeTranslation(-0.1, c.H + 0.07, 0); this.signs.setMatrixAt(this.nSign++, this.W.premultiply(this.M)); }
  }
  end() {
    const up = (m: T.InstancedMesh, n: number) => { m.count = n; m.visible = n > 0; if (n) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }; for (const k of this.kinds) if (k) { for (const m of k.near) up(m, k.nNear); for (const m of k.far) up(m, k.nFar); up(k.wheel, k.nWheel); if (k.nNear) for (const a of [...k.paint, ...k.state]) a.needsUpdate = true; if (k.nFar) for (const a of [...k.pf, ...k.sf]) a.needsUpdate = true; }
    up(this.pools, this.nPool); up(this.bars, this.nBar); up(this.signs, this.nSign); this.flares.geometry.setDrawRange(0, this.nFlare); this.flares.visible = this.nFlare > 0; if (this.nFlare) { this.flares.geometry.attributes.position.needsUpdate = true; this.flares.geometry.attributes.color.needsUpdate = true; }
  }
}
