// Small mesh toolbox used to turn the downloaded car models into game cars.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** whole model as pieces {mat, name, path, pos, nrm, uv, idx} in world space (typed arrays) */
export async function load(file) {
  const doc = await io.read(file), out = []; const scene = doc.getRoot().getDefaultScene() || doc.getRoot().listScenes()[0];
  scene.traverse((n) => {
    const mesh = n.getMesh(); if (!mesh) return; const path = []; for (let p = n; p; p = p.getParentNode()) path.push(p.getName()); const m = n.getWorldMatrix();
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]), flip = det < 0;
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue; const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0'), I = prim.getIndices(), c = P.getCount();
      const pos = new Float32Array(c * 3), nrm = new Float32Array(c * 3), uv = new Float32Array(c * 2), p = [], q = [0, 1, 0], u = [0, 0]; const it = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9], m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]].map((v) => v * Math.sign(det));
      for (let i = 0; i < c; i++) {
        P.getElement(i, p); N?.getElement(i, q); U?.getElement(i, u); for (let r = 0; r < 3; r++) pos[i * 3 + r] = m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
        const v = [it[0] * q[0] + it[3] * q[1] + it[6] * q[2], it[1] * q[0] + it[4] * q[1] + it[7] * q[2], it[2] * q[0] + it[5] * q[1] + it[8] * q[2]], l = Math.hypot(...v) || 1; nrm[i * 3] = v[0] / l; nrm[i * 3 + 1] = v[1] / l; nrm[i * 3 + 2] = v[2] / l; uv[i * 2] = u[0]; uv[i * 2 + 1] = u[1];
      }
      const n2 = I ? I.getCount() : c, idx = new Uint32Array(n2); for (let i = 0; i + 2 < n2; i += 3) { const a = I ? I.getScalar(i) : i, b = I ? I.getScalar(i + 1) : i + 1, d = I ? I.getScalar(i + 2) : i + 2; idx[i] = a; idx[i + 1] = flip ? d : b; idx[i + 2] = flip ? b : d; }
      if (!N) for (let i = 0; i < n2; i += 3) { const [a, b, d] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3], e = [0, 1, 2].map((k) => pos[b + k] - pos[a + k]), f = [0, 1, 2].map((k) => pos[d + k] - pos[a + k]), g = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...g) || 1; for (const v of [a, b, d]) for (let k = 0; k < 3; k++) nrm[v + k] = g[k] / l; }
      out.push({ mat: prim.getMaterial(), name: n.getName(), path, pos, nrm, uv, idx });
    }
  });
  return { doc, pieces: out };
}
export const bounds = (pieces) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const { pos, idx } of pieces) for (const j of idx) for (let k = 0; k < 3; k++) { const v = pos[j * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; } return { lo, hi }; };

/** software renderer: orthographic view along -dir, returns depth and triangle id per pixel */
export function raster(tris, dir, up, half, centre, size, persp = null) {
  const L = Math.hypot(...dir), f = dir.map((v) => v / L), cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const r = nm(cr(up, f)), u = cr(f, r), depth = new Float32Array(size * size).fill(-1e9), id = new Int32Array(size * size).fill(-1), k = size / 2 / half, n = tris.length / 9; const X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0];
  for (let t = 0; t < n; t++) {
    let skip = false; for (let c = 0; c < 3; c++) { const o = t * 9 + c * 3, a = tris[o] - centre[0], b = tris[o + 1] - centre[1], d = tris[o + 2] - centre[2]; let x = a * r[0] + b * r[1] + d * r[2], y = a * u[0] + b * u[1] + d * u[2], z = a * f[0] + b * f[1] + d * f[2]; if (persp) { if (z > -0.03) { skip = true; break; } x = (x / -z) * half; y = (y / -z) * half; } X[c] = size / 2 + x * k; Y[c] = size / 2 - y * k; Z[c] = z; }
    if (skip) continue; const x0 = Math.max(0, Math.ceil(Math.min(X[0], X[1], X[2]) - 0.5)), x1 = Math.min(size - 1, Math.floor(Math.max(X[0], X[1], X[2]) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(Y[0], Y[1], Y[2]) - 0.5)), y1 = Math.min(size - 1, Math.floor(Math.max(Y[0], Y[1], Y[2]) - 0.5)); if (x1 < x0 || y1 < y0) continue;
    const D = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(D) < 1e-9) continue;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const px = x + 0.5 - X[0], py = y + 0.5 - Y[0], b = (px * (Y[2] - Y[0]) - py * (X[2] - X[0])) / D, c = (py * (X[1] - X[0]) - px * (Y[1] - Y[0])) / D; if (b < 0 || c < 0 || b + c > 1) continue; const z = Z[0] + b * (Z[1] - Z[0]) + c * (Z[2] - Z[0]), q = y * size + x; if (z > depth[q]) { depth[q] = z; id[q] = t; } }
  }
  return { depth, id };
}
export const triSoup = (pieces) => { let n = 0; for (const p of pieces) n += p.idx.length; const t = new Float32Array(n * 3), owner = new Int32Array(n / 3); let o = 0; pieces.forEach((p, k) => { for (let i = 0; i < p.idx.length; i++) { const j = p.idx[i] * 3; t[o * 3] = p.pos[j]; t[o * 3 + 1] = p.pos[j + 1]; t[o * 3 + 2] = p.pos[j + 2]; if (i % 3 === 0) owner[o / 3] = k; o++; } }); return { t, owner }; };
/** quick shaded picture for checking */
export async function picture(pieces, dir, half, centre, size = 360, colour = (p) => (p.mat?.getBaseColorFactor() ?? [1, 1, 1]).slice(0, 3).map((v) => v ** 0.4545)) {
  const { t, owner } = triSoup(pieces), { id } = raster(t, dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], half, centre, size), buf = Buffer.alloc(size * size * 3, 150), cols = pieces.map(colour), L = [0.4, 0.8, 0.45];
  for (let q = 0; q < id.length; q++) { const k = id[q]; if (k < 0) continue; const o = k * 9, e = [0, 1, 2].map((c) => t[o + 3 + c] - t[o + c]), f = [0, 1, 2].map((c) => t[o + 6 + c] - t[o + c]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) || 1, s = 0.35 + 0.65 * Math.abs((n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / l), c = cols[owner[k]]; for (let i = 0; i < 3; i++) buf[q * 3 + i] = Math.min(255, 255 * c[i] * s + 12); }
  return sharp(buf, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
}
