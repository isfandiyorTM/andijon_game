import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addDents, carMaterial, type Dents, type PaintUniforms } from './carPaint';
import { beam, glow } from './textures';
import { carInfo, type CarInfo } from './specs';
import type { Vehicle } from './vehicle';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), cache = new Map<string, Promise<T.Group>>();
/** plain metres instead of packed whole numbers, so that dents and colour bands can use real positions. Always a new geometry: wheels share one in the file, and must not be scaled twice */
export function unpack(m: T.Mesh, root: T.Object3D, pivot = new T.Vector3()) {
  const src = m.geometry, g = new T.BufferGeometry(), p = src.attributes.position, M = new T.Matrix4(), out = new Float32Array(p.count * 3), v = new T.Vector3(); for (let o: T.Object3D | null = m; o && o !== root; o = o.parent) { o.updateMatrix(); M.premultiply(o.matrix); }
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M).sub(pivot); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; } for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a); g.setIndex(src.index); for (const q of src.groups) g.addGroup(q.start, q.count, q.materialIndex); g.setAttribute('position', new T.BufferAttribute(out, 3)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}
/** parts seen only through the windows: they need no shadow of their own */
const INSIDE = /^(inside|interior|door_card|leather|panel_black|carpet|headliner|dash_|light_plastic|buckle|seat_|mirror_glass|liner|underbody|floor_mat|radio|gauges)/, ALONE = /^(paint|L_|lens|glass|plate|photo_indicator)/;
/** The detailed Nexias have 40 plain materials. Colour and shine go into the mesh, so they are drawn as two pieces instead of 30. */
function join(part: T.Object3D) {
  const sets: Record<string, T.BufferGeometry[]> = { inside: [], outside: [], inside2: [], outside2: [] }; // 2 = seen from both sides
  for (const m of [...part.children] as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[]) {
    const a = m.material; if (a.map || a.normalMap || a.transparent || ALONE.test(a.name)) continue; const g = m.geometry, n = g.attributes.position.count, o = new T.BufferGeometry(), nr = g.attributes.normal, N = new Float32Array(n * 3), t = new Float32Array(n * 4), b = new Float32Array(n * 4), c = [a.color.r, a.color.g, a.color.b].map(Math.sqrt);
    for (let i = 0; i < n; i++) { N[i * 3] = nr.getX(i); N[i * 3 + 1] = nr.getY(i); N[i * 3 + 2] = nr.getZ(i); t.set([c[0], c[1], c[2], 1], i * 4); b.set([a.roughness, a.metalness, 0, 0], i * 4); }
    o.setAttribute('position', g.attributes.position); o.setAttribute('normal', new T.BufferAttribute(N, 3)); o.setAttribute('_tint', new T.BufferAttribute(t, 4)); o.setAttribute('_pbr', new T.BufferAttribute(b, 4)); const ix = g.index!; o.setIndex(new T.BufferAttribute(new Uint32Array(ix.array), 1)); sets[(INSIDE.test(a.name) ? 'inside' : 'outside') + (a.side === T.DoubleSide ? '2' : '')].push(o); part.remove(m);
  }
  for (const k in sets) if (sets[k].length) { const q = new T.Mesh(mergeGeometries(sets[k])!, JOINED[k]); q.name = k; q.geometry.computeBoundingSphere(); part.add(q); }
}
const JOINED = Object.fromEntries(['inside', 'outside', 'inside2', 'outside2'].map((name) => [name, Object.assign(new T.MeshStandardMaterial(), { name })]));
const packed = (o: T.Object3D) => Math.abs(o.scale.x - 1) > 1e-4;
/** public/cars/<file>.glb with real-size geometry: part name -> meshes */
export function loadCar(file: string, onProgress: (f: number) => void = () => {}): Promise<T.Group> {
  let p = cache.get(file); if (p) return p;
  p = loader.loadAsync(`./cars/${file}.glb`, (e) => onProgress(e.total ? e.loaded / e.total : 0)).then((gltf) => {
    const out = new T.Group(); for (const part of [...gltf.scene.children]) { const n = new T.Group(); n.name = part.name; n.userData = part.userData; part.updateMatrix(); const w = /^wheel_([fr])([rl])$/.exec(part.name); /* packed files keep the packing scale on the part itself: put the turning point back where it belongs */ if (packed(part)) { if (w) { const c = carInfo(file.split('-')[0]); n.position.set(w[1] === 'f' ? c.xf : c.xr, c.r, w[2] === 'r' ? c.z : -c.z); } } else n.position.copy(part.position); part.traverse((o) => { const m = o as T.Mesh; if (!m.isMesh) return; const q = new T.Mesh(packed(part) ? unpack(m, gltf.scene, n.position) : unpack(m, part), m.material); q.name = (m.material as T.Material).name; n.add(q); }); out.add(n); } if (carInfo(file.split('-')[0]).low) for (const n of out.children) join(n); return out;
  }); cache.set(file, p); p.catch(() => cache.delete(file)); return p;
}

