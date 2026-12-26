// Small surface-modelling kit: smooth curves, spline surfaces, and panels cut out of them with real gaps and bevelled edges.
import earcut from 'earcut';
export const V = { add: (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: (a) => Math.hypot(...a), norm: (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, mix: (a, b, t) => a.map((v, i) => v + (b[i] - v) * t) };
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** natural cubic spline through [x, y] keys */
export function spline(keys) {
  const k = [...keys].sort((a, b) => a[0] - b[0]), n = k.length, h = [], al = [0], l = [1], mu = [0], z = [0], c = Array(n).fill(0), b = [], d = [];
  for (let i = 0; i < n - 1; i++) h[i] = k[i + 1][0] - k[i][0];
  for (let i = 1; i < n - 1; i++) al[i] = (3 / h[i]) * (k[i + 1][1] - k[i][1]) - (3 / h[i - 1]) * (k[i][1] - k[i - 1][1]);
  for (let i = 1; i < n - 1; i++) { l[i] = 2 * (k[i + 1][0] - k[i - 1][0]) - h[i - 1] * mu[i - 1]; mu[i] = h[i] / l[i]; z[i] = (al[i] - h[i - 1] * z[i - 1]) / l[i]; }
  for (let j = n - 2; j >= 0; j--) { c[j] = (z[j] || 0) - (mu[j] || 0) * c[j + 1]; b[j] = (k[j + 1][1] - k[j][1]) / h[j] - (h[j] * (c[j + 1] + 2 * c[j])) / 3; d[j] = (c[j + 1] - c[j]) / (3 * h[j]); }
  return (x) => { let j = 0; while (j < n - 2 && x > k[j + 1][0]) j++; const t = x - k[j][0]; if (x > k[n - 1][0]) { const T = h[n - 2], s = b[n - 2] + 2 * c[n - 2] * T + 3 * d[n - 2] * T * T; return k[n - 1][1] + s * (x - k[n - 1][0]); } if (x < k[0][0]) return k[0][1] + b[0] * t; return k[j][1] + t * (b[j] + t * (c[j] + t * d[j])); };
}
/** curve through points, parameterised by arc length (extends straight past the ends) */
export function curve(pts) {
  const d = [0]; for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.sqrt(Math.hypot(...pts[i].map((v, k) => v - pts[i - 1][k])))); const f = pts[0].map((_, k) => spline(pts.map((p, i) => [d[i], p[k]]))); const N = 800, S = [], L = [0];
  for (let i = 0; i <= N; i++) { S.push(f.map((g) => g((d[d.length - 1] * i) / N))); if (i) L.push(L[i - 1] + Math.hypot(...S[i].map((v, k) => v - S[i - 1][k]))); }
  const fn = (s) => { if (s <= 0) { const e = S[1].map((v, k) => (v - S[0][k]) / L[1]); return S[0].map((v, k) => v + e[k] * s); } if (s >= L[N]) { const e = S[N].map((v, k) => (v - S[N - 1][k]) / (L[N] - L[N - 1])); return S[N].map((v, k) => v + e[k] * (s - L[N])); } let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (L[m] <= s) a = m; else b = m; } return V2mix(S[a], S[b], (s - L[a]) / (L[b] - L[a])); };
  fn.length_ = L[N]; return fn;
}
const V2mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** clamped cubic B-spline over control points, t in 0..1: very smooth, no wiggles */
export function bspline(P, t) {
  const n = P.length - 1, m = n - 2, kn = (i) => clamp(i - 3, 0, m), x = clamp(t, 0, 1) * m, k = Math.min(n, Math.floor(x) + 3); const d = []; for (let j = 0; j < 4; j++) d.push(P[j + k - 3].slice());
  for (let r = 1; r < 4; r++) for (let j = 3; j >= r; j--) { const a = kn(j + k - 3), b = kn(j + 1 + k - r), q = b > a ? (x - a) / (b - a) : 0; d[j] = d[j].map((v, i) => d[j - 1][i] * (1 - q) + v * q); } return d[3];
}

