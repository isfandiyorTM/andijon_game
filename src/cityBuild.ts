import { ShapeUtils, Vector2, CylinderGeometry, SphereGeometry, Color, type BufferGeometry } from 'three';

/** Everything that turns map data into triangles. Runs in a background worker, so driving stays smooth while new streets appear. */
export interface CityIndex {
  attribution: string; tile: number; tiles: string[]; bounds: number[]; names: string[]; nodes: number[];
  roads: [number, number, number, number, number, number, number[]][]; junctions: number[][]; signals: number[][];
  places: [string, number, number][]; pois: [string, string, number, number, number?, number?][]; rails: number[][]; train: number[]; spawn: number[];
}
export interface TileData { b: [number, number, number, number, ...number[][]][]; a: [number, number[]][]; t: number[]; l: number[][]; p: number[][]; w: number[][]; r: number[][] }
export interface GeoData { pos: Float32Array; nrm: Int8Array; uv: Float32Array; col: Uint8Array; idx: Uint32Array }
export interface FlatData { pos: Float32Array; idx: Uint32Array }
export interface TileMesh {
  key: string; x: number; z: number; walls: (GeoData | null)[]; ground: (FlatData | null)[]; hard: { v: Float32Array; i: Uint32Array };
  rings: number[][]; trees: Float32Array; lamps: Float32Array; parks: Float32Array; poles: Float32Array; towers: Float32Array; wires: Float32Array;
}
/** ground layers, painted in this order */
export const LAYERS = ['park', 'pitch', 'water', 'ballast', 'service', 'walk', 'curb', 'road', 'paint', 'steel'] as const;