/** the same material without the lacquer layer: far fewer shaders to build */
const plain = (s: T.MeshStandardMaterial) => { const m = new T.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, color: s.color, roughness: s.roughness, metalness: s.metalness, emissive: s.emissive, emissiveMap: s.emissiveMap, emissiveIntensity: s.emissiveIntensity, transparent: s.transparent, opacity: s.opacity, depthWrite: s.depthWrite, alphaTest: s.alphaTest, side: s.side }); m.name = s.name; return m; };
export interface Lamps { head: number; tail: number; rev: boolean; left: boolean; right: boolean }
/** One drivable car: body, wheels, steering wheel, glass, lamps, paint and dents. */
export class CarModel {
  readonly root = new T.Group(); readonly eye = new T.Vector3(); ready = false; readonly loaded: Promise<void>;
  private wheels: T.Object3D[] = []; private steering?: T.Object3D; private axis = new T.Vector3(1, 0, 0); private mats = new Map<string, T.MeshStandardMaterial>(); private uniforms: PaintUniforms[] = []; private inside = false; private own: boolean; private paint = new T.Color(1, 1, 1); private tint = 0.72;
  private yaw = new T.Quaternion(); private roll = new T.Quaternion(); private Y = new T.Vector3(0, 1, 0); private Z = new T.Vector3(0, 0, 1);
  constructor(readonly info: CarInfo, quality: 'high' | 'low', dents: Dents, onProgress?: (f: number) => void, prepare?: (g: T.Group) => Promise<unknown>) {
    this.own = info.low > 0; this.eye.fromArray(info.eye); this.loaded = loadCar(`${info.id}-${quality}`, onProgress).then(async (src) => {
      const g = new T.Group(), made = new Map<T.Material, T.MeshStandardMaterial>(), get = (n: string) => { const o = src.getObjectByName(n); if (!o) throw new Error(`${info.id}: car part missing: ${n}`); const c = new T.Group(); c.name = n; c.position.copy(o.position); c.userData = o.userData; for (const m of o.children as T.Mesh[]) { const q = new T.Mesh(m.geometry, this.material(m.material as T.MeshStandardMaterial, made, n === 'body' ? dents : null)); q.receiveShadow = true; q.castShadow = !q.material.transparent && !INSIDE.test(m.name); c.add(q); } return c; };
      g.add(get('body')); this.wheels = ['wheel_fr', 'wheel_fl', 'wheel_rr', 'wheel_rl'].map(get); g.add(...this.wheels);
      if (this.own) { const s = (this.steering = get('steering')); if (Array.isArray(s.userData.axis)) this.axis.fromArray(s.userData.axis).normalize(); g.add(s); this.eye.set(s.position.x - 0.5, s.position.y + 0.27, s.position.z); }
      this.setPaint(this.paint); this.cockpit(this.inside); await prepare?.(g); this.root.add(g); this.ready = true;
    }); this.loaded.catch(() => {});
  }
  private material(src: T.MeshStandardMaterial, made: Map<T.Material, T.MeshStandardMaterial>, dents: Dents | null) {
    let m = made.get(src); if (m) return m; const n = src.name;
    if (!this.own && n === 'car') { const c = carMaterial(true, false); this.uniforms.push(c.uniforms2); m = c; } else if (!this.own) { m = new T.MeshStandardMaterial({ color: 0x0a0d0f, transparent: true, opacity: this.tint, roughness: 0.05, side: T.DoubleSide }); m.name = n; }
    else if (n in JOINED) { m = carMaterial(false, false); m.name = n; m.side = n.endsWith('2') ? T.DoubleSide : T.FrontSide; }
    else { m = /^(paint|glass|L_|gloss)/.test(n) ? src.clone() : plain(src);  const glow = ({ L_head: 0xfff0d0, L_tail: 0xff3020, L_rev: 0xffffff, photo_indicator: 0xff8a10 } as Record<string, number>)[n]; if (glow) { m.emissive.set(glow); m.emissiveMap = m.map; m.emissiveIntensity = 0; } }
    if (dents) addDents(m, dents); made.set(src, m); this.mats.set(n, m); return m;
  }
  setPaint(c: T.Color) { this.paint.copy(c); for (const u of this.uniforms) u.uPaint.value.copy(c); const p = this.mats.get('paint'); if (this.own && p) p.color.copy(c).multiplyScalar(0.98); }
  /** 0 = clear glass, 1 = black */
  setTint(v: number) { this.tint = 0.35 + v * 0.63; this.cockpit(this.inside); }
  /** dark window tint from outside, clearer glass when sitting inside */
  cockpit(on: boolean) { this.inside = on; const f = this.mats.get('glass_front_doors'), w = this.mats.get('glass_windscreen'); if (f) f.opacity = on ? 0.25 : 0.9; if (w) w.opacity = on ? (this.own ? 0.06 : 0.12) : this.own ? 0.62 : this.tint; }
  lamps(l: Lamps) {
    for (const u of this.uniforms) u.uState.value.set(l.head * 5, l.tail * 2.6, l.left ? 4 : 0, l.right ? 4 : 0); if (!this.own) return; const e = (n: string, k: number) => { const m = this.mats.get(n); if (m) m.emissiveIntensity = k; };
    e('L_head', l.head * 5); e('L_tail', l.tail * 2.6); e('L_rev', l.rev ? 1.6 : 0); e('photo_indicator', l.left || l.right ? 3 : 0);
  }
  update(v: Vehicle, a: number) {
    this.root.position.lerpVectors(v.prevPos, v.pos, a); this.root.quaternion.slerpQuaternions(v.prevQuat, v.quat, a); if (!this.ready) return; const g = v.spec;
    v.wheels.forEach((w, i) => { const o = this.wheels[i]; o.position.set(w.x, g.wheelR + g.lowered - v.sag(w.front ? 0 : 1) + w.comp, w.z); o.quaternion.copy(this.yaw.setFromAxisAngle(this.Y, w.front ? -v.steer : 0)).multiply(this.roll.setFromAxisAngle(this.Z, -(w.spin % (Math.PI * 2)))); });
    this.steering?.quaternion.setFromAxisAngle(this.axis, (this.axis.x > 0 ? 1 : -1) * v.steer * 9);
  }
  /** stands still, for the garage */
  stand(steer: number, spin: number) { if (!this.ready) return; const i = this.info; this.wheels.forEach((o, k) => { o.position.set(k < 2 ? i.xf : i.xr, i.r + i.low, i.z * (k % 2 ? -1 : 1)); o.quaternion.copy(this.yaw.setFromAxisAngle(this.Y, k < 2 ? -steer : 0)).multiply(this.roll.setFromAxisAngle(this.Z, -(spin % (Math.PI * 2)))); }); }
  dispose() { for (const m of this.mats.values()) m.dispose(); this.root.removeFromParent(); }
}