/** triangle soup per material, mirrored left/right on request */
export class Mesh {
  parts = new Map();
  get(m) { if (!this.parts.has(m)) this.parts.set(m, { pos: [], nrm: [], uv: [], idx: [] }); return this.parts.get(m); }
  vert(m, p, n, uv = [0, 0]) { const g = this.get(m); g.pos.push(...p); g.nrm.push(...V.norm(n)); g.uv.push(...uv); return g.pos.length / 3 - 1; }
  /** adds a triangle, turning it to face its normals */
  tri(m, a, b, c) { const g = this.get(m), P = (i) => g.pos.slice(i * 3, i * 3 + 3), N = (i) => g.nrm.slice(i * 3, i * 3 + 3); const f = V.cross(V.sub(P(b), P(a)), V.sub(P(c), P(a))); if (V.len(f) < 1e-12) return; const n = V.add(V.add(N(a), N(b)), N(c)); if (f[0] * n[0] + f[1] * n[1] + f[2] * n[2] < 0) [b, c] = [c, b]; g.idx.push(a, b, c); }
  grid(m, f, nu, nv, { flip = 1, uv } = {}) { const id = []; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = i / nu, v = j / nv; id.push(this.vert(m, f(u, v), normalOf(f, u, v, flip), uv ? uv(u, v) : [u, v])); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j; this.tri(m, id[a], id[a + 1], id[a + nv + 2]); this.tri(m, id[a], id[a + nv + 2], id[a + nv + 1]); } }
  box(m, c, s, { r = 0.2, yaw = 0, pitch = 0, n = 10 } = {}) { // rounded block (superellipsoid); r: 0 sharp .. 1 round
    const e = clamp(r, 0.08, 1), pw = (v) => Math.sign(v) * Math.abs(v) ** e, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const ang = (t, k) => { const q = t * k, w = Math.floor(q), fr = q - w; return ((w + 0.5 - 0.5 * Math.sign(0.5 - fr) * Math.abs(1 - 2 * fr) ** 1.6) * Math.PI) / 2; };
    this.grid(m, (u, v) => { const a = ang(u, 4), b = ang(v, 2) - Math.PI / 2; let x = (pw(Math.cos(b)) * pw(Math.cos(a)) * s[0]) / 2, y = (pw(Math.sin(b)) * s[1]) / 2, z = (pw(Math.cos(b)) * pw(Math.sin(a)) * s[2]) / 2; [x, y] = [x * cp - y * sp, x * sp + y * cp];[x, z] = [x * cy + z * sy, -x * sy + z * cy]; return [c[0] + x, c[1] + y, c[2] + z]; }, n * 4, n * 2, { flip: -1 });
  }
  tube(m, pts, r, k = 8) { const c = curve(pts), L = c.length_, n = Math.max(2, Math.ceil(L / 0.02)); this.grid(m, (u, v) => { const p = c(u * L), t = V.norm(V.sub(c(u * L + 1e-3), c(u * L - 1e-3))); const a = V.norm(V.cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), b = V.cross(t, a), q = v * Math.PI * 2; return V.add(V.add(p, a, Math.cos(q) * r), b, Math.sin(q) * r); }, n, k, { flip: 1 }); }
  mirror(from) { for (const [m, g] of from.parts) { const t = this.get(m), b = t.pos.length / 3; for (let i = 0; i < g.pos.length; i += 3) { t.pos.push(g.pos[i], g.pos[i + 1], -g.pos[i + 2]); t.nrm.push(g.nrm[i], g.nrm[i + 1], -g.nrm[i + 2]); } t.uv.push(...g.uv); for (let i = 0; i < g.idx.length; i += 3) t.idx.push(b + g.idx[i], b + g.idx[i + 2], b + g.idx[i + 1]); } }
  merge(from) { for (const [m, g] of from.parts) { const t = this.get(m), b = t.pos.length / 3; for (const k of ['pos', 'nrm', 'uv']) for (const v of g[k]) t[k].push(v); for (const i of g.idx) t.idx.push(b + i); } }
}
export function normalOf(f, u, v, flip = 1, e = 2e-3) { const n = V.cross(V.sub(f(u + e, v), f(u - e, v)), V.sub(f(u, v + e), f(u, v - e))); return V.norm(n.map((q) => q * flip)); }

