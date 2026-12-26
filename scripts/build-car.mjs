// Builds the cars you can pick in the game, each in a PC and a phone version: public/cars/<id>-<high|low>.glb
//   new       NOT in the game (the owner did not like it): drawn from scratch by scripts/nexia (wheels, seats, dashboard and plates come from the owner's own model)
//   v3        the owner's "Nexia GLE v3", with a boot, lamps, badges and plate at the back rebuilt in Blender
//   sketchfab "Daewoo - Nexia\Cielo" by sMoKi, CC BY 4.0, cleaned and repainted white
// Source models are only read. Usage: node scripts/build-car.mjs [id] [high|low]
import { NodeIO, Logger, Verbosity } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments, weldPrimitive, simplifyPrimitive, prune, dedup, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'node:fs';
import { buildBody } from './nexia/body.mjs';
import * as art from './nexia/textures.mjs';
import { cleanSketchfab } from './nexia/sketchfab.mjs';

const DETAILS = 'assets/car-white/v3-details.glb'; // new 3D parts made by scripts/blender/details.py
const REPLACED = /^(boot_panel|boot_lid|badge_rear|tail_red|tail_clear|plate_text)$/; // parts of v3's back that DETAILS replaces
const V3 = 'assets/car-white/nexia-gle-v3.glb', V2 = 'assets/car-white/nexia-gle-v2.glb';
const TIERS = { high: { ratio: 0.45, error: 0.0003, tex: 2048, wheel: 0.16, inner: 0.16 }, low: { ratio: 0.14, error: 0.0012, tex: 1024, wheel: 0.05, inner: 0.03 } };
const INNER = /^(dash_\w+|seat_\w+|door_card|leather|carpet|floor_mat|headliner|interior|panel_black|light_plastic|buckle_red|gauges|radio)$/;
/** seats, dashboard, mirror and other parts that lie wholly inside the cabin */
const cabin = (s) => { if (INNER.test(s.mat?.getName() ?? '')) return true; if (/screen|seal|cowl|moulding|wiper/.test(s.path.join())) return false; const lo = [9, 9, 9], hi = [-9, -9, -9]; s.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); return lo[0] > -1.7 && hi[0] < 0.95 && Math.max(-lo[2], hi[2]) < 0.74 && lo[1] > 0.25 && hi[1] < 1.4; };
await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready, MeshoptDecoder.ready]);
fs.mkdirSync('public/cars', { recursive: true });
const ids = process.argv[2] ? [process.argv[2]] : ['v3', 'sketchfab'], tiers = Object.keys(TIERS).filter((t) => !process.argv[3] || process.argv[3] === t);
for (const id of ids) for (const t of tiers) await build(id, t);

/** reads a model into plain triangles in world space, with the names needed to pick parts */
function soup(scene) {
  const out = [];
  scene.traverse((n) => {
    const mesh = n.getMesh(); if (!mesh) return; const path = []; for (let p = n; p; p = p.getParentNode()) path.push(p.getName());
    const wheel = path.find((s) => /^wheel_(fr|fl|rr|rl)$/.test(s)), part = wheel || (path.some((s) => /^(steering_wheel|wheel_badge)/.test(s)) ? 'steering' : 'body'); const m = n.getWorldMatrix(), flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0;
    for (const prim of mesh.listPrimitives()) {
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0'), I = prim.getIndices(), pos = [], nrm = [], uv = [], idx = [], p = [], q = [0, 1, 0], u = [0, 0];
      for (let i = 0; i < P.getCount(); i++) { P.getElement(i, p); N?.getElement(i, q); U?.getElement(i, u); for (let r = 0; r < 3; r++) pos.push(m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]); const v = [0, 1, 2].map((r) => m[r] * q[0] + m[4 + r] * q[1] + m[8 + r] * q[2]), l = Math.hypot(...v) || 1; nrm.push(v[0] / l, v[1] / l, v[2] / l); uv.push(u[0], u[1]); }
      const count = I ? I.getCount() : P.getCount(), at = (i) => (I ? I.getScalar(i) : i); for (let i = 0; i < count; i += 3) idx.push(at(i), at(i + (flip ? 2 : 1)), at(i + (flip ? 1 : 2)));
      out.push({ part, path, name: n.getName(), mat: prim.getMaterial(), pos, nrm, uv, idx });
    }
  });
  return out;
}