class Geo {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  quad(p: number[], n: number[], uv: number[], c: number[]) { const b = this.pos.length / 3; this.pos.push(...p); this.uv.push(...uv); for (let i = 0; i < 4; i++) { this.nrm.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]); } this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  tri(p: number[], n: number[], uv: number[], c: number[]) { const b = this.pos.length / 3; this.pos.push(...p); this.uv.push(...uv); for (let i = 0; i < 3; i++) { this.nrm.push(n[0], n[1], n[2]); this.col.push(c[0], c[1], c[2]); } this.idx.push(b, b + 1, b + 2); }
  add(src: BufferGeometry, x: number, y: number, z: number, col: number[]) { const b = this.pos.length / 3, p = src.attributes.position, n = src.attributes.normal; for (let i = 0; i < p.count; i++) { this.pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); this.nrm.push(n.getX(i), n.getY(i), n.getZ(i)); this.uv.push(0, 0); this.col.push(col[0], col[1], col[2]); } for (const i of src.index!.array) this.idx.push(b + i); }
  /** axis box turned to direction u */
  box(x: number, y: number, z: number, ux: number, uz: number, l: number, h: number, w: number, c: number[]) {
    const P = (a: number, b: number, d: number) => [x + ux * a * l - uz * d * w, y + b * h, z + uz * a * l + ux * d * w], N = (a: number, b: number, d: number) => [ux * a - uz * d, b, uz * a + ux * d], f = (q: number[][], n: number[]) => this.quad(q.flat(), n, [0, 0, 1, 0, 1, 1, 0, 1], c), k = 0.5;
    f([P(-k, 0, k), P(k, 0, k), P(k, 1, k), P(-k, 1, k)], N(0, 0, 1)); f([P(k, 0, -k), P(-k, 0, -k), P(-k, 1, -k), P(k, 1, -k)], N(0, 0, -1)); f([P(k, 0, k), P(k, 0, -k), P(k, 1, -k), P(k, 1, k)], N(1, 0, 0)); f([P(-k, 0, -k), P(-k, 0, k), P(-k, 1, k), P(-k, 1, -k)], N(-1, 0, 0)); f([P(-k, 1, k), P(k, 1, k), P(k, 1, -k), P(-k, 1, -k)], [0, 1, 0]);
  }
  done(): GeoData | null { return this.idx.length ? { pos: new Float32Array(this.pos), nrm: new Int8Array(this.nrm.map((v) => Math.round(v * 127))), uv: new Float32Array(this.uv), col: new Uint8Array(this.col.map((v) => Math.round(v * 255))), idx: new Uint32Array(this.idx) } : null; }
}
/** flat things on the ground */
class Flat {
  pos: number[] = []; idx: number[] = [];
  disc(x: number, z: number, r: number, n = 14) { const b = this.pos.length / 2; this.pos.push(x, z); for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; this.pos.push(x + Math.cos(a) * r, z + Math.sin(a) * r); this.idx.push(b, b + 1 + ((i + 1) % n), b + 1 + i); } }
  /** strip centred at x,z along direction d */
  bar(x: number, z: number, dx: number, dz: number, len: number, w: number) { const b = this.pos.length / 2, l = len / 2, h = w / 2; this.pos.push(x - dx * l - dz * h, z - dz * l + dx * h, x + dx * l - dz * h, z + dz * l + dx * h, x + dx * l + dz * h, z + dz * l - dx * h, x - dx * l + dz * h, z - dz * l - dx * h); this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  /** one stretch of street with mitred ends */
  piece(e: Edge, i: number, half: number, off = 0) { const p = e.pts, m = e.mit, b = this.pos.length / 2, q = i * 2; for (const k of [q, q + 2]) this.pos.push(p[k] + m[k] * (off + half), p[k + 1] + m[k + 1] * (off + half), p[k] + m[k] * (off - half), p[k + 1] + m[k + 1] * (off - half)); this.idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  poly(r: number[]) { const v: Vector2[] = []; for (let i = 0; i < r.length; i += 2) v.push(new Vector2(r[i], r[i + 1])); const b = this.pos.length / 2; for (const p of v) this.pos.push(p.x, p.y); for (const t of ShapeUtils.triangulateShape(v, [])) this.idx.push(b + t[0], b + t[1], b + t[2]); }
  done(): FlatData | null { return this.idx.length ? { pos: new Float32Array(this.pos), idx: new Uint32Array(this.idx) } : null; }
}
interface Edge { cls: number; w: number; one: boolean; pts: number[]; mit: number[]; seed: number; len: number }
interface Junction { x: number; z: number; r: number; cls: number }
const lin = (hex: number, k = 1): number[] => { const c = new Color(hex); return [c.r * k, c.g * k, c.b * k].map((v) => Math.min(1, v)); };
const WALLS = [0xffffff, 0xf6ead2, 0xf1dfc0, 0xe4ecec, 0xefd9c6, 0xe8e4d4, 0xf9f2e4, 0xdde6d8, 0xf3e2b8, 0xe9cfae, 0xd9e4ea, 0xf7efe6].map((c) => lin(c));
const ROOFS = [0x9b9a96, 0x84888a, 0x7b4a3a, 0x4f6d5a, 0x51708e, 0x8d6b52, 0xa7a49c, 0x6d3f35, 0x8f9294, 0x7f8f97, 0x925140, 0xb0aca2].map((c) => lin(c));
const GAS = lin(0xd9a520), CONCRETE = lin(0xa8a59d), STEEL = lin(0x8b9196);
const hash = (n: number) => { let h = (n ^ 0x9e3779b9) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

export class Builder {
  private edges: Edge[]; private byTile = new Map<string, number[]>(); private jTile = new Map<string, Junction[]>(); private eTile = new Map<string, [Edge, number][]>(); private jGrid = new Map<number, Junction[]>(); private railTile = new Map<string, number[][]>(); private T: number; private sGrid = new Map<number, [Edge, number][]>();
  constructor(ix: CityIndex, private hq: boolean) {
    this.T = ix.tile; const key = (x: number, z: number) => `${Math.floor(x / this.T)}_${Math.floor(z / this.T)}`, put = <V>(m: Map<string, V[]>, k: string, v: V) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
    this.edges = ix.roads.map((r, n) => {
      const pts = r[6].map((v) => v / 10), mit: number[] = [], c = pts.length / 2; let len = 0;
      for (let i = 0; i < c; i++) {
        const a = Math.max(0, i - 1), b = Math.min(c - 1, i + 1); let d1x = pts[i * 2] - pts[a * 2], d1z = pts[i * 2 + 1] - pts[a * 2 + 1], d2x = pts[b * 2] - pts[i * 2], d2z = pts[b * 2 + 1] - pts[i * 2 + 1]; const l1 = Math.hypot(d1x, d1z) || 1, l2 = Math.hypot(d2x, d2z) || 1; d1x /= l1; d1z /= l1; d2x /= l2; d2z /= l2; if (i) len += l1;
        if (i === 0) { d1x = d2x; d1z = d2z; } if (i === c - 1) { d2x = d1x; d2z = d1z; } let tx = d1x + d2x, tz = d1z + d2z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl; const k = Math.min(1.8, 1 / Math.max(0.3, tx * d1x + tz * d1z)); mit.push(-tz * k, tx * k);
      }
      const e: Edge = { cls: r[0], w: r[1] / 10, one: !!r[3], pts, mit, seed: hash(n), len };
      for (let i = 0; i < c - 1; i++) { const k = key((pts[i * 2] + pts[i * 2 + 2]) / 2, (pts[i * 2 + 1] + pts[i * 2 + 3]) / 2); let l = this.byTile.get(k); if (!l) this.byTile.set(k, (l = [])); l.push(n, i); const x0 = Math.min(pts[i * 2], pts[i * 2 + 2]) - 14, x1 = Math.max(pts[i * 2], pts[i * 2 + 2]) + 14, z0 = Math.min(pts[i * 2 + 1], pts[i * 2 + 3]) - 14, z1 = Math.max(pts[i * 2 + 1], pts[i * 2 + 3]) + 14; for (let x = Math.floor(x0 / 40); x <= Math.floor(x1 / 40); x++) for (let z = Math.floor(z0 / 40); z <= Math.floor(z1 / 40); z++) { const g = x * 10007 + z, a = this.sGrid.get(g); if (a) a.push([e, i]); else this.sGrid.set(g, [[e, i]]); } } put(this.eTile, key(pts[0], pts[1]), [e, 0]); put(this.eTile, key(pts[c * 2 - 2], pts[c * 2 - 1]), [e, 1]); return e;
    });
    for (const j of ix.junctions) { const q = { x: j[0] / 10, z: j[1] / 10, r: j[2] / 10, cls: j[3] }; put(this.jTile, key(q.x, q.z), q); for (let x = Math.floor((q.x - 25) / 50); x <= Math.floor((q.x + 25) / 50); x++) for (let z = Math.floor((q.z - 25) / 50); z <= Math.floor((q.z + 25) / 50); z++) { const k = x * 10007 + z; (this.jGrid.get(k) || this.jGrid.set(k, []).get(k)!).push(q); } }
    for (const r of ix.rails) for (let i = 2; i < r.length; i += 2) put(this.railTile, key((r[i] + r[i - 2]) / 20, (r[i + 1] + r[i - 1]) / 20), [r[i - 2] / 10, r[i - 1] / 10, r[i] / 10, r[i + 1] / 10]);
  }

  /** metres from the edge of the nearest street; below 0 = on the street */
  private roadGap(x: number, z: number) { let d = 99; for (const [e, i] of this.sGrid.get(Math.floor(x / 40) * 10007 + Math.floor(z / 40)) ?? []) { const p = e.pts, ax = p[i * 2], az = p[i * 2 + 1], dx = p[i * 2 + 2] - ax, dz = p[i * 2 + 3] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(ax + dx * t - x, az + dz * t - z) - e.w / 2); } return d; }

  build(key: string, d: TileData): TileMesh {
    const [ix, iz] = key.split('_').map(Number), cx = (ix + 0.5) * this.T, cz = (iz + 0.5) * this.T, segs = this.byTile.get(key) || []; const rings: number[][] = [], walls = Array.from({ length: 6 }, () => new Geo()), g = Object.fromEntries(LAYERS.map((l) => [l, new Flat()])) as Record<(typeof LAYERS)[number], Flat>;
    // --- ground
    for (const [t, r] of d.a) (t < 2 ? g.park : t === 2 ? g.water : t === 4 ? g.service : g.pitch).poly(r.map((v) => v / 10));
    for (const r of d.r) { const [ax, az, bx, bz] = r.map((v) => v / 10), l = Math.hypot(bx - ax, bz - az) || 1; g.water.bar((ax + bx) / 2, (az + bz) / 2, (bx - ax) / l, (bz - az) / l, l + 2, 9); g.water.disc(bx, bz, 4.5); }
    const main: [Edge, number][] = []; for (let k = 0; k < segs.length; k += 2) { const e = this.edges[segs[k]], i = segs[k + 1], h = e.w / 2; if (e.cls === 4) { g.service.piece(e, i, h); continue; } if (e.cls < 3) { g.walk.piece(e, i, h + 2.7); g.curb.piece(e, i, h + 0.28); main.push([e, i]); } g.road.piece(e, i, h); }
    for (const [e, end] of this.eTile.get(key) || []) { const x = e.pts[end ? e.pts.length - 2 : 0], z = e.pts[end ? e.pts.length - 1 : 1], h = e.w / 2; if (e.cls === 4) { g.service.disc(x, z, h, 10); continue; } if (e.cls < 3) { g.walk.disc(x, z, h + 2.7); g.curb.disc(x, z, h + 0.28); } g.road.disc(x, z, h); }
    for (const j of this.jTile.get(key) || []) { if (j.cls < 3) g.curb.disc(j.x, j.z, j.r + 0.28); g.road.disc(j.x, j.z, j.r); }
    for (const [e, i] of main) this.markings(g.paint, e, i);
    for (const [ax, az, bx, bz] of this.railTile.get(key) || []) { const l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l, mx = (ax + bx) / 2, mz = (az + bz) / 2; g.ballast.bar(mx, mz, ux, uz, l + 1, 3.6); for (const s of [0.76, -0.76]) g.steel.bar(mx - uz * s, mz + ux * s, ux, uz, l + 0.1, 0.09); }
    // --- houses
    for (const b of d.b) this.building(b, walls, rings);
    // --- gas pipes, electric poles and wires along the small streets
    const poles: number[] = [], wires: number[] = []; const sag = (a: number[], b: number[], drop: number) => { const n = this.hq ? 6 : 3; let p = a; for (let i = 1; i <= n; i++) { const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; wires.push(...p, ...q); p = q; } };
    for (let k = 0; k < segs.length; k += 2) {
      const e = this.edges[segs[k]], i = segs[k + 1]; if (e.cls !== 3 || e.len < 40) continue; const q = i * 2, ax = e.pts[q], az = e.pts[q + 1], bx = e.pts[q + 2], bz = e.pts[q + 3], l = Math.hypot(bx - ax, bz - az); if (l < 3) continue; const ux = (bx - ax) / l, uz = (bz - az) / l;
      if (e.seed < 0.42) this.gasPipe(walls[5], e, i, ax, az, ux, uz, l, e.seed < 0.21 ? 1 : -1);
      if (e.seed > 0.2) { const s = e.seed < 0.42 ? (e.seed < 0.21 ? -1 : 1) : e.seed < 0.7 ? 1 : -1, o = (e.w / 2 + 0.55) * s; const at = (t: number) => [ax + ux * t - uz * o, az + uz * t + ux * o], n = Math.max(1, Math.round(l / 34)); let last: number[] | null = null; for (let c = 0; c <= n; c++) { const t0 = (l * c) / n, free = [0, 2, -2, 4, -4, 6, -6, 8, -8].map((d2) => t0 + d2).find((t) => t >= 0 && t <= l && this.roadGap(...(at(t) as [number, number])) > 0.4), p = at(free ?? t0); if (free !== undefined && (c < n || i === e.pts.length / 2 - 2)) poles.push(p[0], p[1], ux, uz); /* never in the middle of a side street */ if (last) for (const w of [-0.55, 0, 0.55]) sag([last[0] - uz * w, 7.5, last[1] + ux * w], [p[0] - uz * w, 7.5, p[1] + ux * w], 0.55); last = p; } }
    }
    const towers: number[] = []; for (const w of d.w) { const [ax, az, bx, bz] = w.map((v) => v / 10), l = Math.hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / l, uz = (bz - az) / l; if (this.roadGap(ax, az) > 1.8) towers.push(ax, az, ux, uz); if (l > 12) for (const [o, y] of [[-3.4, 17], [3.4, 17], [-2.6, 21], [2.6, 21], [0, 25.5]]) sag([ax - uz * o, y, az + ux * o], [bx - uz * o, y, bz + ux * o], Math.min(5, l * 0.03)); }
    // --- solid walls for the physics
    const v: number[] = [], n: number[] = []; for (const r of rings) { const b = v.length / 3, c = r.length / 2; for (let i = 0; i < c; i++) { v.push(r[i * 2], -1, r[i * 2 + 1], r[i * 2], 5, r[i * 2 + 1]); const a = b + i * 2, e = b + ((i + 1) % c) * 2; n.push(a, e, e + 1, a, e + 1, a + 1); } }
    const f = (a: number[]) => new Float32Array(a); return { key, x: cx, z: cz, walls: walls.map((w) => w.done()), ground: LAYERS.map((l) => g[l].done()), hard: { v: f(v), i: new Uint32Array(n) }, rings, trees: f(d.t.map((q) => q / 10)), lamps: f(d.l.flatMap((q) => [q[0] / 10, q[1] / 10, q[2], q[3]])), parks: f(d.p.flatMap((q) => [q[0] / 10, q[1] / 10, q[2], q[3]])), poles: f(poles), towers: f(towers), wires: f(wires) };
  }
  private near(x: number, z: number) { return this.jGrid.get(Math.floor(x / 50) * 10007 + Math.floor(z / 50)); }
  /** yellow gas pipe on posts, lifted over every gate, as on most mahalla streets */
  private gasPipe(g: Geo, e: Edge, i: number, ax: number, az: number, ux: number, uz: number, l: number, side: number) {
    const o = (e.w / 2 + 0.75) * side, px = (t: number) => ax + ux * t - uz * o, pz = (t: number) => az + uz * t + ux * o; let t = 0, up = false, n = Math.floor(hash(i * 7 + Math.round(e.seed * 1e6)) * 3);
    while (t < l - 0.5) { const s = Math.min(up ? 4.2 : 7, l - t), y = up ? 3.9 : 2.35, m = t + s / 2; const j = this.near(px(m), pz(m))?.some((q) => Math.hypot(q.x - px(m), q.z - pz(m)) < q.r + 3); if (!j) { g.box(px(m), y, pz(m), ux, uz, s + 0.08, 0.09, 0.09, GAS); g.box(px(t), 0, pz(t), ux, uz, 0.07, y, 0.07, GAS); if (up) g.box(px(t + s), 0, pz(t + s), ux, uz, 0.07, y, 0.07, GAS); } t += s; n++; up = n % 3 === 0; }
  }
  private markings(f: Flat, r: Edge, seg: number) {
    if (r.w < 6) return; const h = r.w / 2, solid: number[] = [], dash: number[] = [], STEP = 2;
    if (r.cls === 0) solid.push(h - 0.3, -h + 0.3); if (r.one) { if (r.w > 9) dash.push(r.w / 6, -r.w / 6); else dash.push(0); } else if (r.w > 10) { solid.push(0.14, -0.14); dash.push(r.w / 4, -r.w / 4); } else dash.push(0);
    const i = seg * 2, ax = r.pts[i], az = r.pts[i + 1]; let dx = r.pts[i + 2] - ax, dz = r.pts[i + 3] - az; const l = Math.hypot(dx, dz); if (l < 0.5) return; dx /= l; dz /= l; const hitAt = (t: number) => { const x = ax + dx * t, z = az + dz * t; return this.near(x, z)?.find((j) => Math.hypot(j.x - x, j.z - z) < j.r + (j.cls < 2 ? 5.5 : 1)); };
    const n = Math.max(1, Math.round(l / STEP)), st = l / n; let was = hitAt(-0.5) ?? null;
    for (let k = 0; k < n; k++) { const t = (k + 0.5) * st, x = ax + dx * t, z = az + dz * t, hit = hitAt(t) ?? null; const b = hit && !was ? hit : was && !hit ? was : null; if (b && b.cls < 2 && r.cls < 2) for (let s = -h + 0.6; s < h - 0.3; s += 1) f.bar(x - dz * s, z + dx * s, dx, dz, 3.4, 0.5); was = hit; if (hit) continue; for (const s of solid) f.bar(x - dz * s, z + dx * s, dx, dz, st + 0.05, 0.13); if (k % 4 < 2) for (const s of dash) f.bar(x - dz * s, z + dx * s, dx, dz, st + 0.02, 0.13); }
  }

  private building(b: TileData['b'][0], g: Geo[], out: number[][]) {
    const [kind, hd, levels, seed] = b, h = hd / 10, rings = (b.slice(4) as number[][]).map((r) => r.map((v) => v / 10)), o = rings[0]; let cx = 0, cz = 0; for (let i = 0; i < o.length; i += 2) { cx += o[i]; cz += o[i + 1]; } cx /= o.length / 2; cz /= o.length / 2;
    const wall = WALLS[seed % WALLS.length], roof = ROOFS[(seed * 7) % ROOFS.length], tint = wall.map((v) => v * (0.84 + (seed % 14) / 90)), shop = kind === 2 || (kind === 1 && seed % 3 === 0), sh = h / levels, facade = kind === 0 ? 0 : kind === 1 ? 1 : 2, pitched = kind === 0 && rings.length === 1, para = kind > 0 && kind !== 3 ? 0.55 : 0;
    rings.forEach((r, ri) => {
      let a2 = 0; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) a2 += r[j] * r[i + 1] - r[i] * r[j + 1]; if (ri && a2 > 0) { const f: number[] = []; for (let i = r.length - 2; i >= 0; i -= 2) f.push(r[i], r[i + 1]); r = rings[ri] = f; } out.push(r);
      for (let i = 0; i < r.length; i += 2) {
        const j = (i + 2) % r.length, ax = r[i], az = r[i + 1], bx = r[j], bz = r[j + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.05) continue; const n = [(bz - az) / l, 0, -(bx - ax) / l];
        const face = (q: Geo, y0: number, y1: number, u0: number, u1: number, v0: number, v1: number, c = tint) => q.quad([bx, y0, bz, ax, y0, az, ax, y1, az, bx, y1, bz], n, [u0, v0, u1, v0, u1, v1, u0, v1], c);
        const bay = kind === 0 ? 3.4 : 3.2, bays = Math.max(1, Math.round(l / bay)), blank = l < 1.9, off = (seed + i * 3) % 8, u0 = kind === 0 ? (blank ? 5.2 / 8 : off / 8) : blank ? 0 : off / 8, u1 = blank ? u0 + 0.02 : u0 + bays / 8;
        if (shop && !ri && !blank) { const v = (seed + i) % 2 ? 0 : 0.5; face(g[3], 0, sh, u0, u1, v, v + 0.5); if (levels > 1) face(g[facade], sh, h, u0, u1, 0, (levels - 1) / (facade === 1 ? 4 : 2)); if (this.hq && l > 4) { const mx = (ax + bx) / 2 + n[0] * 0.55, mz = (az + bz) / 2 + n[2] * 0.55; g[5].box(mx, sh * 0.72, mz, (bx - ax) / l, (bz - az) / l, l * 0.94, 0.09, 1.1, ROOFS[(seed + i) % ROOFS.length]); } }
        else face(g[facade], 0, h, u0, u1, 0, levels / (facade === 0 ? 1 : facade === 1 ? 4 : 2));
        if (para && !ri) { const w = tint.map((v) => v * 0.9); face(g[5], h, h + para, 0, 1, 0, 1, w); if (this.hq) g[5].quad([ax, h, az, bx, h, bz, bx, h + para, bz, ax, h + para, az], [-n[0], 0, -n[2]], [0, 0, 1, 0, 1, 1, 0, 1], w); }
        if (this.hq && kind === 1 && !ri && l > 14) { const ux = (bx - ax) / l, uz = (bz - az) / l; for (let q = 8; q < l - 6; q += 16) { const x = ax + ux * q, z = az + uz * q; g[5].box(x + n[0] * 0.75, 2.5, z + n[2] * 0.75, ux, uz, 2.6, 0.16, 1.5, CONCRETE); g[5].box(x + n[0] * 0.04, 0, z + n[2] * 0.04, ux, uz, 1.5, 2.2, 0.08, lin(0x4a3b2e)); } } // entrances
      }
    });
    if (!(pitched && this.hipRoof(g[4], o, h, roof, seed))) this.flatRoof(g[kind === 0 ? 4 : 5], rings, h, kind === 0 ? roof : kind === 3 ? tint : [0.36, 0.35, 0.33]);
    if (kind === 3) this.mosque(g[5], o, cx, cz, h);
    if (this.hq && kind > 0 && kind !== 3 && seed % 2) g[5].box(cx, h, cz, 1, 0, 2.4, 1.6, 2, CONCRETE);
  }
  private flatRoof(g: Geo, rings: number[][], h: number, col: number[]) {
    const v = rings.map((r) => { const o: Vector2[] = []; for (let i = 0; i < r.length; i += 2) o.push(new Vector2(r[i], r[i + 1])); return o; }), all = v.flat();
    for (const t of ShapeUtils.triangulateShape(v[0], v.slice(1))) { const a = all[t[0]]; let b = all[t[1]], c = all[t[2]]; if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) [b, c] = [c, b]; g.tri([a.x, h, a.y, b.x, h, b.y, c.x, h, c.y], [0, 1, 0], [a.x / 2, a.y / 2, b.x / 2, b.y / 2, c.x / 2, c.y / 2], col); }
  }
  /** pitched metal roof over near-rectangular houses */
  private hipRoof(g: Geo, o: number[], h: number, col: number[], seed: number) {
    let best = { A: 1e9, ux: 1, uz: 0, p0: 0, p1: 0, q0: 0, q1: 0 }, area = 0; const n = o.length;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n; area += (o[i] * o[j + 1] - o[j] * o[i + 1]) / 2; const l = Math.hypot(o[j] - o[i], o[j + 1] - o[i + 1]); if (l < 1) continue;
      const ux = (o[j] - o[i]) / l, uz = (o[j + 1] - o[i + 1]) / l; let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; for (let k = 0; k < n; k += 2) { const s = o[k] * ux + o[k + 1] * uz, t = -o[k] * uz + o[k + 1] * ux; p0 = Math.min(p0, s); p1 = Math.max(p1, s); q0 = Math.min(q0, t); q1 = Math.max(q1, t); }
      const A = (p1 - p0) * (q1 - q0); if (A < best.A) best = { A, ux, uz, p0, p1, q0, q1 };
    }
    if (Math.abs(area) / best.A < 0.8) return false;
    let { ux, uz, p0, p1, q0, q1 } = best; if (q1 - q0 > p1 - p0) { [ux, uz] = [-uz, ux]; [p0, p1, q0, q1] = [q0, q1, -p1, -p0]; }
    p0 -= 0.35; p1 += 0.35; q0 -= 0.35; q1 += 0.35; const w = q1 - q0, rise = Math.min(2.6, Math.max(0.7, w * 0.2)), inset = seed % 3 ? Math.min(w / 2, (p1 - p0) / 2 - 0.05) : 0.02, y0 = h - 0.08, y1 = h + rise, qm = (q0 + q1) / 2;
    const P = (p: number, q: number, y: number) => [p * ux - q * uz, y, p * uz + q * ux], s = w / 2, len = Math.hypot(s, rise), ny = s / len, nq = rise / len, c2 = col.map((v) => v * 0.94), u = (p: number) => p / 2;
    g.quad([...P(p0, q1, y0), ...P(p1, q1, y0), ...P(p1 - inset, qm, y1), ...P(p0 + inset, qm, y1)], P(0, nq, ny), [u(p0), 0, u(p1), 0, u(p1 - inset), len / 2, u(p0 + inset), len / 2], col);
    g.quad([...P(p1, q0, y0), ...P(p0, q0, y0), ...P(p0 + inset, qm, y1), ...P(p1 - inset, qm, y1)], P(0, -nq, ny), [u(p1), 0, u(p0), 0, u(p0 + inset), len / 2, u(p1 - inset), len / 2], c2);
    const el = Math.hypot(inset, rise), ep = rise / el, ey = inset / el; g.tri([...P(p1, q1, y0), ...P(p1, q0, y0), ...P(p1 - inset, qm, y1)], P(ep, 0, ey), [0, 0, w / 2, 0, w / 4, el / 2], c2); g.tri([...P(p0, q0, y0), ...P(p0, q1, y0), ...P(p0 + inset, qm, y1)], P(-ep, 0, ey), [0, 0, w / 2, 0, w / 4, el / 2], col); return true;
  }
  private mosque(g: Geo, o: number[], cx: number, cz: number, h: number) {
    let r = 1e9; for (let i = 0; i < o.length; i += 2) r = Math.min(r, Math.hypot(o[i] - cx, o[i + 1] - cz)); r = Math.min(7, Math.max(2.5, r * 0.6)); const blue = lin(0x2a9db0), brick = lin(0xcaa77a), x = o[0], z = o[1];
    g.add(new CylinderGeometry(r, r, 1.6, 24), cx, h + 0.8, cz, brick); const d = new SphereGeometry(r * 1.04, 24, 12, 0, 6.2832, 0, 1.5708); d.scale(1, 1.15, 1); g.add(d, cx, h + 1.6, cz, blue); g.add(new CylinderGeometry(0.04, 0.04, 1.6, 5), cx, h + 1.6 + r * 1.2 + 0.7, cz, STEEL);
    g.add(new CylinderGeometry(0.9, 1.5, 19, 14), x, 9.5, z, brick); g.add(new CylinderGeometry(1.5, 1.1, 1, 14), x, 19, z, brick); g.add(new SphereGeometry(1.05, 14, 10), x, 20.4, z, blue);
  }
}
