import * as T from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import * as X from './textures';
import { LAYERS, type CityIndex, type FlatData, type GeoData, type TileMesh } from './cityBuild';
export type { CityIndex } from './cityBuild';

export interface Road { cls: number; w: number; name: string; one: boolean; a: number; b: number; pts: number[]; len: number; id: number } // metres
export interface Near { road: Road; d: number; x: number; z: number; dx: number; dz: number }
export interface Poi { type: string; name: string; x: number; z: number; /** where to stand to use it: always outside */ door: { x: number; z: number } | null }
interface Seg { ax: number; az: number; bx: number; bz: number; road: Road }
interface Tile { key: string; x: number; z: number; group: T.Group; trees: { near: T.Object3D; far: T.Object3D; x: number; z: number }[]; data: TileMesh; colliders: RAPIER.Collider[] | null }
/** post-like things: only the ones near the player are drawn, from one shared list */
interface Posts { meshes: T.InstancedMesh[]; at: (t: TileMesh) => Float32Array; r: number; max: number; hit: number }

/** The whole of Andijan, loaded in 400 m tiles around the player. */
export class City {
  readonly group = new T.Group(); readonly roads: Road[]; readonly nodes: { x: number; z: number; out: Road[] }[]; readonly places: { name: string; x: number; z: number }[]; readonly pois: Poi[];
  readonly bounds: { x0: number; z0: number; x1: number; z1: number }; readonly spawn: { x: number; z: number; dx: number; dz: number }; readonly junctions: { x: number; z: number; r: number; cls: number; sig: number }[]; readonly signals: { x: number; z: number }[]; readonly train: number[];
  readonly tiles = new Map<string, Tile>(); readonly tileSize: number; onTile: (t: TileMesh, added: boolean) => void = () => {};
  private segs = new Map<number, Seg[]>(); private known: Set<string>; private asked = new Set<string>(); private failed = new Map<string, number>(); private worker = new Worker(new URL('./cityWorker.ts', import.meta.url), { type: 'module' }); private ready: TileMesh[] = [];
  private glowMats: { m: T.MeshStandardMaterial | T.MeshBasicMaterial; k: number }[] = []; private wallMats: T.MeshStandardMaterial[] = []; private groundMats: T.MeshStandardMaterial[] = []; private wetMats: { m: T.MeshStandardMaterial; r: number; c: T.Color }[] = []; private posts: Posts[] = []; private postAt = new T.Vector3(1e9, 0, 0); private glow!: T.InstancedMesh; private tree!: { trunk: T.BufferGeometry; crown: T.BufferGeometry; far: T.BufferGeometry; leaf: T.Material; bark: T.Material }; private wire = new T.LineBasicMaterial({ color: 0x1c1e20, transparent: true, opacity: 0.75 });
  private R!: typeof RAPIER; private world?: RAPIER.World; private lamps: { x: number; z: number; dx: number; dz: number }[] = [];