/** polygon with rounded corners: points are [x, y, radius] */
export function rounded(pts, def = 0.02) {
  const out = [], n = pts.length; for (let i = 0; i < n; i++) { const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], r = p[2] ?? def; const da = [a[0] - p[0], a[1] - p[1]], db = [b[0] - p[0], b[1] - p[1]], la = Math.hypot(...da), lb = Math.hypot(...db); const ang = Math.acos(clamp((da[0] * db[0] + da[1] * db[1]) / (la * lb), -1, 1)); const t = Math.min(r / Math.tan(ang / 2), la * 0.49, lb * 0.49); if (r < 1e-4 || ang > 3.05) { out.push([p[0], p[1]]); continue; } const A = [p[0] + (da[0] / la) * t, p[1] + (da[1] / la) * t], C = [p[0] + (db[0] / lb) * t, p[1] + (db[1] / lb) * t]; for (let k = 0; k <= 6; k++) { const q = k / 6; out.push([A[0] * (1 - q) ** 2 + 2 * p[0] * q * (1 - q) + C[0] * q * q, A[1] * (1 - q) ** 2 + 2 * p[1] * q * (1 - q) + C[1] * q * q]); } } return out;
}
export const areaOf = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
export const resample = (r, st) => { const o = []; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-6) continue; const n = Math.max(1, Math.ceil(l / st)); for (let k = 0; k < n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return o; };
/** move a closed counter-clockwise outline inwards by d */
export const inset = (r, d) => r.map((p, i) => { const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]; let u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]]; const lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1; const n1 = [-u[1] / lu, u[0] / lu], n2 = [-v[1] / lv, v[0] / lv]; let n = [n1[0] + n2[0], n1[1] + n2[1]]; const l = Math.hypot(...n) || 1; n = [n[0] / l, n[1] / l]; const k = Math.min(2.2, 1 / Math.max(0.3, n[0] * n1[0] + n[1] * n1[1])); return [p[0] + n[0] * d * k, p[1] + n[1] * d * k]; });
const clipCell = (poly, x0, y0, x1, y1) => { let p = poly; for (const [ax, v, s] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) { const o = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], da = (a[ax] - v) * s, db = (b[ax] - v) * s; if (da >= 0) o.push(a); if (da * db < 0) { const t = da / (da - db); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } p = o; if (p.length < 3) return []; } return p; };

/**
 * Cuts a panel out of surface f(p, q). Outline and holes are in surface coordinates; `m` converts them to metres.
 * Gives it a small gap, a rounded edge, a returned flange, and a dark strip under the gap.
 */
