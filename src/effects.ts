import * as T from 'three';
import type { Vehicle } from './vehicle';

/** Smoke, dust, sparks, fire and water: one ring of soft dots. */
export class Particles {
  private n: number; private i = 0; private pos: Float32Array; private vel: Float32Array; private col: Float32Array; private a: Float32Array; private size: Float32Array; private grow: Float32Array; private life: Float32Array; private age: Float32Array; private lift: Float32Array; private points: T.Points<T.BufferGeometry, T.ShaderMaterial>; private live = 0; light = 1;
  constructor(scene: T.Scene, hq: boolean) {
    const n = (this.n = hq ? 900 : 260), f = (k: number) => new Float32Array(n * k); this.pos = f(3).fill(-99); this.vel = f(3); this.col = f(4); this.a = f(1); this.size = f(1); this.grow = f(1); this.life = f(1); this.age = f(1); this.lift = f(1); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('color', new T.BufferAttribute(this.col, 4).setUsage(T.DynamicDrawUsage)); g.setAttribute('size', new T.BufferAttribute(this.size, 1).setUsage(T.DynamicDrawUsage));
    this.points = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } }, vertexShader: 'attribute vec4 color; attribute float size; uniform float h; varying vec4 c; void main(){ c = color; vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = min(420., size * h * projectionMatrix[1][1] * .5 / max(.3, -p.z)); }', fragmentShader: 'varying vec4 c; void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = 1. - smoothstep(.1, 1., d); if (k * c.a < .004) discard; gl_FragColor = vec4(c.rgb, c.a * k);\n#include <colorspace_fragment>\n}' })); this.points.frustumCulled = false; this.points.renderOrder = 6; scene.add(this.points);
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, life: number, r: number, g: number, b: number, a: number, lift = 0) { const i = this.i; this.i = (i + 1) % this.n; this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set([r, g, b, a], i * 4); this.a[i] = a; this.size[i] = size; this.grow[i] = grow; this.life[i] = life; this.age[i] = 0; this.lift[i] = lift; this.live = Math.max(this.live, life); }
  private r(k: number) { return (Math.random() - 0.5) * 2 * k; }
  smoke(x: number, y: number, z: number, dark: number, big = 1, vx = 0, vz = 0) { const l = (0.75 - dark * 0.68) * this.light; this.add(x + this.r(0.12), y, z + this.r(0.12), vx * 0.25 + this.r(0.3), 0.5 + Math.random() * 0.6, vz * 0.25 + this.r(0.3), 0.35 * big, 1.5 * big, 1.6 + Math.random(), l, l, l, 0.26 + dark * 0.2, 0.5); }
  dust(x: number, z: number, vx: number, vz: number, k: number) { const l = this.light; this.add(x, 0.12, z, vx * 0.2 + this.r(0.6), 0.5 + Math.random() * 0.5, vz * 0.2 + this.r(0.6), 0.4, 1.9, 1.3, 0.42 * l, 0.35 * l, 0.26 * l, 0.22 * k, 0.1); }
  spray(x: number, z: number, vx: number, vz: number, k: number) { const l = this.light; this.add(x, 0.1, z, vx * 0.45 + this.r(0.7), 0.8 + Math.random(), vz * 0.45 + this.r(0.7), 0.3, 2.2, 0.7, 0.6 * l, 0.65 * l, 0.7 * l, 0.13 * k, -2); }
  sparks(x: number, y: number, z: number, n: number) { for (let i = 0; i < n; i++) this.add(x, y, z, this.r(4), 1 + Math.random() * 3.5, this.r(4), 0.07, -0.05, 0.35 + Math.random() * 0.4, 3, 1.7, 0.6, 1, -9.8); }
  fire(x: number, y: number, z: number, big = 1) { this.add(x + this.r(0.25 * big), y, z + this.r(0.25 * big), this.r(0.3), 1.4 + Math.random(), this.r(0.3), 0.5 * big, 0.3, 0.45 + Math.random() * 0.3, 2.4, 0.9, 0.18, 0.5, 1); }
  boom(x: number, z: number) { for (let i = 0; i < 70; i++) this.add(x + this.r(1), 0.6 + Math.random(), z + this.r(1), this.r(6), 2 + Math.random() * 6, this.r(6), 1.2, 2.5, 0.5 + Math.random() * 0.6, 2.8, 1.1, 0.25, 0.6, -2); for (let i = 0; i < 50; i++) this.smoke(x + this.r(1.6), 0.8 + Math.random() * 2, z + this.r(1.6), 0.95, 3); this.sparks(x, 1, z, 40); }
  leaves(x: number, y: number, z: number, n: number) { for (let i = 0; i < n; i++) this.add(x + this.r(1.6), y + this.r(1), z + this.r(1.6), this.r(1.2), this.r(0.5), this.r(1.2), 0.11, 0, 3, 0.16 * this.light, 0.24 * this.light, 0.06 * this.light, 1, -1.2); }
  update(dt: number, height: number) {
    this.points.material.uniforms.h.value = height; this.live -= dt; this.points.visible = this.live > 0; if (this.live <= 0) return;
    for (let i = 0; i < this.n; i++) { if (this.life[i] <= 0) continue; const t = (this.age[i] += dt) / this.life[i], k = i * 3; if (t >= 1) { this.life[i] = 0; this.col[i * 4 + 3] = 0; continue; } this.vel[k + 1] += this.lift[i] * dt; const drag = this.lift[i] < -5 ? 1 : Math.exp(-dt * 1.4); this.vel[k] *= drag; this.vel[k + 2] *= drag; this.pos[k] += this.vel[k] * dt; this.pos[k + 1] = Math.max(0.04, this.pos[k + 1] + this.vel[k + 1] * dt); this.pos[k + 2] += this.vel[k + 2] * dt; this.size[i] = Math.max(0.02, this.size[i] + this.grow[i] * dt); this.col[i * 4 + 3] = this.a[i] * (1 - t) * Math.min(1, t * 9 + 0.2); }
    const a = this.points.geometry.attributes; a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = true;
  }
}

