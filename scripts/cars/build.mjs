// Turns the downloaded models in assets/car into game cars:
//   public/cars/<id>-high.glb, <id>-low.glb   the car you drive (PC / phone)
//   public/cars/<id>-traffic.glb              two light versions for traffic and parked cars
// Usage: node scripts/cars/build.mjs <id> [...]      (source models are only read)
import { Document, Logger, Verbosity } from '@gltf-transform/core'; import { meshopt } from '@gltf-transform/functions'; import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer'; import sharp from 'sharp'; import fs from 'node:fs';
import { load, io, raster, triSoup } from './mesh.mjs'; import { CARS } from './list.mjs'; import { RULES, LOOK } from './rules.mjs';
await MeshoptSimplifier.ready; fs.mkdirSync('public/cars', { recursive: true }); fs.mkdirSync('data/cars', { recursive: true });
for (const id of process.argv.slice(2)) await build(id);

async function build(id) {
  const t0 = Date.now(), cfg = CARS[id]; let { pieces } = await load('assets/car/' + cfg.file); const catOf = new Map();
  for (const p of pieces) { const n = p.mat?.getName() ?? ''; p.cat = RULES[id].find(([r]) => r.test(n))?.[1] ?? 'keep'; }
  pieces = pieces.filter((p) => p.cat !== 'drop' && !(cfg.dropNode && p.path.some((s) => cfg.dropNode.test(s))) && p.idx.length);
  // --- turn to face +X, scale to the real length
  const turn = { '+x': (x, z) => [x, z], '-x': (x, z) => [-x, -z], '+z': (x, z) => [z, -x], '-z': (x, z) => [-z, x] }[cfg.f];
  for (const p of pieces) for (const a of [p.pos, p.nrm]) for (let i = 0; i < a.length; i += 3) { const [x, z] = turn(a[i], a[i + 2]); a[i] = x; a[i + 2] = z; }
  const box = (ps, f = () => true) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const p of ps) if (f(p)) for (const j of p.idx) for (let k = 0; k < 3; k++) { const v = p.pos[j * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } return { lo, hi }; };
  let b = box(pieces, (p) => p.cat === 'paint' || id === 'equinoxlow'); const s = cfg.L / (b.hi[0] - b.lo[0]) * (cfg.fit ?? 1), cx = (b.lo[0] + b.hi[0]) / 2, cz = (b.lo[2] + b.hi[2]) / 2; for (const p of pieces) for (let i = 0; i < p.pos.length; i += 3) { p.pos[i] = (p.pos[i] - cx) * s; p.pos[i + 1] *= s; p.pos[i + 2] = (p.pos[i + 2] - cz) * s; }
  // --- split into connected parts, find the four wheels
  const parts = []; pieces.forEach((p) => split(p, parts));
  const round = parts.filter((q) => { const h = q.hi[1] - q.lo[1], l = q.hi[0] - q.lo[0], w = q.hi[2] - q.lo[2], z = Math.abs(q.lo[2] + q.hi[2]) / 2; return h > cfg.r * 1.72 && h < cfg.r * 2.3 && Math.abs(h - l) < 0.06 * h && w > 0.08 && w < 0.42 && z > 0.45 && Math.abs((q.lo[0] + q.hi[0]) / 2) > 0.6; }).filter((q, _, l) => q.lo[1] < Math.min(...l.map((o) => o.lo[1])) + 0.1); // wheels stand on the ground: door and boot panels can be round too
  if (process.env.DEBUG) console.log(parts.filter((q) => { const h = q.hi[1] - q.lo[1], l = q.hi[0] - q.lo[0]; return h > 0.3 && h < 1 && Math.abs(h - l) < 0.1 * h; }).map((q) => `${q.p.mat?.getName()} ${q.cat} h${(q.hi[1] - q.lo[1]).toFixed(2)} l${(q.hi[0] - q.lo[0]).toFixed(2)} w${(q.hi[2] - q.lo[2]).toFixed(2)} at ${((q.lo[0] + q.hi[0]) / 2).toFixed(2)},${((q.lo[2] + q.hi[2]) / 2).toFixed(2)} t${q.tris.length}`).join('\n'));
  const ends = [1, -1].map((e) => { const c = round.filter((q) => (q.lo[0] + q.hi[0]) * e > 0); if (!c.length) return null; const m = Math.max(...c.map((q) => q.hi[1] - q.lo[1])), big = c.filter((q) => q.hi[1] - q.lo[1] > m * 0.94); const av = (f) => big.reduce((t, q) => t + f(q), 0) / big.length; return { x: av((q) => (q.lo[0] + q.hi[0]) / 2), y: av((q) => (q.lo[1] + q.hi[1]) / 2), r: m / 2, z: av((q) => Math.abs(q.lo[2] + q.hi[2]) / 2), n: big.length }; });
  const f = ends[0] ?? { ...ends[1], x: ends[1].x + cfg.wb }, r = ends[1] ?? { ...ends[0], x: ends[0].x - cfg.wb };
  if (process.env.DEBUG) console.log(JSON.stringify({ ends, f, r, box: b }));
  const wheel = {}; for (const q of parts) { q.part = 'body'; for (const [k, e] of [['f', f], ['r', r]]) { const z = (q.lo[2] + q.hi[2]) / 2, R = e.r * 1.04; if (Math.abs(z) > 0.42 && Math.min(Math.abs(q.lo[2]), Math.abs(q.hi[2])) > (cfg.inner ?? 0.36) && q.lo[2] * q.hi[2] > 0 && q.lo[0] > e.x - R && q.hi[0] < e.x + R && q.lo[1] > e.y - R && q.hi[1] < e.y + R && q.cat !== 'paint') { q.part = 'wheel_' + k + (z > 0 ? 'r' : 'l'); (wheel[q.part] ||= []).push(q); } } }
  const size = (k) => (wheel[k] || []).reduce((t, q) => t + q.tris.length, 0), keys = ['wheel_fr', 'wheel_fl', 'wheel_rr', 'wheel_rl'], best = keys.reduce((a, k) => (size(k) > size(a) ? k : a)), full = keys.map(size); // copy a complete wheel to every corner
  const ground = Math.min(f.y - f.r, r.y - r.r), track = Math.max(f.z, r.z); const master = wheel[best] || [], me = best[6] === 'f' ? f : r, side = best[7] === 'r' ? 1 : -1; let wz = 0; { let lo = 1e9, hi = -1e9; for (const q of master) { lo = Math.min(lo, q.lo[2]); hi = Math.max(hi, q.hi[2]); } wz = (lo + hi) / 2; }
  const info = { name: cfg.name, L: cfg.L, r: +f.r.toFixed(3), xf: +f.x.toFixed(3), xr: +r.x.toFixed(3), z: +Math.abs(wz).toFixed(3) };
  { // clear covers at the ends of the car are lamps: white in front, red at the back
    const top = ground + 0.66 * (box(pieces, (p) => p.cat === 'paint' || id === 'equinoxlow').hi[1] - ground), as = new Map(); for (const q of parts) { if (q.part !== 'body' || (q.cat !== 'glass' && q.cat !== 'head') || q.hi[1] > top) continue; const x = (q.lo[0] + q.hi[0]) / 2, c = x > f.x + 0.15 ? 'head' : x < r.x - 0.25 ? 'tail' : q.cat; if (c === q.cat || (c === 'tail' && (id === 'malibu' || id === 'equinox') && q.cat === 'head')) continue; const k = c + pieces.indexOf(q.p); if (!as.has(k)) as.set(k, { ...q.p, cat: c, vmap: null }); q.p = as.get(k); q.cat = c; }
  }
  // --- colours: from the category, or from the model's own colour or picture
  const img = new Map(); for (const p of pieces) { const t = p.mat?.getBaseColorTexture(); if (t && !img.has(t)) { try { const o = await sharp(Buffer.from(t.getImage())).removeAlpha().resize(1024, 1024, { fit: 'fill' }).raw().toBuffer(); img.set(t, o); } catch { /* unreadable picture: plain colour */ } } }
  const lin = (v) => (v / 255) ** 2.2;
  const mesh = (tris, move) => { // triangles [piece, a, b, c] -> welded mesh with colour and surface attributes
    const map = new Map(), pos = [], nrm = [], col = [], pbr = [], idx = new Uint32Array(tris.length * 3); let o = 0;
    for (const { p, t } of tris) for (let c = 0; c < 3; c++) {
      const j = p.idx[t * 3 + c]; if (!p.vmap) p.vmap = new Map(); const x = p.pos[j * 3] - move[0], y = p.pos[j * 3 + 1] - move[1], z = p.pos[j * 3 + 2] - move[2]; let L = LOOK[p.cat], cr, cg, cb, ro, m, li = 0, pa = 0;
      if (L) [cr, cg, cb, ro, m, li, pa] = L; else {
        const e = p.mat?.getExtension('KHR_materials_pbrSpecularGlossiness'), k = e ? e.getDiffuseFactor() : p.mat?.getBaseColorFactor() ?? [0.8, 0.8, 0.8]; [cr, cg, cb] = k; ro = Math.max(0.32, p.mat?.getRoughnessFactor() ?? 0.8); m = Math.min(0.4, p.mat?.getMetallicFactor() ?? 0);
        const tx = img.get(p.mat?.getBaseColorTexture()); if (tx) { const u = p.uv[j * 2], v = p.uv[j * 2 + 1], X = Math.min(1023, Math.floor((u - Math.floor(u)) * 1024)), Y = Math.min(1023, Math.floor((v - Math.floor(v)) * 1024)), q = (Y * 1024 + X) * 3; cr *= lin(tx[q]); cg *= lin(tx[q + 1]); cb *= lin(tx[q + 2]); m = 0; }
        if (cg > 0.95 && cr < 0.8 && cb < 0.1) [cr, cg, cb] = [0.5, 0.5, 0.52]; // GTA light codes left in some models
      }
      const n0 = p.nrm[j * 3], n1 = p.nrm[j * 3 + 1], n2 = p.nrm[j * 3 + 2], key = `${Math.round(x * 4000)},${Math.round(y * 4000)},${Math.round(z * 4000)},${Math.round(n0 * 12)},${Math.round(n1 * 12)},${Math.round(n2 * 12)},${Math.round(cr * 30)},${Math.round(cg * 30)},${Math.round(cb * 30)},${li},${pa}`; let i = map.get(key);
      if (i === undefined) { i = pos.length / 3; map.set(key, i); pos.push(x, y, z); nrm.push(n0, n1, n2); col.push(cr, cg, cb); pbr.push(ro, m, li / 3, pa); } idx[o++] = i;
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), col: new Float32Array(col), pbr: new Float32Array(pbr), idx };
  };
  const simplify = (g, target, error, loose = false) => {
    const n = g.pos.length / 3, at = new Float32Array(n * 7); for (let i = 0; i < n; i++) { at.set([g.nrm[i * 3], g.nrm[i * 3 + 1], g.nrm[i * 3 + 2], g.col[i * 3], g.col[i * 3 + 1], g.col[i * 3 + 2], g.pbr[i * 4 + 2]], i * 7); }
    if (g.idx.length / 3 <= target) return g; const [idx] = MeshoptSimplifier.simplifyWithAttributes(g.idx, g.pos, 3, at, 7, [0.25, 0.25, 0.25, 0.5, 0.5, 0.5, 1], null, Math.floor(target) * 3, error, loose ? ['Prune', 'Permissive'] : ['Prune']); return compact({ ...g, idx });
  };
  // --- what can be seen from outside (dark glass) and from the driver's seat (clear glass)
  const bodyParts = parts.filter((q) => q.part === 'body'), body = []; for (const q of bodyParts) for (const t of q.tris) body.push({ p: q.p, t }); const bb = box(pieces), half = (Math.max(cfg.L, bb.hi[0] - bb.lo[0]) / 2) * 1.03, mid = [(bb.lo[0] + bb.hi[0]) / 2, (bb.lo[1] + bb.hi[1]) / 2, 0]; info.H = +(box(pieces, (p) => p.cat === 'paint' || id === 'equinoxlow').hi[1] - ground).toFixed(3); info.W = +(2 * Math.max(...bodyParts.filter((q) => q.cat === 'paint' || id === 'equinoxlow').map((q) => (q.hi[2] - q.lo[2] > 1 ? q.hi[2] : 0)))).toFixed(3) || 1.7;
  const eye = [cfg.eye?.[0] ?? (f.x + r.x) / 2 - 0.1, ground + (cfg.eye?.[1] ?? info.H * 0.79), cfg.eye?.[2] ?? -0.36]; info.eye = [+eye[0].toFixed(3), +(eye[1] - ground).toFixed(3), eye[2]];
  const dirs = []; for (let i = 0; i < 10; i++) for (const e of [-0.12, 0.25, 0.8]) dirs.push([Math.cos((i / 10 + e) * 6.283), e, Math.sin((i / 10 + e) * 6.283)]); dirs.push([0.01, 1, 0]);
  const see = (list, inside) => { const t = new Float32Array(list.length * 9); list.forEach(({ p, t: k }, i) => { for (let c = 0; c < 3; c++) { const j = p.idx[k * 3 + c] * 3; t[i * 9 + c * 3] = p.pos[j]; t[i * 9 + c * 3 + 1] = p.pos[j + 1]; t[i * 9 + c * 3 + 2] = p.pos[j + 2]; } }); const hit = new Uint8Array(list.length); for (const d of dirs) for (const k of raster(t, d, [0, 1, 0], half, mid, 1100).id) if (k >= 0) hit[k] = 1; if (inside) for (const d of [[-1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0.01], [0, -1, 0.01], [-0.9, 0.45, 0]]) for (const k of raster(t, d, [0, 1, 0], 1.02, eye, 1100, true).id) if (k >= 0) hit[k] = 1; return hit; };
  const grow = (list, hit) => { const v = new Map(); list.forEach(({ p, t }, i) => { if (hit[i]) for (let c = 0; c < 3; c++) { let m = v.get(p); if (!m) v.set(p, (m = new Uint8Array(p.pos.length / 3))); m[p.idx[t * 3 + c]] = 1; } }); return list.filter(({ p, t }, i) => hit[i] || [0, 1, 2].some((c) => v.get(p)?.[p.idx[t * 3 + c]])); };
  const outer = grow(body, see(body, false)), clear = body.filter(({ p }) => p.cat !== 'glass'), glass = body.filter(({ p }) => p.cat === 'glass'), inner = grow(clear, see(clear, true));
  if (process.env.DEBUG) console.log('WH', best, full, side, me, wz, master.length, inner.length, glass.length, outer.length, body.length);
  const move = [0, ground, 0], wm = [me.x, me.y, wz], wheelTris = master.flatMap((q) => [...q.tris].map((t) => ({ p: q.p, t }))), ws = wheelTris.length ? wheelTris : null;
  const out = async (file, nodes) => {
    const doc = new Document().setLogger(new Logger(Verbosity.ERROR)), buf = doc.createBuffer(), scene = doc.createScene(), mats = {}; const mat = (n) => (mats[n] ||= doc.createMaterial(n).setRoughnessFactor(0.5).setDoubleSided(true)); mat('car');
    for (const [name, prims, at] of nodes) { if (process.env.DEBUG) console.log('OUT', name, prims.map(([n, g]) => [n, g.idx.length, g.pos?.findIndex((v) => !Number.isFinite(v)), g.nrm?.findIndex((v) => !Number.isFinite(v)), g.col?.findIndex((v) => !Number.isFinite(v))])); const m = doc.createMesh(name), nd = doc.createNode(name).setMesh(m).setTranslation(at || [0, 0, 0]).setExtras(name === nodes[0][0] ? info : {}); scene.addChild(nd);
      for (const [mn, g] of prims) { if (!g.idx.length) continue; const A = (t, a, norm) => doc.createAccessor().setBuffer(buf).setType(t).setArray(a).setNormalized(!!norm), u8 = (a) => Uint8Array.from(a, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255)); const c4 = new Float32Array((g.col.length / 3) * 4); for (let i = 0; i < c4.length / 4; i++) c4.set([Math.sqrt(g.col[i * 3]), Math.sqrt(g.col[i * 3 + 1]), Math.sqrt(g.col[i * 3 + 2]), 1], i * 4); // square root keeps dark shades precise
        const pr = doc.createPrimitive().setMaterial(mat(mn)).setIndices(A('SCALAR', g.pos.length / 3 < 65536 ? Uint16Array.from(g.idx) : g.idx)).setAttribute('POSITION', A('VEC3', g.pos)).setAttribute('NORMAL', A('VEC3', g.nrm)); if (mn !== 'glass_windscreen') pr.setAttribute('_TINT', A('VEC4', u8(c4), true)).setAttribute('_PBR', A('VEC4', u8(g.pbr), true)); m.addPrimitive(pr); } }
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' })); await io.write(file, doc); return (fs.statSync(file).size / 1e6).toFixed(2);
  };
  const wheelMesh = (n, e, l) => (ws ? simplify(wheelFull, n, e, l) : { idx: [] }), wheelFull = ws ? mesh(ws, wm) : null, inMesh = mesh(inner, move), glMesh = mesh(glass, move), outMesh = mesh(outer, move); const log = []; const count = (g) => g.idx.length / 3;
  for (const [tier, nb, nw, e] of [['high', 130000, 7000, 0.004], ['low', 42000, 1800, 0.01]]) {
    const g = simplify(inMesh, nb, e), w = wheelMesh(nw, 0.02), gl = simplify(glMesh, tier === 'high' ? 8000 : 2500, 0.004); const flipZ = (m) => { const q = { ...m, pos: m.pos.slice(), nrm: m.nrm.slice(), idx: m.idx.slice() }; for (let i = 2; i < q.pos.length; i += 3) { q.pos[i] *= -1; q.nrm[i] *= -1; } for (let i = 0; i < q.idx.length; i += 3) [q.idx[i], q.idx[i + 1]] = [q.idx[i + 1], q.idx[i]]; return q; };
    const wr = ws ? (side > 0 ? w : flipZ(w)) : w, wl = ws ? (side > 0 ? flipZ(w) : w) : w, wy = info.r; const mb = await out(`public/cars/${id}-${tier}.glb`, [['body', [['car', g], ['glass_windscreen', gl]]], ['wheel_fr', [['car', wr]], [f.x, wy, info.z]], ['wheel_fl', [['car', wl]], [f.x, wy, -info.z]], ['wheel_rr', [['car', wr]], [r.x, wy, info.z]], ['wheel_rl', [['car', wl]], [r.x, wy, -info.z]]]); log.push(`${tier} ${count(g)}+${count(gl)}+4x${count(w)} ${mb}MB`);
  }
  { const g0 = simplify(outMesh, 10000, 0.03, true), g1 = simplify(outMesh, 1400, 0.2, true), w0 = wheelMesh(520, 0.2, true), w1 = farWheel(info.r, side); const mb = await out(`public/cars/${id}-traffic.glb`, [['body0', [['car', g0]]], ['body1', [['car', g1]]], ['wheel0', [['car', w0]]], ['wheel1', [['car', w1]]]]); info.wheelSide = side; log.push(`traffic ${count(g0)}/${count(g1)} wheel ${ws ? count(w0) : 0}/${ws ? count(w1) : 0} ${mb}MB`); }
  fs.writeFileSync(`data/cars/${id}.json`, JSON.stringify(info)); console.log(`${id}: wheels ${full.join('/')} found ${ends.map((e) => e?.n ?? 0)} | ${JSON.stringify(info)} | ${log.join(' | ')} | ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
/** a plain round wheel for cars far away: tyre with a bright disc on the outside */
function farWheel(r, side) {
  const pos = [], nrm = [], col = [], pbr = [], idx = [], N = 12, h = 0.09 * side, put = (x, y, z, n, c) => { pos.push(x, y, z); nrm.push(...n); col.push(...(c ? [0.4, 0.41, 0.42] : [0.018, 0.018, 0.019])); pbr.push(c ? 0.35 : 0.85, c ? 0.6 : 0, 0, 0); return pos.length / 3 - 1; };
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2, P = (t, q) => [Math.cos(t) * q, Math.sin(t) * q]; const A = P(a, r), B = P(b, r), a2 = P(a, r * 0.7), b2 = P(b, r * 0.7), n = [0, 0, side], na = [Math.cos(a), Math.sin(a), 0], nb = [Math.cos(b), Math.sin(b), 0];
    let q = [put(...A, -h, na), put(...B, -h, nb), put(...B, h, nb), put(...A, h, na)]; idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); q = [put(...A, h, n), put(...B, h, n), put(...b2, h, n), put(...a2, h, n)]; idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); idx.push(put(...a2, h, n, 1), put(...b2, h, n, 1), put(0, 0, h, n, 1)); }
  return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), col: new Float32Array(col), pbr: new Float32Array(pbr), idx: new Uint32Array(idx) };
}
function compact(g) { const m = new Int32Array(g.pos.length / 3).fill(-1), idx = new Uint32Array(g.idx.length); let n = 0; g.idx.forEach((v, i) => { if (m[v] < 0) m[v] = n++; idx[i] = m[v]; }); const pick = (a, k) => { const o = new Float32Array(n * k); for (let i = 0; i < m.length; i++) if (m[i] >= 0) for (let c = 0; c < k; c++) o[m[i] * k + c] = a[i * k + c]; return o; }; return { pos: pick(g.pos, 3), nrm: pick(g.nrm, 3), col: pick(g.col, 3), pbr: pick(g.pbr, 4), idx }; }
/** connected parts of a piece, joined where corners touch */
function split(p, out) {
  const n = p.pos.length / 3, id = new Int32Array(n), map = new Map(); for (let i = 0; i < n; i++) { const k = `${Math.round(p.pos[i * 3] * 2000)},${Math.round(p.pos[i * 3 + 1] * 2000)},${Math.round(p.pos[i * 3 + 2] * 2000)}`; const v = map.get(k); if (v === undefined) { map.set(k, i); id[i] = i; } else id[i] = v; }
  const up = Int32Array.from({ length: n }, (_, i) => i), find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; }; for (let i = 0; i < p.idx.length; i += 3) { const a = find(id[p.idx[i]]); for (const c of [1, 2]) { const b = find(id[p.idx[i + c]]); if (a !== b) up[b] = find(a); } }
  const by = new Map(); for (let i = 0; i < p.idx.length; i += 3) { const k = find(id[p.idx[i]]); let q = by.get(k); if (!q) by.set(k, (q = { p, cat: p.cat, tris: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] })); q.tris.push(i / 3); for (let c = 0; c < 3; c++) for (let d = 0; d < 3; d++) { const v = p.pos[p.idx[i + c] * 3 + d]; if (v < q.lo[d]) q.lo[d] = v; if (v > q.hi[d]) q.hi[d] = v; } } out.push(...by.values());
}