export function panel(mesh, mat, f, outline, { flip = 1, m = [1, 1], holes = [], gap = 0.0022, bevel = 0.003, cell = 0.035, lift = 0, dark = 'gap', flange = 0.014, uv } = {}) {
  const toM = (r) => r.map((p) => [p[0] * m[0], p[1] * m[1]]), F = (a, b) => f(a / m[0], b / m[1]);
  if (Array.isArray(flip)) { const c = toM(outline).reduce((s, p, _, r) => [s[0] + p[0] / r.length, s[1] + p[1] / r.length], [1e-3, 0]), e = 1e-3, n = V.cross(V.sub(F(c[0] + e, c[1]), F(c[0] - e, c[1])), V.sub(F(c[0], c[1] + e), F(c[0], c[1] - e))); flip = n[0] * flip[0] + n[1] * flip[1] + n[2] * flip[2] < 0 ? -1 : 1; } // face this way
  const N = (a, b) => { const e = 1e-3; const n = V.cross(V.sub(F(a + e, b), F(a - e, b)), V.sub(F(a, b + e), F(a, b - e))); return V.norm(n.map((v) => v * flip)); }; const at = (p, d) => V.add(F(p[0], p[1]), N(p[0], p[1]), lift - d);
  let out = resample(toM(outline), 0.018); if (areaOf(out) < 0) out.reverse(); const hs = holes.map((h) => { const r = resample(toM(h), 0.018); if (areaOf(r) > 0) r.reverse(); return r; });
  const inner = inset(out, gap + bevel), innerH = hs.map((h) => inset(h, gap + bevel));
  const xs = inner.map((p) => p[0]), ys = inner.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), U = uv || ((a, b) => [(a - x0) / (x1 - x0), (b - y0) / (y1 - y0)]);
  const cache = new Map(), vid = (p) => { const k = Math.round(p[0] * 2e5) + ',' + Math.round(p[1] * 2e5); let i = cache.get(k); if (i === undefined) cache.set(k, (i = mesh.vert(mat, at(p, 0), N(p[0], p[1]), U(p[0], p[1])))); return i; };
  const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), ny = Math.max(1, Math.ceil((y1 - y0) / cell)), cx = (x1 - x0) / nx, cy = (y1 - y0) / ny;
  // cut into triangles first, then slice every triangle along the grid so it can follow the curve
  const all = [inner, ...innerH].flat(), holeAt = []; { let n = inner.length; for (const h of innerH) { holeAt.push(n); n += h.length; } } const T = earcut(all.flat(), holeAt);
  for (let t = 0; t < T.length; t += 3) {
    const tr = [all[T[t]], all[T[t + 1]], all[T[t + 2]]], lim = (k, o, c, n, f) => clamp(Math.floor((f(...tr.map((p) => p[k])) - o) / c), 0, n - 1); const i0 = lim(0, x0, cx, nx, Math.min), i1 = lim(0, x0, cx, nx, Math.max), j0 = lim(1, y0, cy, ny, Math.min), j1 = lim(1, y0, cy, ny, Math.max);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = clipCell(tr, x0 + i * cx, y0 + j * cy, x0 + (i + 1) * cx + 1e-9, y0 + (j + 1) * cy + 1e-9); for (let k = 1; k + 1 < c.length; k++) { const [a, b, d] = [c[0], c[k], c[k + 1]]; if (Math.abs((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])) < 1e-10) continue; mesh.tri(mat, vid(a), vid(b), vid(d)); } }
  }
  for (const r of [out, ...hs]) {
    const rings = [[gap + bevel, 0, 0], [gap + bevel * 0.35, bevel * 0.28, 0.5], [gap, bevel, 0.93], [gap, flange, 1]].map(([d, h, w]) => { const q = inset(r, d); return q.map((p, i) => { const n = N(p[0], p[1]), o = r[i], pi = inset1(r, i); const s = V.norm(V.sub(F(o[0] - pi[0] * 0.004, o[1] - pi[1] * 0.004), F(o[0] + pi[0] * 0.004, o[1] + pi[1] * 0.004))); return mesh.vert(mat, at(p, h), V.add(n.map((v) => v * (1 - w)), s, w), U(p[0], p[1])); }); });
    for (let k = 0; k < 3; k++) for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; mesh.tri(mat, rings[k][i], rings[k][j], rings[k + 1][j]); mesh.tri(mat, rings[k][i], rings[k + 1][j], rings[k + 1][i]); }
    if (dark) { const a = inset(r, gap + 0.012), b = inset(r, -0.008), A = a.map((p) => mesh.vert(dark, at(p, flange * 0.8), N(...p))), B = b.map((p) => mesh.vert(dark, at(p, flange * 0.8), N(...p))); for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length; mesh.tri(dark, A[i], A[j], B[j]); mesh.tri(dark, A[i], B[j], B[i]); } }
  }
}
const inset1 = (r, i) => { const n = r.length, a = r[(i + n - 1) % n], b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
/** strip following a surface: path in surface coordinates, raised with a rounded face */
export function strip(mesh, mat, f, path, width, height, { flip = 1, m = [1, 1], n = 60 } = {}) { const c = curve(path.map((p) => [p[0] * m[0], p[1] * m[1]])), L = c.length_, F = (a, b) => f(a / m[0], b / m[1]); const g = (u, v) => { const w = clamp(u, 0, 1), p = c(w * L), a = c(w * L - 1e-3), b = c(w * L + 1e-3), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = v * 2 - 1, o = (t * width) / 2, h = height * (1 - Math.abs(t) ** 5) * (1 - Math.abs(2 * w - 1) ** 60) - 0.001; const q = [p[0] - ((b[1] - a[1]) / l) * o, p[1] + ((b[0] - a[0]) / l) * o], e = 1e-3; const nn = V.norm(V.cross(V.sub(F(q[0] + e, q[1]), F(q[0] - e, q[1])), V.sub(F(q[0], q[1] + e), F(q[0], q[1] - e))).map((k) => k * flip)); return V.add(F(q[0], q[1]), nn, h); }; mesh.grid(mat, g, Math.max(4, Math.min(n, Math.ceil(L / 0.02))), 10, { flip }); }