/** tyre marks: a ring buffer of dark strips on the road, shared by all cars */
export class Skids {
  private n = 2000; private i = 0; private pos = new Float32Array(this.n * 12); private geo = new T.BufferGeometry(); private prev = new WeakMap<Vehicle, (number[] | null)[]>(); private dirty = false;
  constructor(scene: T.Scene) {
    const idx: number[] = []; for (let k = 0; k < this.n; k++) idx.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 1, k * 4 + 3, k * 4 + 2); this.geo.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage)); this.geo.setIndex(idx);
    const m = new T.Mesh(this.geo, new T.MeshBasicMaterial({ color: 0x101012, transparent: true, opacity: 0.42, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); m.frustumCulled = false; m.position.y = 0.012; scene.add(m);
  }
  add(v: Vehicle, dt: number, fx: Particles, wet: number, road: boolean) {
    let prev = this.prev.get(v); if (!prev) this.prev.set(v, (prev = [null, null, null, null])); const l = v.body.linvel(), sp = Math.hypot(l.x, l.z);
    v.wheels.forEach((w, k) => {
      const { x, z } = w.contact; if (w.load > 0 && sp > 5 && Math.random() < dt * 40) { if (wet > 0.35 && road) fx.spray(x, z, l.x, l.z, wet * Math.min(1, sp / 16)); else if (!road && wet < 0.4) fx.dust(x, z, l.x, l.z, Math.min(1, sp / 12)); } if (w.slip < 0.45 || w.load <= 0 || !road) { prev[k] = null; return; } if (wet < 0.4 && Math.random() < dt * 34 * w.slip) fx.smoke(x, 0.12, z, 0, 0.8 + w.slip * 0.7, l.x, l.z);
      const p = prev[k]; if (sp < 0.5) return; const hx = l.x / sp, hz = l.z / sp, a = [x - hz * 0.085, 0, z + hx * 0.085, x + hz * 0.085, 0, z - hx * 0.085]; if (p && Math.hypot(a[0] - p[0], a[2] - p[2]) < 0.15) return; if (p && Math.hypot(a[0] - p[0], a[2] - p[2]) < 4) { this.pos.set([...p, ...a], this.i * 12); this.i = (this.i + 1) % this.n; this.dirty = true; } prev[k] = a;
    });
  }
  flush() { if (this.dirty) { this.dirty = false; this.geo.attributes.position.needsUpdate = true; } }
}
