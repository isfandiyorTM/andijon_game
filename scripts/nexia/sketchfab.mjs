// Cleans "Daewoo - Nexia\Cielo" by sMoKi (CC BY 4.0): every UV patch is recognised by its colour and given a fresh material.
import sharp from 'sharp';
import * as art from './textures.mjs';
const SRC = 'assets/car/daewoo_-_nexiacielo.glb';
export async function cleanSketchfab({ io, v2, add, mats, colour, picture, plateAt }) {
  const d = await io.read(SRC), R = d.getRoot(), tex = (m) => sharp(m.getBaseColorTexture().getImage()).resize(1024, 1024).removeAlpha().raw().toBuffer();
  const mat = Object.fromEntries(R.listMaterials().map((m) => [m.getName(), m])), body = await tex(mat.Body);
  colour('sk_plastic', [0.018, 0.019, 0.021], 0.55); colour('sk_dark', [0.012, 0.012, 0.013], 0.85); colour('sk_metal', [0.6, 0.62, 0.64], 0.25, 0.85);
  // where the wheels are tells us scale and centre: 1.26 m either side, 0.29 m radius
  const place = (p) => [(p[2] + 0.0209) * 1.0878, (p[1] - 0.0132) * 1.115, -p[0] * 1.014]; const turn = (n) => [n[2], n[1], -n[0]];
  R.listScenes()[0].traverse((n) => {
    const mesh = n.getMesh(); if (!mesh || /^(Tire|Disk)/.test(n.getName())) return; const m = n.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0'), I = prim.getIndices().getArray(), c = P.getCount(), pos = [], nrm = [], uv = [], a = [];
      for (let i = 0; i < c; i++) { P.getElement(i, a); pos.push(...place([0, 1, 2].map((r) => m[r] * a[0] + m[4 + r] * a[1] + m[8 + r] * a[2] + m[12 + r]))); N.getElement(i, a); const v = [0, 1, 2].map((r) => m[r] * a[0] + m[4 + r] * a[1] + m[8 + r] * a[2]), l = Math.hypot(...v); nrm.push(...turn(v.map((q) => q / l))); U.getElement(i, a); uv.push(a[0], a[1]); }
      const isGlass = prim.getMaterial().getName() === 'Glass';
      // patches = triangles connected through shared texture corners
      const key = new Map(), par = []; const find = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; }; const id = []; for (let i = 0; i < c; i++) { const k = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], uv[i * 2], uv[i * 2 + 1]].map((v) => v.toFixed(4)).join(); if (!key.has(k)) { key.set(k, par.length); par.push(par.length); } id.push(key.get(k)); }
      for (let i = 0; i < I.length; i += 3) { const x = find(id[I[i]]); par[find(id[I[i + 1]])] = x; par[find(id[I[i + 2]])] = x; }
      const patch = new Map(); for (let i = 0; i < I.length; i += 3) { const r = find(id[I[i]]); if (!patch.has(r)) patch.set(r, []); patch.get(r).push(I[i], I[i + 1], I[i + 2]); }
      for (const idx of patch.values()) {
        const vote = {}, ctr = [0, 0, 0]; let A = 0;
        for (let i = 0; i < idx.length; i += 3) { const [x, y, z] = [idx[i], idx[i + 1], idx[i + 2]], g = (q) => [pos[q * 3], pos[q * 3 + 1], pos[q * 3 + 2]], p0 = g(x), p1 = g(y), p2 = g(z), e = p1.map((v, k) => v - p0[k]), f = p2.map((v, k) => v - p0[k]); const ar = Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]) + 1e-9; A += ar; for (let k = 0; k < 3; k++) ctr[k] += (ar * (p0[k] + p1[k] + p2[k])) / 3; const t = [(uv[x * 2] + uv[y * 2] + uv[z * 2]) / 3, (uv[x * 2 + 1] + uv[y * 2 + 1] + uv[z * 2 + 1]) / 3].map((v) => Math.min(1023, Math.max(0, Math.floor((v - Math.floor(v)) * 1024)))), o = (t[1] * 1024 + t[0]) * 3, [r, gg, b] = [body[o], body[o + 1], body[o + 2]]; const cls = b > r + 10 ? 'paint' : r > 95 && r > gg * 1.7 ? 'tail' : (r + gg + b) / 3 > 118 ? 'metal' : 'dark'; vote[cls] = (vote[cls] || 0) + ar; }
        for (let k = 0; k < 3; k++) ctr[k] /= A; const kind = Object.entries(vote).sort((p, q) => q[1] - p[1])[0][0]; const g = { pos, nrm, uv, idx };
        const map = new Map(), h = { pos: [], nrm: [], uv: [], idx: [] }; for (const i of idx) { if (!map.has(i)) { map.set(i, h.pos.length / 3); h.pos.push(...g.pos.slice(i * 3, i * 3 + 3)); h.nrm.push(...g.nrm.slice(i * 3, i * 3 + 3)); h.uv.push(...g.uv.slice(i * 2, i * 2 + 2)); } h.idx.push(map.get(i)); }
        let name = kind === 'paint' ? 'paint' : kind === 'metal' ? 'sk_metal' : kind === 'tail' ? 'sk_tail' : 'sk_plastic'; if (isGlass) name = ctr[0] > 1.7 ? 'sk_lamp' : ctr[0] > 0.3 && Math.abs(ctr[2]) < 0.2 ? 'glass_windscreen' : ctr[0] > 0.05 ? 'glass_front_doors' : 'glass_tinted';
        if (!isGlass && ctr[0] < -2.09 && ctr[0] > -2.19 && Math.abs(Math.abs(ctr[2]) - 0.61) < 0.04 && Math.abs(ctr[1] - 0.77) < 0.03) name = 'sk_tail';
        if (name === 'sk_tail' || name === 'sk_lamp') { // lay our clean lamp drawings over the lens, following it round the corner
          const s = [], y = []; for (let i = 0; i < h.pos.length; i += 3) { s.push(Math.abs(h.pos[i + 2]) - Math.abs(h.pos[i]) * (name === 'sk_lamp' ? 0.8 : 1)); y.push(h.pos[i + 1]); } const [s0, s1, y0, y1] = [Math.min(...s), Math.max(...s), Math.min(...y), Math.max(...y)]; h.uv = s.flatMap((v, i) => [(v - s0) / (s1 - s0), 1 - (y[i] - y0) / (y1 - y0)]); }
        if (!isGlass && Math.abs(ctr[2]) < 0.45 && ctr[0] > -1.3 && ctr[0] < 0.72 && ctr[1] > 0.6 && ctr[1] < 1.29 && (ctr[1] < 1.02 || Math.abs(ctr[2]) > 0.3 || ctr[0] > 0 && ctr[0] < 0.3)) continue; // its own seats, dashboard and wheel are full of holes: the v3 cabin goes in instead
        h.info = { kind, A: +(A / 2).toFixed(3), c: ctr.map((v) => +v.toFixed(2)), n: idx.length / 3, glass: isGlass }; if (process.env.SK_DEBUG && A > 0.02) console.log(name, JSON.stringify(h.info)); parts.push([name, h]);
      }
    }
  });
  mats.set('sk_tail', await picture('L_tail', await art.tail())); mats.set('sk_lamp', await picture('L_head', await art.headlamp()));
  const boot = parts.filter(([n]) => n === 'paint').map(([, h]) => h); // rearmost painted surface at a given height and side
  const hit = (y, z) => { let x = 0; for (const h of boot) for (let i = 0; i < h.idx.length; i += 3) { const [A, B, C] = [0, 1, 2].map((k) => h.idx[i + k] * 3).map((o) => [h.pos[o], h.pos[o + 1], h.pos[o + 2]]); if (Math.min(A[0], B[0], C[0]) > -2.05) continue; const d = (B[2] - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (B[1] - A[1]); if (Math.abs(d) < 1e-9) continue; const u = ((z - A[2]) * (C[1] - A[1]) - (C[2] - A[2]) * (y - A[1])) / d, v = ((B[2] - A[2]) * (y - A[1]) - (z - A[2]) * (B[1] - A[1])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) x = Math.min(x, A[0] + u * (B[0] - A[0]) + v * (C[0] - A[0])); } return x || -2.18; };
  for (const [name, mat, base, y0, y1] of [['nexia_letters', 'letters', -2.193, 0.7475, 0.72], ['badge_rear', 'badge', -2.171, 0.9335, 0.9]]) for (const q of v2) if (q.name === name) { const memo = new Map(); add('body', mats.get(mat), q, (p) => { const y = y1 + (p[1] - y0), k = Math.round(y * 60) + ',' + Math.round(p[2] * 30); if (!memo.has(k)) memo.set(k, hit(y, p[2])); return [memo.get(k) + p[0] - base, y, p[2]]; }); }
  const shell = parts.filter(([, h]) => h.info.A > 0.05);
  let front = 0, rear = 0; for (const [, h] of shell) for (let i = 0; i < h.idx.length; i += 3) for (let u = 0; u <= 1; u += 0.125) for (let v = 0; u + v <= 1; v += 0.125) { const [A, B, C] = [0, 1, 2].map((k) => h.idx[i + k] * 3), at = (k) => h.pos[A + k] + u * (h.pos[B + k] - h.pos[A + k]) + v * (h.pos[C + k] - h.pos[A + k]); if (Math.abs(at(1) - 0.43) < 0.055 && Math.abs(at(2)) < 0.26) { front = Math.max(front, at(0)); if (at(1) > 0.4) rear = Math.min(rear, at(0)); } } // where the bumper is behind the number plate
  for (const [n, h] of parts) add('body', mats.get(n), h); parts.length = 0;
  plateAt('plate_rear', [rear - 0.012, 0.44], 0); plateAt('plate_front', [front + 0.012, 0.43], 0);
}
const parts = [];