/** The real lights of the car being driven: two beams and the light that falls on the road. There is only one set, so the shaders never have to be rebuilt. */
export class Headlights {
  readonly root = new T.Group(); readonly pool: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>; private beams: T.SpotLight[] = []; private tail: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>; private fwd = new T.Vector3();
  constructor(scene: T.Scene) {
    for (const z of [0.55, -0.55]) { const l = new T.SpotLight(0xffe9c4, 0, 75, 0.52, 0.75, 1.5); l.position.set(2.15, 0.68, z); l.target.position.set(17, -0.4, z * 1.9); this.root.add(l, l.target); this.beams.push(l); }
    const bm = new T.PlaneGeometry(30, 15); bm.rotateX(-Math.PI / 2); bm.translate(17, 0, 0); this.pool = new T.Mesh(bm, new T.MeshBasicMaterial({ map: beam(), color: 0, blending: T.AdditiveBlending, depthTest: false, depthWrite: false, fog: false })); this.pool.renderOrder = -19; this.pool.frustumCulled = false;
    const tg = new T.PlaneGeometry(6, 5.5); tg.rotateX(-Math.PI / 2); tg.translate(-3.9, 0, 0); this.tail = new T.Mesh(tg, new T.MeshBasicMaterial({ map: glow(), color: 0, blending: T.AdditiveBlending, depthTest: false, depthWrite: false, fog: false })); this.tail.renderOrder = -18; this.tail.frustumCulled = false; this.pool.add(this.tail); scene.add(this.root, this.pool);
  }
  update(car: T.Object3D, L: number, on: boolean, braking: boolean, night: number) {
    this.root.position.copy(car.position); this.root.quaternion.copy(car.quaternion); const f = this.fwd.set(1, 0, 0).applyQuaternion(car.quaternion); this.pool.position.set(car.position.x, 0, car.position.z); this.pool.rotation.y = Math.atan2(-f.z, f.x); for (const b of this.beams) { b.intensity = on ? 90 + 80 * night : 0; b.position.x = L / 2 - 0.1; }
    this.pool.material.color.setScalar(on ? 0.75 * night : 0); this.pool.visible = night > 0.1; this.tail.visible = night > 0.1 && (on || braking); this.tail.material.color.setRGB(1, 0.05, 0.03).multiplyScalar((braking ? 0.3 : 0.07) * night);
  }
}