  constructor(ix: CityIndex, private hq: boolean, private view: number) {
    const m = (a: number[]) => a.map((v) => v / 10); this.tileSize = ix.tile; this.known = new Set(ix.tiles);
    this.nodes = []; for (let i = 0; i < ix.nodes.length; i += 2) this.nodes.push({ x: ix.nodes[i] / 10, z: ix.nodes[i + 1] / 10, out: [] });
    this.roads = ix.roads.map((r, id) => { const pts = m(r[6]); let len = 0; for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); return { cls: r[0], w: r[1] / 10, name: ix.names[r[2]], one: !!r[3], a: r[4], b: r[5], pts, len, id }; });
    for (const r of this.roads) { this.nodes[r.a].out.push(r); if (r.b !== r.a) this.nodes[r.b].out.push(r); }
    this.places = ix.places.map((p) => ({ name: p[0], x: p[1] / 10, z: p[2] / 10 })); this.pois = ix.pois.map((p) => ({ type: p[0], name: p[1], x: p[2] / 10, z: p[3] / 10, door: p[4] === undefined ? null : { x: p[4] / 10, z: p[5]! / 10 } })); this.train = m(ix.train);
    const b = m(ix.bounds); this.bounds = { x0: b[0], z0: b[1], x1: b[2], z1: b[3] }; this.spawn = { x: ix.spawn[0] / 10, z: ix.spawn[1] / 10, dx: ix.spawn[2], dz: ix.spawn[3] };
    this.junctions = ix.junctions.map((j) => ({ x: j[0] / 10, z: j[1] / 10, r: j[2] / 10, cls: j[3], sig: j[4] })); this.signals = ix.signals.map((s) => ({ x: s[0] / 10, z: s[1] / 10 }));
    for (const road of this.roads) for (let i = 2; i < road.pts.length; i += 2) {
      const s: Seg = { ax: road.pts[i - 2], az: road.pts[i - 1], bx: road.pts[i], bz: road.pts[i + 1], road };
      for (let x = Math.floor((Math.min(s.ax, s.bx) - 20) / 40); x <= Math.floor((Math.max(s.ax, s.bx) + 20) / 40); x++) for (let z = Math.floor((Math.min(s.az, s.bz) - 20) / 40); z <= Math.floor((Math.max(s.az, s.bz) + 20) / 40); z++) { const k = x * 10007 + z; const a = this.segs.get(k); if (a) a.push(s); else this.segs.set(k, [s]); }
    }
    this.worker.postMessage({ base: new URL('./city/', location.href).href, hq });
    this.worker.onmessage = (e: MessageEvent<TileMesh & { error?: string }>) => { const t = e.data; this.asked.delete(t.key); if (t.error) { const n = (this.failed.get(t.key) ?? 0) + 1; this.failed.set(t.key, n); console.warn(t.error); if (n > 3) this.known.delete(t.key); } else this.ready.push(t); };
    this.materials(); this.group.add(this.earth()); this.buildTrees(); this.buildPosts(); if (hq) for (let i = 0; i < 4; i++) { const l = new T.PointLight(0xffb978, 0, 24, 1.6); this.pool.push(l); this.group.add(l); } // before anything is drawn: a new light later would rebuild every shader
  }

  /** nearest road to a point (within ~20 m unless `far`) */
  nearest(x: number, z: number, maxCls = 4, far = false, test0?: (r: Road) => boolean): Near | null {
    let best: Near | null = null;
    const test = (s: Seg) => {
      if (s.road.cls > maxCls || (test0 && !test0(s.road))) return; const dx = s.bx - s.ax, dz = s.bz - s.az, l = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l));
      const px = s.ax + dx * t, pz = s.az + dz * t, d = Math.hypot(px - x, pz - z); if (!best || d < best.d) { const q = Math.sqrt(l); best = { road: s.road, d, x: px, z: pz, dx: dx / q, dz: dz / q }; }
    };
    const cx = Math.floor(x / 40), cz = Math.floor(z / 40); for (const s of this.segs.get(cx * 10007 + cz) || []) test(s);
    if (!best && far) for (let r = 1; r < 60 && !(best && (best as Near).d < (r - 1) * 40); r++) for (let i = -r; i <= r; i++) for (let k = -r; k <= r; k++) if (Math.max(Math.abs(i), Math.abs(k)) === r) for (const s of this.segs.get((cx + i) * 10007 + cz + k) || []) test(s);
    return best;
  }
  onRoad(x: number, z: number) { for (const s of this.segs.get(Math.floor(x / 40) * 10007 + Math.floor(z / 40)) || []) { const dx = s.bx - s.ax, dz = s.bz - s.az, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l)); if (Math.hypot(s.ax + dx * t - x, s.az + dz * t - z) < s.road.w / 2 + 0.3) return true; } return false; }

  // ------------------------------------------------------------------ loading tiles
  /** is this point inside a house? Knows only the loaded tiles, which is enough near the player */
  inside(x: number, z: number) {
    const s = this.tileSize; let turns = 0; // walls run one way round, courtyards the other, so houses that overlap still count
    for (const t of this.tiles.values()) { if (Math.abs(t.x - x) > s * 0.5 + 200 || Math.abs(t.z - z) > s * 0.5 + 200) continue; for (const r of t.data.rings) { if (Math.abs(r[0] - x) > 400 || Math.abs(r[1] - z) > 400) continue; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const a = r[j + 1] > z, b = r[i + 1] > z; if (a !== b && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) turns += b ? 1 : -1; } } }
    return turns !== 0;
  }
  /** the nearest place on a public street where a person can stand */
  pavement(x: number, z: number) { const n = this.nearest(x, z, 3, true)!, s = (x - n.x) * -n.dz + (z - n.z) * n.dx < 0 ? -1 : 1; for (const o of [n.road.w / 2 + 0.9, n.road.w / 2 - 0.4]) for (const k of [s, -s]) { const p = { x: n.x - n.dz * o * k, z: n.z + n.dx * o * k }; if (![[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].some(([a, b]) => this.inside(p.x + a, p.z + b))) return p; } return { x: n.x, z: n.z }; }
  private want(p: { x: number; z: number }, r: number) { const s = this.tileSize, out: { key: string; d: number }[] = []; for (let i = Math.floor((p.x - r) / s); i <= Math.floor((p.x + r) / s); i++) for (let k = Math.floor((p.z - r) / s); k <= Math.floor((p.z + r) / s); k++) { const key = `${i}_${k}`, d = Math.hypot(Math.max(0, Math.abs((i + 0.5) * s - p.x) - s / 2), Math.max(0, Math.abs((k + 0.5) * s - p.z) - s / 2)); if (d < r && this.known.has(key)) out.push({ key, d }); } return out.sort((a, b) => a.d - b.d); }
  /** call every frame: asks for tiles ahead, adds finished ones, drops far ones */
  stream(p: { x: number; z: number }, budget = 1) {
    if (this.asked.size < 4) for (const w of this.want(p, this.view + 60)) { if (this.tiles.has(w.key) || this.asked.has(w.key) || this.ready.some((r) => r.key === w.key)) continue; this.asked.add(w.key); this.worker.postMessage({ key: w.key }); if (this.asked.size >= 4) break; }
    for (let i = 0; i < budget && this.ready.length; i++) this.addTile(this.ready.shift()!);
    const s = this.tileSize; for (const t of this.tiles.values()) { const d = Math.hypot(Math.max(0, Math.abs(t.x - p.x) - s / 2), Math.max(0, Math.abs(t.z - p.z) - s / 2)); if (d > this.view + 420) this.dropTile(t); else if (d < 260 && !t.colliders) this.solid(t); else if (d > 520 && t.colliders) this.soft(t); }
  }
  /** true when everything within r metres is there */
  loaded(p: { x: number; z: number }, r: number) { return this.want(p, r).every((w) => this.tiles.has(w.key)); }
  async preload(p: { x: number; z: number }, r: number, progress: (f: number) => void) { const all = this.want(p, r); for (;;) { this.stream(p, 3); const n = all.filter((w) => this.tiles.has(w.key) || !this.known.has(w.key)).length; progress(n / Math.max(1, all.length)); if (n === all.length) return; await new Promise((r2) => setTimeout(r2, 12)); } }
  usePhysics(R: typeof RAPIER, world: RAPIER.World) {
    this.R = R; this.world = world; const { x0, x1, z0, z1 } = this.bounds, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hx = (x1 - x0) / 2, hz = (z1 - z0) / 2; world.createCollider(R.ColliderDesc.cuboid(9000, 5, 9000).setTranslation(0, -5, 0));
    for (const [x, z, a, c] of [[x0 - 2, cz, 2, hz], [x1 + 2, cz, 2, hz], [cx, z0 - 2, hx, 2], [cx, z1 + 2, hx, 2]]) world.createCollider(R.ColliderDesc.cuboid(a, 20, c).setTranslation(x, 0, z));
  }
  /** solid walls, tree trunks and posts near the player */
  private solid(t: Tile) {
    if (!this.world) return; const R = this.R, w = this.world, d = t.data, c: RAPIER.Collider[] = (t.colliders = []); if (d.hard.i.length) c.push(w.createCollider(R.ColliderDesc.trimesh(d.hard.v, d.hard.i).setFriction(0.35)));
    const post = (a: Float32Array, step: number, r: number, h: number) => { for (let i = 0; i < a.length; i += step) c.push(w.createCollider(R.ColliderDesc.cylinder(h, r).setTranslation(a[i], h, a[i + 1]))); }; post(d.trees, 2, 0.15, 1.5); post(d.lamps, 4, 0.09, 2); post(d.poles, 4, 0.13, 2); for (let i = 0; i < d.towers.length; i += 4) c.push(w.createCollider(R.ColliderDesc.cuboid(1.6, 3, 1.6).setTranslation(d.towers[i], 3, d.towers[i + 1])));
  }
  private soft(t: Tile) { for (const c of t.colliders!) this.world!.removeCollider(c, false); t.colliders = null; }

  private addTile(d: TileMesh) {
    if (this.tiles.has(d.key)) return; const group = new T.Group();
    d.ground.forEach((g, i) => { if (g) group.add(this.flat(g, i)); }); d.walls.forEach((g, i) => { if (!g) return; const m = new T.Mesh(solidGeo(g), this.wallMats[i]); m.castShadow = m.receiveShadow = true; group.add(m); });
    if (d.wires.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(d.wires, 3)); group.add(new T.LineSegments(g, this.wire)); }
    const t: Tile = { key: d.key, x: d.x, z: d.z, group, trees: [], data: d, colliders: null }; this.plant(t); group.traverse((o) => { o.matrixAutoUpdate = false; }); this.group.add(group); this.tiles.set(d.key, t); this.postAt.x = 1e9; this.onTile(d, true);
  }
  private dropTile(t: Tile) { if (t.colliders) this.soft(t); this.group.remove(t.group); t.group.traverse((o) => { const m = o as T.InstancedMesh; if (m.isInstancedMesh) m.dispose(); else if (m.geometry) m.geometry.dispose(); }); this.tiles.delete(t.key); this.onTile(t.data, false); }
  private flat(d: FlatData, layer: number) {
    const g = new T.BufferGeometry(), n = d.pos.length / 2, pos = new Float32Array(n * 3), nr = new Int8Array(n * 4), uv = new Float32Array(n * 2), tile = TILES[layer]; for (let i = 0; i < n; i++) { const x = d.pos[i * 2], z = d.pos[i * 2 + 1]; pos[i * 3] = x; pos[i * 3 + 2] = z; nr[i * 4 + 1] = 127; uv[i * 2] = x / tile; uv[i * 2 + 1] = z / tile; }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nr, 4, true)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(new T.BufferAttribute(n < 65536 ? new Uint16Array(d.idx) : d.idx, 1)); const m = new T.Mesh(g, this.groundMats[layer]); m.renderOrder = -40 + layer; m.receiveShadow = true; return m;
  }

  // ------------------------------------------------------------------ looks
  /** The city is flat, so ground layers are simply painted in order: no flicker between overlapping surfaces. */
  private materials() {
    const std = (map: T.Texture | null, color = 0xffffff, roughness = 0.95, k = 1) => { const m = new T.MeshStandardMaterial({ map, color, roughness, depthTest: false, depthWrite: false, side: T.DoubleSide }); m.color.multiplyScalar(k); this.wetMats.push({ m, r: roughness, c: m.color.clone() }); return m; };
    const asphalt = X.asphalt(), wet = X.puddles(), road = std(asphalt, 0xffffff, 0.86), service = std(asphalt, 0xc9c0b2), walk = std(X.paving()); for (const m of [road, service, walk]) { m.roughnessMap = wet; m.onBeforeCompile = (sh) => { sh.uniforms.uWet = this.wetness; sh.fragmentShader = 'uniform float uWet;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', T.ShaderChunk.roughnessmap_fragment.replace('texelRoughness.g;', 'mix(1., texelRoughness.g, uWet * uWet);')); }; }
    const water = new T.MeshStandardMaterial({ color: 0x3b5a58, roughness: 0.08, metalness: 0.1, depthTest: false, depthWrite: false, side: T.DoubleSide }), steel = std(null, 0x8f9498, 0.35); steel.metalness = 0.8;
    this.groundMats = [std(X.grass(), 0xffffff, 0.95, 1.7), std(X.dirt(), 0x9fb08a), water, std(X.gravel()), service, walk, std(null, 0xcfccc4, 0.9), road, std(null, 0xd8d8d2, 0.7), steel];
    const fac = (f: X.Facade, k: number) => { const m = new T.MeshStandardMaterial({ map: f.map, emissiveMap: f.emissive, emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: f.rough, roughness: 1, vertexColors: true }); if (this.hq) { m.bumpMap = f.bump; m.bumpScale = 3; } this.glowMats.push({ m, k }); return m; };
    this.wallMats = [fac(X.houseFacade(), 0.9), fac(X.apartmentFacade(), 0.85), fac(X.officeFacade(), 0.8), fac(X.shopFacade(), 1.1), new T.MeshStandardMaterial({ map: X.metalRoof(), roughness: 0.55, metalness: 0.25, vertexColors: true, side: T.DoubleSide }), new T.MeshStandardMaterial({ roughness: 0.8, vertexColors: true })];
  }
  private earth() {
    const g = new T.PlaneGeometry(24000, 24000); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, g.attributes.position.getX(i) / 18, g.attributes.position.getZ(i) / 18);
    const m = new T.MeshStandardMaterial({ map: X.dirt(), roughness: 0.95, depthTest: false, depthWrite: false }); this.wetMats.push({ m, r: 0.95, c: m.color.clone() }); const o = new T.Mesh(g, m); o.renderOrder = -50; o.receiveShadow = true; o.frustumCulled = false; return o;
  }
  /** rain: streets get darker and start to shine */
  private wetness = { value: 0 };
  setWet(w: number) { if (Math.abs(w - this.wetness.value) < 0.002 && w > 0) return; this.wetness.value = w; for (const { m, r, c } of this.wetMats) { m.roughness = r * (1 - 0.72 * w); m.color.copy(c).multiplyScalar(1 - 0.42 * w); } }

  private buildTrees() {
    let s = 99; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    const trunk = new T.CylinderGeometry(0.1, 0.17, 3.2, 7, 12); trunk.translate(0, 1.6, 0); const tc: number[] = []; for (let i = 0; i < trunk.attributes.position.count; i++) tc.push(...(trunk.attributes.position.getY(i) < 1.1 ? [0.82, 0.81, 0.78] : [0.2, 0.15, 0.1])); trunk.setAttribute('color', new T.Float32BufferAttribute(tc, 3)); // trunks whitewashed with lime, as in Uzbekistan
    const crown = (cards: number, size: number) => {
      const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i < cards; i++) {
        const y = 1 - (2 * (i + 0.5)) / cards, a = i * 2.39996, q = Math.sqrt(1 - y * y), k = 0.55 + 0.5 * ((i * 7) % 5) / 4, c = new T.Vector3(Math.cos(a) * q * 1.55 * k, 4.7 + y * 1.75 * k, Math.sin(a) * q * 1.55 * k), u = new T.Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.6, rnd() - 0.5).normalize(), v = new T.Vector3(rnd() - 0.5, rnd() + 0.4, rnd() - 0.5).cross(u).normalize(), b = pos.length / 3;
        for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = c.clone().addScaledVector(u, su * size).addScaledVector(v, sv * size); pos.push(p.x, p.y, p.z); const n = p.clone().sub(new T.Vector3(0, 4.1, 0)).normalize(); nrm.push(n.x, n.y, n.z); uv.push((su + 1) / 2, (sv + 1) / 2); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
    };
    const leaf = new T.MeshStandardMaterial({ map: X.leaves(), alphaTest: 0.45, side: T.DoubleSide, roughness: 1, envMapIntensity: 0.55 }), wind = this.wind;
    // light every card by its crown normal on both sides, so trees look round instead of like flat cards; and let the wind move them
    leaf.onBeforeCompile = (sh) => { sh.uniforms.uWind = wind; sh.vertexShader = 'uniform vec2 uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n { float ph = instanceMatrix[3].x * .21 + instanceMatrix[3].z * .17; float k = uWind.y * (.03 + .02 * position.y); transformed.x += (sin(uWind.x * 1.3 + ph) + .5 * sin(uWind.x * 3.1 + ph + position.y * 1.7)) * k; transformed.z += cos(uWind.x * 1.1 + ph + position.x) * k * .7; }'); sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', '{ vec3 fn = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))); diffuseColor.a *= smoothstep(.12, .42, abs(dot(fn, normalize(vViewPosition)))); } // a card seen from its edge would be a thin streak\n#include <alphatest_fragment>').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(normalize(vNormal) + .35 * normalize(vViewPosition));').replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, outgoingLight * vec3(.86, 1., .62), .55);\n#include <opaque_fragment>'); };
    this.tree = { trunk, crown: crown(this.hq ? 64 : 18, this.hq ? 0.8 : 1.25), far: crown(7, 1.75), leaf, bark: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }) };
  }
  /** x = time, y = strength */
  readonly wind = { value: new T.Vector2(0, 0.5) };
  private plant(t: Tile) {
    const a = t.data.trees, cells = new Map<number, number[]>(); for (let i = 0; i < a.length; i += 2) { const k = Math.floor(a[i] / 200) * 1009 + Math.floor(a[i + 1] / 200); (cells.get(k) || cells.set(k, []).get(k)!).push(a[i], a[i + 1]); }
    const M = new T.Matrix4(), Q = new T.Quaternion(), S = new T.Vector3(), P = new T.Vector3(), up = new T.Vector3(0, 1, 0), C = new T.Color(); const rnd = (x: number) => { const v = Math.sin(x) * 43758.5453; return v - Math.floor(v); };
    for (const g of cells.values()) {
      const n = g.length / 2, tr = this.tree, k1 = new T.InstancedMesh(tr.trunk, tr.bark, n), k2 = new T.InstancedMesh(tr.crown, tr.leaf, n), k3 = new T.InstancedMesh(tr.far, tr.leaf, n);
      for (let i = 0; i < n; i++) { const x = g[i * 2], z = g[i * 2 + 1], r1 = rnd(x * 1.31 + z * 2.17), r2 = rnd(x * 3.7 + z), poplar = r2 < 0.18, k = 0.8 + r1 * 0.75; S.set(poplar ? k * 0.55 : k, poplar ? k * 1.7 : k, poplar ? k * 0.55 : k); M.compose(P.set(x, 0, z), Q.setFromAxisAngle(up, r1 * 40), S); k1.setMatrixAt(i, M); k2.setMatrixAt(i, M); C.setHSL(0.21 + r2 * 0.09, 0.36, 0.36 + r1 * 0.16); k2.setColorAt(i, C); }
      k3.instanceMatrix = k2.instanceMatrix; k3.instanceColor = k2.instanceColor; k1.castShadow = k2.castShadow = k2.receiveShadow = true; for (const m of [k1, k2, k3]) m.computeBoundingSphere(); const near = new T.Group(); near.add(k1, k2); t.group.add(near, k3); t.trees.push({ near, far: k3, x: k2.boundingSphere!.center.x, z: k2.boundingSphere!.center.z });
    }
  }
  private buildPosts() {
    const steel = new T.MeshStandardMaterial({ color: 0x7c8286, roughness: 0.5, metalness: 0.6 }), concrete = new T.MeshStandardMaterial({ color: 0xa9a69e, roughness: 0.9 }), merge = (gs: T.BufferGeometry[]) => { const o = new T.BufferGeometry(), P: number[] = [], N: number[] = [], I: number[] = []; for (const g of gs) { const b = P.length / 3; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); for (const i of g.index!.array) I.push(b + i); } o.setAttribute('position', new T.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new T.Float32BufferAttribute(N, 3)); o.setIndex(I); return o; };
    const pole = new T.CylinderGeometry(0.05, 0.09, 7.6, 7); pole.translate(0, 3.8, 0); const arm = new T.CylinderGeometry(0.035, 0.035, 1.7, 5); arm.rotateZ(Math.PI / 2 - 0.12); arm.translate(0.82, 7.65, 0); const head = new T.BoxGeometry(0.62, 0.09, 0.24); head.translate(1.75, 7.72, 0);
    const hm = new T.MeshStandardMaterial({ color: 0xbfc4c6, emissive: 0xffc987, emissiveIntensity: 0 }); this.glowMats.push({ m: hm, k: 7 }); const gm = new T.MeshBasicMaterial({ map: X.glow(), color: 0, blending: T.AdditiveBlending, fog: true, depthTest: false, depthWrite: false }); this.glowMats.push({ m: gm, k: 0.42 });
    const disc = new T.PlaneGeometry(27, 27); disc.rotateX(-Math.PI / 2); disc.translate(2.2, 0, 0); const mk = (g: T.BufferGeometry, m: T.Material, n: number, shadow = false) => { const o = new T.InstancedMesh(g, m, n); o.count = 0; o.frustumCulled = false; o.castShadow = shadow; this.group.add(o); return o; };
    const n = this.hq ? 1400 : 420; this.glow = mk(disc, gm, n); this.glow.renderOrder = -20; this.posts.push({ meshes: [mk(merge([pole, arm]), steel, n, true), mk(head, hm, n), this.glow], at: (t) => t.lamps, r: this.hq ? 700 : 380, max: n, hit: 0 });
    const ep = new T.CylinderGeometry(0.09, 0.14, 8, 6); ep.translate(0, 4, 0); const cross = new T.BoxGeometry(0.08, 0.1, 1.5); cross.translate(0, 7.4, 0); this.posts.push({ meshes: [mk(merge([ep, cross]), concrete, n, true)], at: (t) => t.poles, r: this.hq ? 420 : 240, max: n, hit: 0 });
    const legs: T.BufferGeometry[] = []; for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const l = new T.CylinderGeometry(0.07, 0.12, 27, 4); l.applyMatrix4(new T.Matrix4().makeShear(0, 0, -x * 0.055, 0, 0, 0)); const p = l.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 13.5, k = 1.7 - y * 0.052; p.setXYZ(i, p.getX(i) + x * k, y, p.getZ(i) + z * k); } legs.push(l); }
    for (let i = 0; i < 9; i++) { const y = 2 + i * 2.7, w = (1.7 - y * 0.052) * 2; for (const a of [0, 1]) for (const s of [1, -1]) { const b = new T.BoxGeometry(a ? 0.06 : w * 1.3, 0.06, a ? w * 1.3 : 0.06); if (a) b.rotateX(0.6 * s); else b.rotateZ(0.6 * s); b.translate(a ? (s * w) / 2 : 0, y, a ? 0 : (s * w) / 2); legs.push(b); } } for (const [y, w] of [[17, 7.4], [21, 5.8]]) { const b = new T.BoxGeometry(0.35, 0.25, w); b.translate(0, y, 0); legs.push(b); }
    this.posts.push({ meshes: [mk(merge(legs), steel, 160, true)], at: (t) => t.towers, r: 1400, max: 160, hit: 0 });
  }
  private updatePosts(p: T.Vector3) {
    if (Math.hypot(p.x - this.postAt.x, p.z - this.postAt.z) < 40) return; this.postAt.copy(p); const M = new T.Matrix4();
    this.posts.forEach((q, qi) => { let n = 0; if (!qi) this.lamps.length = 0; for (const t of this.tiles.values()) { if (Math.hypot(t.x - p.x, t.z - p.z) > q.r + 300) continue; const a = q.at(t.data); for (let i = 0; i < a.length && n < q.max; i += 4) { if (Math.hypot(a[i] - p.x, a[i + 1] - p.z) > q.r) continue; M.makeRotationY(-Math.atan2(a[i + 3], a[i + 2])); M.setPosition(a[i], 0, a[i + 1]); for (const m of q.meshes) m.setMatrixAt(n, M); n++; if (!qi) this.lamps.push({ x: a[i], z: a[i + 1], dx: a[i + 2], dz: a[i + 3] }); } } for (const m of q.meshes) { m.count = n; m.instanceMatrix.needsUpdate = true; } });
  }

  private pool: T.PointLight[] = [];
  /** a few real lights that hop to the nearest street lamps, so the car and trees are lit as you pass */
  lampLights(p: T.Vector3, night: number) {
    if (!this.hq) return;
    if (night < 0.1) { for (const l of this.pool) l.intensity = 0; return; } const best: { d: number; l: City['lamps'][0] }[] = [];
    for (const l of this.lamps) { const d = Math.hypot(l.x + l.dx * 1.75 - p.x, l.z + l.dz * 1.75 - p.z); if (d < 42) best.push({ d, l }); } best.sort((a, b) => a.d - b.d);
    this.pool.forEach((o, i) => { const b = best[i]; o.intensity = b ? 95 * night * Math.min(1, (42 - b.d) / 14) : 0; if (b) o.position.set(b.l.x + b.l.dx * 1.75, 7.4, b.l.z + b.l.dz * 1.75); });
  }
  setNight(n: number) { for (const { m, k } of this.glowMats) if (m instanceof T.MeshStandardMaterial) m.emissiveIntensity = k * n; else m.color.set(0xffb978).multiplyScalar(k * n * n); this.glow.visible = n > 0.1; }
  cull(p: T.Vector3) {
    this.updatePosts(p); const near = this.hq ? 330 : 190, far = this.hq ? 900 : 380;
    for (const t of this.tiles.values()) { const d = Math.hypot(t.x - p.x, t.z - p.z); t.group.visible = d < this.view + 290; if (t.group.visible) for (const q of t.trees) { const e = Math.hypot(q.x - p.x, q.z - p.z); q.near.visible = e < near; q.far.visible = e >= near && e < far; } }
  }
}
/** metres covered by one texture, per ground layer */
const TILES = LAYERS.map((l) => ({ park: 5, pitch: 9, water: 10, ballast: 3, service: 9, walk: 3.2, curb: 1, road: 9, paint: 1, steel: 1 })[l]);
function solidGeo(d: GeoData) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(d.pos, 3)); g.setAttribute('normal', new T.BufferAttribute(d.nrm, 3, true)); g.setAttribute('uv', new T.BufferAttribute(d.uv, 2)); g.setAttribute('color', new T.BufferAttribute(d.col, 3, true)); g.setIndex(new T.BufferAttribute(d.idx, 1)); g.computeBoundingSphere(); return g; }