async function build(id, tierName) {
  const tier = TIERS[tierName], io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(V3); doc.setLogger(new Logger(Verbosity.ERROR)); const root = doc.getRoot(), buffer = root.listBuffers()[0]; mergeDocuments(doc, await io.read(V2));
  for (const b of root.listBuffers().slice(1)) { for (const a of root.listAccessors()) if (a.getBuffer() === b) a.setBuffer(buffer); b.dispose(); }
  const scenes = root.listScenes(), oldNodes = root.listNodes(), v3 = soup(scenes[0]), v2 = soup(scenes[1]); const mats = new Map(); for (const s of [...v2, ...v3]) if (s.mat) mats.set(s.mat.getName(), s.mat);
  const parts = new Map(); const add = (part, mat, g, f) => { if (!parts.has(part)) parts.set(part, new Map()); const by = parts.get(part); if (!by.has(mat)) by.set(mat, { pos: [], nrm: [], uv: [], idx: [] }); const o = by.get(mat), b = o.pos.length / 3; for (let i = 0; i < g.pos.length; i += 3) { const p = [g.pos[i], g.pos[i + 1], g.pos[i + 2]]; o.pos.push(...(f ? f(p) : p)); } for (const v of g.nrm) o.nrm.push(v); for (const v of g.uv) o.uv.push(v); for (const i of g.idx) o.idx.push(b + i); };
  const colour = (name, c, rough, metal = 0, coat = null) => { const m = (coat ? mats.get('paint').clone() : doc.createMaterial()).setName(name).setBaseColorFactor(c.length === 3 ? [...c, 1] : c).setRoughnessFactor(rough).setMetallicFactor(metal); mats.set(name, m); return m; };
  const picture = async (name, buf, rough = 0.12) => { const m = mats.get('paint').clone().setName(name).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(rough).setBaseColorTexture(doc.createTexture(name).setImage(buf).setMimeType('image/png')); mats.set(name, m); return m; };
  const plateAt = (which, at, tilt) => { for (const s of v2) if (s.path.includes(which)) { let c = [0, 0, 0]; const all = v2.filter((q) => q.path.includes(which)); let lo = [9, 9, 9], hi = [-9, -9, -9]; for (const q of all) q.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); c = lo.map((v, i) => (v + hi[i]) / 2); add('body', s.mat, s, (p) => [p[0] - c[0] + at[0] + (p[1] - c[1]) * tilt, p[1] - c[1] + at[1], p[2]]); } };

  if (id === 'v3') { // the owner's v3; only its back is rebuilt in 3D (the owner prefers the original front)
    const names = { photo_headlamp: 'L_head', photo_tail_red: 'L_tail', photo_tail_clear: 'L_rev' }; for (const [a, b] of Object.entries(names)) mats.get(a).setName(b); const atBack = (s) => { let x = 0; for (let i = 0; i < s.pos.length; i += 3) x += s.pos[i]; return x < 0; };
    const n0 = root.listScenes().length; mergeDocuments(doc, await io.read(DETAILS)); for (const b of root.listBuffers()) if (b !== buffer) { for (const a of root.listAccessors()) if (a.getBuffer() === b) a.setBuffer(buffer); b.dispose(); }
    const extra = root.listScenes().slice(n0); for (const s of v3) if (!(REPLACED.test(s.name) && atBack(s))) add(s.part, s.mat, s); for (const s of extra.flatMap((x) => soup(x))) if (atBack(s)) add('body', s.mat, s); scenes.push(...extra); oldNodes.push(...root.listNodes().filter((n) => !oldNodes.includes(n)));
  } else {
    for (const s of v3) { if (s.part !== 'body') add(s.part, s.mat, s); else if (cabin(s)) add('body', s.mat, s); }
    colour('gap', [0.004, 0.004, 0.005], 0.9); colour('garnish', [0.3, 0.3, 0.29], 0.34, 0.35, true); colour('letters', [0.62, 0.63, 0.64], 0.25, 0.8); colour('badge', [0.75, 0.76, 0.78], 0.18, 0.95);
    if (id === 'new') {
      const { mesh, lidAt, sideAt, faceAt, plate } = buildBody(); const hl = await picture('L_head', await art.headlamp()); mats.set('my_headlamp', hl); mats.set('my_indicator', hl.clone().setName('indicator')); const tl = await picture('L_tail', await art.tail()); mats.set('my_tail_red', tl); mats.set('my_tail_clear', tl.clone().setName('L_rev')); mats.set('my_fog', await picture('fog', await art.fog()));
      for (const [m, g] of mesh.parts) { if (!mats.has(m)) throw new Error('no material for ' + m); add('body', mats.get(m), g); }
      plateAt('plate_front', [plate.front[0] + 0.014, 0.459], 0); plateAt('plate_rear', [plate.rear[0] - 0.012, 0.44], 0);
      const wrap = (name, matName, base, at) => { for (const s of v2) if (s.name === name) add('body', mats.get(matName), s, (p) => { const q = at(p); return [q[0] + (p[0] - base), q[1], q[2]]; }); };
      wrap('nexia_letters', 'letters', -2.193, (p) => lidAt(p[2] * 1.15, 0.708 + (p[1] - 0.7475) * 1.1)); wrap('badge_rear', 'badge', -2.171, (p) => lidAt(p[2] * 1.1, 0.882 + (p[1] - 0.9335) * 1.1)); wrap('badge_front', 'badge', 2.028, (p) => { const q = faceAt(0.657); return [q[0] - 0.004, 0.66 + (p[1] - 0.62) * 1.05, p[2] * 1.05]; });
      for (const s of v3) if (s.name === 'gle_badges') add('body', mats.get('letters'), s, (p) => { const q = sideAt(p[0] + 0.125, p[1] + 0.008); return [q[0], q[1], Math.sign(p[2]) * (q[2] + Math.abs(p[2]) - 0.8285)]; });
    } else {
      colour('L_rev', [0.55, 0.5, 0.46], 0.15); await cleanSketchfab({ io, v2, add, mats, colour, picture, plateAt });
    }
  }

  // clean scene: part (pivot) > mesh
  const scene = doc.createScene('car'); root.setDefaultScene(scene); let before = 0, after = 0;
  for (const [part, by] of parts) {
    const pivot = [0, 0, 0], node = doc.createNode(part);
    if (part !== 'body') { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const o of by.values()) o.pos.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); }); for (let i = 0; i < 3; i++) pivot[i] = (lo[i] + hi[i]) / 2; if (part === 'steering') node.setExtras({ axis: thinAxis([...by.values()].flatMap((o) => o.pos)) }); }
    node.setTranslation(pivot); const mesh = doc.createMesh(part);
    for (const [mat, o] of by) {
      if (!o.idx.length) continue; for (let i = 0; i < o.pos.length; i++) o.pos[i] -= pivot[i % 3]; const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer), textured = !!(mat.getBaseColorTexture() || mat.getNormalTexture());
      const prim = doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', new Float32Array(o.pos))).setAttribute('NORMAL', acc('VEC3', new Float32Array(o.nrm))).setIndices(acc('SCALAR', new Uint32Array(o.idx))); if (textured) prim.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(o.uv)));
      before += o.idx.length / 3; weldPrimitive(prim); const mn = mat.getName(), wheel = part.startsWith('wheel'), inner = INNER.test(mn), own = !id.startsWith('v3') && !wheel && !inner && part === 'body';
      if (o.idx.length > 1500 && !/^(letters|badge|glass_\w+|garnish|d_\w+)$/.test(mn)) simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: wheel ? tier.wheel : inner ? tier.inner : own ? (tierName === 'high' ? 0.4 : 0.2) : tier.ratio, error: own ? (tierName === 'high' ? 0.00008 : 0.0005) : tier.error * (wheel || inner ? 4 : 1), lockBorder: false });
      after += prim.getIndices().getCount() / 3; mesh.addPrimitive(prim);
    }
    node.addChild(doc.createNode(part + '_mesh').setMesh(mesh)); scene.addChild(node);
  }
  for (const s of scenes) s.dispose(); for (const n of oldNodes) n.dispose();
  await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [tier.tex, tier.tex], quality: 88 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const out = `public/cars/${id}-${tierName}.glb`; await io.write(out, doc); console.log(`${out}: ${Math.round(before)} -> ${Math.round(after)} triangles, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
}
// direction in which a disc-like part is thinnest (the steering column); the car is symmetric so it lies in the XY plane
function thinAxis(pos) { let best = 1e9, axis = [1, 0, 0]; for (let d = -90; d < 90; d++) { const a = Math.cos((d * Math.PI) / 180), b = Math.sin((d * Math.PI) / 180); let s = 0, s2 = 0; const n = pos.length / 3; for (let i = 0; i < pos.length; i += 3) { const t = pos[i] * a + pos[i + 1] * b; s += t; s2 += t * t; } const v = s2 / n - (s / n) ** 2; if (v < best) { best = v; axis = [a, b, 0]; } } return axis; }
