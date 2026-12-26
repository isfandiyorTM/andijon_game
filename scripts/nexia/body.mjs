// Daewoo Nexia (N100) drawn from scratch. Metres; x forward, y up, z to the right; wheels at x = +-1.26.
import { V, clamp, smooth, spline, curve, bspline, Mesh, panel, strip, rounded, areaOf, resample, inset } from './kernel.mjs';

// ---------- master lines
const zMax = spline([[1.85, 0.712], [1.6, 0.772], [1.3, 0.803], [0.9, 0.819], [0.3, 0.829], [-0.3, 0.831], [-1.0, 0.828], [-1.6, 0.815], [-1.85, 0.803], [-2.0, 0.782], [-2.2, 0.72]]);
const top = spline([[1.85, 0.768], [1.6, 0.836], [1.3, 0.888], [0.95, 0.925], [0.72, 0.926], [0.3, 0.921], [-0.3, 0.922], [-0.9, 0.93], [-1.35, 0.95], [-1.68, 0.986], [-1.9, 0.995], [-2.2, 0.978]]);
const topZ = spline([[1.85, 0.565], [1.6, 0.632], [1.3, 0.672], [0.95, 0.705], [0.72, 0.738], [0.3, 0.752], [-0.3, 0.756], [-0.9, 0.752], [-1.35, 0.735], [-1.68, 0.69], [-1.9, 0.658], [-2.2, 0.63]]);
const edgeY = spline([[0.74, 0.93], [0.6, 1.035], [0.45, 1.145], [0.3, 1.25], [0.19, 1.318], [0.05, 1.35], [-0.4, 1.36], [-0.85, 1.352], [-1.06, 1.326], [-1.2, 1.262], [-1.4, 1.155], [-1.55, 1.07], [-1.7, 0.99]]);
const edgeZ = spline([[0.74, 0.7], [0.6, 0.664], [0.45, 0.626], [0.3, 0.588], [0.19, 0.564], [0.05, 0.552], [-0.4, 0.55], [-0.85, 0.546], [-1.06, 0.545], [-1.2, 0.553], [-1.4, 0.585], [-1.55, 0.615], [-1.7, 0.655]]);

// ---------- body side: section at each x from sill to shoulder
const sideCtl = (x) => { const Z = zMax(x), T = top(x), G = topZ(x), k = T - 0.6; return [[Z - 0.055, 0.235], [Z - 0.03, 0.3], [Z - 0.004, 0.42], [Z + 0.004, 0.53], [Z + 0.002, 0.6 + k * 0.18], [Z - 0.012, 0.6 + k * 0.45], [Z - 0.03, T - 0.085], [Z - 0.03 - (Z - 0.03 - G) * 0.32, T - 0.012], [G + (Z - G) * 0.22, T - 0.001], [G, T]]; };
const SV = 0.92; // rough length of the section in metres
// behind x = -2.0 the first number means distance round the rear corner, so the wing wraps onto the back of the car above the lamp
const WR = -2.0, WZ = 0.637;
export const side = (x, q) => {
  if (x >= WR) { const [z, y] = bspline(sideCtl(x), q / SV); return [x, y, z]; }
  const d = WR - x, a0 = wrap.a0, [xc, zc] = tailC(a0 - d), k = clamp(d / wrap.len, 0, 1), [z, y0] = bspline(sideCtl(WR), q / SV), Z = zMax(WR), g = topZ(WR), g1 = g + (WZ - g) * k, z1 = Math.max(g1 + 0.002, zc + (Z - tailC(a0)[1]) * (1 - k)), y = y0 + (top(clamp(xc, -2.2, 0)) - top(WR)) * smooth(0.8, 0.98, y0);
  return [xc + 0.085 * clamp(y - 0.63, 0, 0.3) * smooth(0, 0.06, d), y, g1 + ((z - g) * (z1 - g1)) / (Z - g)];
};
const qAt = (x, y) => { let a = 0, b = SV; for (let i = 0; i < 26; i++) { const m = (a + b) / 2; if (side(x, m)[1] < y) a = m; else b = m; } return (a + b) / 2; };
const S = (pts) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if (a[2] === 'top') { o.push([a[0], SV]); } else o.push([a[0], qAt(a[0], a[1])]); const n = Math.ceil(Math.hypot(b[0] - a[0], (b[1] ?? 0.9) - (a[1] ?? 0.9)) / 0.03); for (let k = 1; k < n; k++) { const t = k / n; if (a[2] === 'top' && b[2] === 'top') o.push([a[0] + (b[0] - a[0]) * t, SV]); else { const ya = a[2] === 'top' ? top(a[0]) - 0.002 : a[1], yb = b[2] === 'top' ? top(b[0]) - 0.002 : b[1], x = a[0] + (b[0] - a[0]) * t; o.push([x, qAt(x, ya + (yb - ya) * t)]); } } } return o; };
const arch = (cx, a0, a1, rx = 0.352, ry = 0.362) => { const o = []; for (let i = 0; i <= 26; i++) { const a = ((a0 + ((a1 - a0) * i) / 26) * Math.PI) / 180; o.push([cx + Math.cos(a) * rx, 0.3 + Math.sin(a) * ry]); } return o; };

// ---------- greenhouse side: from the belt line up to the roof rail
const GV = 0.45;
const green = (x, q) => { const t = q / GV, a = [top(x), topZ(x)], b = [edgeY(x), edgeZ(x)], h = Math.max(0, b[0] - a[0]); const w = Math.sin(clamp(t, 0, 1) * Math.PI) * 0.055 * h; return [x, a[0] + h * t + w * 0.1, a[1] + (b[1] - a[1]) * t + w]; };
const gq = (x, y) => ((y - top(x)) / Math.max(0.004, edgeY(x) - top(x))) * GV;
const G = (pts) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02)); for (let k = 0; k < n; k++) { const t = k / n, x = a[0] + (b[0] - a[0]) * t; o.push([x, clamp(gq(x, a[1] + (b[1] - a[1]) * t), 0, GV)]); } } return o; };

// ---------- surfaces across the car, s = -1..1 from left to right
const ws = (u) => clamp(Math.abs(u), 0, 1.2);
const glassPatch = (bot, topc, bulge) => (s, t) => { const a = ws(s), A = bot(a), B = topc(a), k = 4 * t * (1 - t) * bulge * (1 - a * a * 0.5); return [A[0] + (B[0] - A[0]) * t + k * 0.55 * Math.sign(A[0] - B[0]), A[1] + (B[1] - A[1]) * t + k * 0.83, (A[2] + (B[2] - A[2]) * t) * Math.sign(s || 1)]; };
const X = { wsTop: 0.19, wsBot: 0.74, blTop: -1.06, blBot: -1.68 };
const wsb = (a) => [0.945 - 0.205 * a ** 2.6, 0.948 - 0.018 * a ** 2, edgeZ(X.wsBot) * a], wst = (a) => [0.236 - 0.046 * a ** 2.4, 1.383 - 0.065 * a ** 2.2, edgeZ(X.wsTop) * a];
const blb = (a) => [-1.745 + 0.065 * a ** 2.4, 1.05 - 0.05 * a ** 2.2, edgeZ(X.blBot) * a], blt = (a) => [-1.125 + 0.065 * a ** 2.4, 1.372 - 0.046 * a ** 2.2, edgeZ(X.blTop) * a];
const roofC = spline([[0.26, 1.379], [0.1, 1.398], [-0.15, 1.411], [-0.45, 1.415], [-0.8, 1.406], [-1.0, 1.39], [-1.14, 1.369]]);
const roof = (s, t) => { const a = ws(s), f = wst(a)[0], r = blt(a)[0], x = f + (r - f) * t, e = edgeY(x), z = edgeZ(x), c = roofC(x); return [x, e + (c - e) * (1 - a ** 2.6), z * Math.min(a, 1.2) * Math.sign(s || 1)]; };
const hoodF = (a) => 2.03 - 0.215 * a ** 2.5, hoodR = (a) => 0.985 - 0.09 * a ** 2.4;
const hoodC = spline([[2.05, 0.722], [2.03, 0.74], [1.97, 0.77], [1.85, 0.808], [1.66, 0.856], [1.44, 0.901], [1.2, 0.934], [0.95, 0.957]]);
const hood = (s, t) => { const a = ws(s), x = hoodR(a) + (hoodF(a) - hoodR(a)) * t, xc = hoodR(0) + (hoodF(0) - hoodR(0)) * t, g = topZ(x), c = hoodC(xc), e = top(x); const crease = 0.006 * smooth(0.5, 0.62, a) * (1 - smooth(0.62, 0.95, a)); return [x, c + (e - c) * a ** 2.5 + crease * (1 - t * 0.6), g * a * Math.sign(s || 1)]; };
const lidP = [[-1.76, 1.052], [-1.85, 1.052], [-1.98, 1.044], [-2.09, 1.036], [-2.168, 1.046], [-2.214, 1.02], [-2.186, 0.965], [-2.182, 0.91], [-2.192, 0.85], [-2.202, 0.76], [-2.21, 0.7], [-2.212, 0.64]];
const lampIn = spline([[0.633, 0.43], [0.7, 0.462], [0.78, 0.515], [0.83, 0.558], [0.86, 0.598], [0.876, 0.635]]); // inner edge of the tail lamp
const lidZ = (t) => { const y = bspline(lidP, t)[1] - 0.025 * (1 - smooth(0.6, 0.8, t)); if (t < 0.5 || y > 0.892) return Math.max(0.641, topZ(bspline(lidP, t)[0] + 0.07 * (1 - smooth(0.42, 0.6, t))) - 0.002); const l = lampIn(Math.min(y, 0.876)) - 0.13 * (y - 0.63) - 0.007; return l + (0.641 - l) * smooth(0.876, 0.892, y); };
const lid = (s, t) => { const a = ws(s), [cx, cy] = bspline(lidP, t), z = lidZ(clamp(t, -0.05, 1.05)) * a, deck = 1 - smooth(0.42, 0.6, t), x0 = cx + 0.07 * a ** 2.4 * deck + 0.034 * (1 - deck) * (z / 0.62) ** 2; return [x0, cy - deck * (cy - top(clamp(x0, -2.2, -1.68))) * a ** 2.6 - (1 - deck) * 0.025 * a ** 2 * (1 - smooth(0.6, 0.8, t)), z * Math.sign(s || 1)]; };
// plan curves round the corners, from the centre line outwards; mirrored for the other side
const sym = (pts) => { const c = curve([...pts.slice(1).reverse().map(([x, z]) => [x, -z]), ...pts]), h = c.length_ / 2; const f = (a) => c(a + h); f.half = h; f.find = (test) => { for (let a = 0; a < h; a += 0.002) if (test(f(a))) return a; return h; }; return f; };
const faceC = sym([[2.052, 0], [2.044, 0.16], [2.015, 0.32], [1.96, 0.47], [1.895, 0.6], [1.82, 0.7], [1.715, 0.751], [1.6, 0.776]]);
const face = (a, y) => { const [x, z] = faceC(a), k = y - 0.585, f = 1 - smooth(0.62, 0.77, Math.abs(z)); return [x - k * (0.1 + 0.15 * f), y, z - Math.sign(z) * k * 0.1 * smooth(0.4, 0.75, Math.abs(z))]; };
const fbC = sym([[2.172, 0], [2.162, 0.16], [2.128, 0.32], [2.066, 0.47], [1.968, 0.62], [1.845, 0.732], [1.71, 0.785], [1.58, 0.806], [1.5, 0.818]]);
const rbC = sym([[-2.312, 0], [-2.308, 0.2], [-2.294, 0.42], [-2.262, 0.6], [-2.2, 0.71], [-2.1, 0.775], [-1.95, 0.812], [-1.75, 0.828], [-1.45, 0.838]]);
const bumperSection = (pr) => (t) => bspline(pr, t);
const sweep = (C, sec, sgn) => (a, t) => { const p = C(a), e = 2e-3, A = C(a - e), B = C(a + e), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, n = [((B[1] - A[1]) / l) * sgn, (-(B[0] - A[0]) / l) * sgn], [o, y] = sec(t); return [p[0] + n[0] * o, y, p[1] + n[1] * o]; };
const fbS = bumperSection([[-0.13, 0.592], [-0.07, 0.592], [-0.02, 0.59], [0.002, 0.578], [0.004, 0.545], [0.002, 0.5], [0, 0.45], [-0.008, 0.38], [-0.022, 0.31], [-0.045, 0.255], [-0.08, 0.238], [-0.14, 0.236]]);
const rbS = bumperSection([[-0.13, 0.63], [-0.07, 0.63], [-0.02, 0.628], [0.002, 0.614], [0.004, 0.58], [0.002, 0.53], [0, 0.47], [-0.01, 0.39], [-0.028, 0.32], [-0.05, 0.275], [-0.09, 0.262], [-0.15, 0.262]]);
const fb = sweep(fbC, fbS, 1), rb = sweep(rbC, rbS, -1);
const tailC = sym([[-2.216, 0], [-2.212, 0.2], [-2.2, 0.42], [-2.176, 0.58], [-2.128, 0.7], [-2.075, 0.752], [-1.99, 0.783], [-1.85, 0.802]]);
const tailF = (a, y) => { const [x, z] = tailC(a), k = y - 0.63; return [x + k * 0.085, y, z - Math.sign(z) * k * 0.13]; };

const wrap = { a0: tailC.find((p) => p[0] > WR) }; wrap.len = wrap.a0 - tailC.find((p) => p[1] > WZ);
const tailOut = (y) => tailC.find((p) => p[0] > -1.995 - 0.056 * clamp((y - 0.633) / 0.245, 0, 1)); // outer edge of the tail lamp
const hoodEdge = (z) => { let a = 0, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (hood(m, 1)[2] < z) a = m; else b = m; } return hood((a + b) / 2, 1)[1]; };
const LB = 0.603, faceIn = 0.727, gOut = (y) => 0.338 - (faceIn - y) * 0.4; // lamp bottom, grille outline
const lampC = faceC.find((p) => p[1] > 0.583), lampE = faceC.find((p) => p[0] < 1.705), lampCy = hoodEdge(Math.abs(face(lampC, 0.74)[2])) - 0.011;
const lampCurve = (t) => { const q = (t * Math.PI) / 2; return [lampC + (lampE - lampC) * Math.sin(q), LB + (lampCy - LB) * Math.cos(q) ** 0.75]; }; // leaf-shaped outer end of the headlamp
const yToT = (sec, y) => { let a = 0.2, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (sec(m)[1] > y) a = m; else b = m; } return a; };

export function buildBody() {
  const M = new Mesh(), R = new Mesh(); // M: whole-width parts, R: right side (mirrored to the left)
  const paint = 'paint', sm = { flip: 1 };
  // ---- right side panels (surface (x, q): normal = d/dx x d/dq points outwards with flip -1)
  const so = { flip: 1, m: [1, 1] };
  const dF = 0.892, dM = -0.256, sill = 0.302;
  panel(R, paint, side, S([[1.602, 0.6], ...arch(1.26, 56, 186), [dF, 0.262], [dF, sill + 0.05], [dF + 0.012, 0.6], [dF - 0.004, 0.86], [dF - 0.02, 0, 'top'], [1.812, 0, 'top'], ...Array.from({ length: 15 }, (_, i) => { const [a, y] = lampCurve(i / 14), p = face(a, y); return [p[0], Math.min(y + 0.002, top(p[0]) - 0.003), p[2]]; }).filter((p) => p[2] > 0.598).map(([x, y]) => [x, y])]), so);
  panel(R, paint, side, S([[dF, sill], [dF + 0.012, 0.6], [dF - 0.004, 0.86], [dF - 0.02, 0, 'top'], [dM, 0, 'top'], [dM, sill]]), so);
  const reX = spline([[0.302, -0.878], [0.4, -0.884], [0.5, -0.918], [0.585, -0.99], [0.665, -1.078], [0.76, -1.126], [0.84, -1.135], [0.93, -1.128]]), rearEdge = [[-1.128, 0, 'top'], ...Array.from({ length: 30 }, (_, i) => { const y = 0.915 - (i * (0.915 - sill)) / 29; return [reX(y), y]; })];
  panel(R, paint, side, S([[dM, sill], [dM, 0, 'top'], ...rearEdge]), so);
  panel(R, paint, side, S([[dF, 0.24], [dF, sill], [-0.878, sill], [-0.89, 0.24]]), so); // sill
  panel(R, paint, side, S([[-1.602, 0.6], ...arch(-1.26, 124, 7).slice(0), [-0.9, sill], ...[...rearEdge].reverse(), [WR - wrap.len, 0, 'top'], [WR - wrap.len, 0.875], ...Array.from({ length: 8 }, (_, i) => { const y = 0.875 - i * 0.0353, a = tailOut(y); return [(a < wrap.a0 ? WR - (wrap.a0 - a) : tailC(a)[0]) - 0.006, y]; }), [-1.7, 0.622]]), { ...so, holes: [] });
  // window frames and glass
  const gl = {
    front: [[-0.296, 1.306, 0.03], [-0.05, 1.309, 0.1], [0.13, 1.268, 0.12], [0.4, 1.09, 0.3], [0.602, 0.951, 0.012], [-0.224, 0.951, 0.02]],
    rear: [[-0.862, 1.3, 0.012], [-0.39, 1.308, 0.03], [-0.322, 0.951, 0.02], [-0.862, 0.956, 0.01]],
    vent: [[-0.962, 1.285, 0.02], [-0.902, 1.297, 0.008], [-0.902, 0.957, 0.01], [-1.084, 0.963, 0.014]],
    quarter: [[-1.07, 1.25, 0.018], [-1.18, 0.966, 0.016], [-1.478, 0.991, 0.012]],
  };
  const grow = (p, d) => { const r = resample(rounded(p), 0.02); if (areaOf(r) < 0) r.reverse(); return inset(r, -d); };
  const go = { flip: 1, cell: 0.03 }, frame = (pts, holes) => panel(R, paint, green, G(pts), { ...go, holes: holes.map((h) => G(grow(gl[h], 0.0095))), gap: 0.0018, bevel: 0.0025, flange: 0.01 });
  const aLine = (x) => edgeY(x) - 0.052;
  const E = (x0, x1, d = 0.001) => { const o = []; for (let i = 0; i <= 16; i++) { const x = x0 + ((x1 - x0) * i) / 16; o.push([x, edgeY(x) - d]); } return o; };
  frame([[0.735, 0.9265], ...E(0.72, -1.0), [-1.02, edgeY(-1.02) - 0.022], ...E(-1.0, 0.03, 0.022), [0.16, 1.302], [0.3, aLine(0.3)], [0.5, aLine(0.5)], [0.665, aLine(0.665) + 0.012], [0.68, 0.9265]], []); // A pillar and roof rail
  frame([[0.676, 0.927], [0.66, aLine(0.66) + 0.008], [0.5, aLine(0.5) - 0.004], [0.3, aLine(0.3) - 0.004], [0.16, 1.298], [0.03, edgeY(0.03) - 0.026], ...E(-0.02, -0.326, 0.026), [dM, 0.9225]], ['front']);
  frame([[dM - 0.004, 0.9225], ...E(-0.332, -0.94, 0.026), [-1.0, edgeY(-1.0) - 0.03], [-1.126, 0.938]], ['rear', 'vent']);
  frame([[-1.13, 0.938], [-1.022, edgeY(-1.022) - 0.02], ...E(-1.03, -1.66), [-1.67, 0.988], [-1.5, 0.967], [-1.35, 0.952]], ['quarter']);
  for (const k of Object.keys(gl)) {
    panel(R, 'rubber', green, G(grow(gl[k], 0.011)), { ...go, holes: [G(rounded(gl[k]))], gap: 0, bevel: 0.003, lift: 0.001, dark: null, cell: 0.05 });
    panel(R, k === 'front' ? 'glass_front_doors' : 'glass_tinted', green, G(grow(gl[k], 0.003)), { ...go, gap: 0, bevel: 0.001, lift: -0.004, dark: null, flange: 0.002, cell: 0.05 });
  }
  // inside trim behind the pillar and roof rail, so no daylight shows through the gaps
  R.grid('interior', (u, v) => { const x = 0.7 - u * 2.2, y = edgeY(x) + 0.004 - v * 0.066, p = green(x, clamp(gq(x, y), 0, GV)); return [x, p[1], p[2] - 0.022 + 0.012 * Math.sin(v * Math.PI)]; }, 70, 6, { flip: -1 });
  // ---- side details
  for (const [a, b] of [[0.905, 0.985], [0.88, dM + 0.006], [dM - 0.006, -0.876]]) { const y = 0.525; const P = (d) => [a, (a + b) / 2, b].map((x) => [x, qAt(x, y + d)]); strip(R, 'plastic', side, P(0), 0.044, 0.009, so); strip(R, 'chrome', side, P(0.005), 0.007, 0.0105, so); }
  for (const hx of [-0.148, -1.0]) { const y = 0.79, p = side(hx, qAt(hx, y)); panel(R, 'plastic', side, S(rounded([[hx - 0.082, y - 0.028], [hx + 0.082, y - 0.028], [hx + 0.082, y + 0.028], [hx - 0.082, y + 0.028]], 0.014)), { ...so, lift: 0.0025, dark: null, bevel: 0.004, gap: 0, cell: 0.05 }); R.box('gap', [hx, y - 0.007, p[2] - 0.001], [0.12, 0.026, 0.012], { r: 0.3, n: 5 }); R.box('plastic', [hx, y + 0.011, p[2] + 0.006], [0.134, 0.021, 0.016], { r: 0.4, n: 6 }); }
  { const x = -0.21, p = side(x, qAt(x, 0.745)); R.box('chrome', p, [0.02, 0.02, 0.006], { r: 1, n: 4 }); }
  { const x = 1.0, p = side(x, qAt(x, 0.745)); R.box('lens_amber', p, [0.055, 0.026, 0.012], { r: 0.35, n: 5 }); }
  // mirror
  R.box('plastic', [0.655, 0.985, 0.872], [0.115, 0.115, 0.185], { r: 0.55, yaw: 0.2, n: 10 }); R.box('mirror_glass', [0.601, 0.985, 0.873], [0.012, 0.092, 0.155], { r: 0.4, yaw: 0.2, n: 6 }); R.box('plastic', [0.655, 0.95, 0.765], [0.085, 0.04, 0.09], { r: 0.5, n: 6 });
  panel(R, 'plastic', green, G([[0.735, 0.9275], [0.655, 0.985], [0.6, 0.945], [0.6, 0.9265]]), { ...go, lift: 0.004, gap: 0, dark: null, cell: 0.04, bevel: 0.002 });

  // ---- across the car
  const rect = (a, b, c, d, r = 0.02) => rounded([[a, c], [b, c], [b, d], [a, d]], r);
  panel(M, paint, hood, rect(-0.996, 0.996, 0.012, 0.997, 0.01), { flip: [0, 1, 0], dark: null, m: [0.66, 1.06], cell: 0.04 });
  panel(M, paint, roof, rect(-1, 1, 0.004, 0.996, 0.001), { flip: [0, 1, 0], m: [0.55, 1.3], cell: 0.045, gap: 0, bevel: 0.002, dark: null });
  const ws1 = glassPatch(wsb, wst, 0.022), bl1 = glassPatch(blb, blt, 0.02);
  for (const [f, mat, fl] of [[ws1, 'glass_windscreen', [1, 1, 0]], [bl1, 'glass_tinted', [-1, 1, 0]]]) {
    panel(M, 'rubber', f, rect(-0.998, 0.998, 0.0, 0.998, 0.05), { flip: fl, m: [0.63, 0.78], holes: [rect(-0.955, 0.955, 0.035, 0.965, 0.05)], gap: 0, bevel: 0.002, lift: 0.0015, dark: null });
    panel(M, mat, f, rect(-0.962, 0.962, 0.028, 0.972, 0.05), { flip: fl, m: [0.63, 0.78], gap: 0, bevel: 0.001, dark: null, flange: 0.002, lift: 0.0002 });
  }
  M.grid('plastic_matt', (u, v) => { const s = u * 2 - 1, a = Math.abs(s), A = wsb(a), B = hood(s, 0.004); return [A[0] + (B[0] - A[0]) * v - 0.004, A[1] - 0.012 + (B[1] - A[1] - 0.004) * v, (A[2] + (Math.abs(B[2]) - A[2]) * v) * Math.sign(s || 1)]; }, 50, 4, { flip: -1 }); // cowl
  M.grid('rubber', (u, v) => { const s = (u * 2 - 1) * 0.995, A = bl1(s, 0.02), B = lid(s, 0.02); return V.add(V.mix(A, B, v), [0, -0.007, 0]); }, 50, 3, { flip: 1 }); // seal between rear window and boot
  const seam = (() => { let a = 0.5, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (lid(0, m)[1] > 0.798) a = m; else b = m; } return a; })();
  panel(M, paint, lid, rect(-0.998, 0.998, 0.006, seam - 0.001, 0.012), { flip: [-1, 1, 0], dark: null, m: [0.63, 0.86], cell: 0.035 });
  panel(M, 'garnish', lid, rect(-0.998, 0.998, seam + 0.001, 0.998, 0.012), { flip: [-1, 0, 0], m: [0.6, 0.86], cell: 0.035 });
  R.grid(paint, (u, v) => { const x = -1.58 - u * 0.16; return [x, top(x) - 0.003, 0.63 + (topZ(x) + 0.004 - 0.63) * v]; }, 10, 3, { flip: 1 }); // foot of the rear pillar
  for (const s of [1, -1]) M.tube('rubber', [0.12, -0.2, -0.55, -0.85, -1.02].map((x) => [x, edgeY(x) + 0.006, (edgeZ(x) - 0.018) * s]), 0.006, 6); // roof drip mouldings

  // ---- front face
  const L1 = lampE, ind = faceC.find((p) => p[1] > 0.622), n01 = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
  const lampTop = (a) => hoodEdge(Math.abs(face(a, 0.74)[2])) - 0.011, tEnd = (() => { let y = 0.72; for (let i = 0; i < 6; i++) y = lampTop(gOut(y)); return y; })();
  const lampUV = (a, y) => [clamp((a - gOut(LB)) / (L1 - gOut(LB)), 0, 1), clamp(1 - (y - LB) / 0.165, 0, 1)], lo = { flip: [1, 0, 0], uv: lampUV, cell: 0.03, gap: 0.001, bevel: 0.006, flange: 0.03 };
  const lampYat = (a) => { let p = 0, q = 1; for (let i = 0; i < 24; i++) { const m = (p + q) / 2; if (lampCurve(m)[0] < a) p = m; else q = m; } return lampCurve(p)[1]; };
  const a0 = gOut(LB) + 0.004, a1 = gOut(tEnd) + 0.004;
  panel(R, 'my_headlamp', face, [...n01(12).map((t) => [a0 + (ind - a0) * t, LB]), [ind, lampYat(ind)], ...n01(24).slice(1).map((t) => lampCurve(1 - t)).filter((p) => p[0] < ind - 0.002 && p[0] > lampC + 0.002), ...n01(12).map((t) => { const a = lampC + (a1 - lampC) * t; return [a, lampTop(a)]; })], lo);
  panel(R, 'my_indicator', face, [...n01(6).map((t) => [ind + (L1 - ind) * t, LB]), ...n01(24).slice(1).map((t) => lampCurve(1 - t)).filter((p) => p[0] > ind + 0.002), [ind, lampYat(ind)]], { ...lo, flip: [1, 0, 0.5] });
  M.grid('gap', (u, v) => { const a = (u * 2 - 1) * (L1 + 0.01), p = face(a, 0.585 + v * 0.16); return [p[0] - 0.035, p[1], p[2] * 0.98]; }, 60, 6, { flip: -1 });
  // grille: wide bright frame right up against the lamps, two dividers, slats, badge
  const gT = tEnd - 0.019, gB = 0.617, gIn = (y) => gOut(y) - 0.017;
  panel(M, 'chrome', face, [...n01(20).map((t) => [(t * 2 - 1) * gOut(LB), LB]), ...n01(20).map((t) => { const a = (1 - t * 2) * gOut(tEnd); return [a, lampTop(Math.abs(a))]; })], { flip: [1, 0, 0], holes: [rounded([[-gIn(gB), gB], [gIn(gB), gB], [gIn(gT), gT], [-gIn(gT), gT]], 0.008)], gap: 0.0015, bevel: 0.004, cell: 0.03, flange: 0.009 });
  for (let i = 0; i < 5; i++) { const y = gB + 0.012 + (i * (gT - gB - 0.022)) / 4; M.grid('plastic', (u, v) => { const a = (u * 2 - 1) * (gIn(y) + 0.004), p = face(a, y), t = v * Math.PI * 2; return [p[0] - 0.02 + Math.cos(t) * 0.01, y + Math.sin(t) * 0.0045, p[2]]; }, 24, 8, { flip: -1 }); }
  for (const s of [1, -1]) panel(M, 'chrome', face, [[0.103 * s, gB - 0.004], [0.121 * s, gB - 0.004], [0.181 * s, gT + 0.004], [0.163 * s, gT + 0.004]], { flip: [1, 0, 0], gap: 0, bevel: 0.004, flange: 0.008, dark: null, lift: -0.001 });
  // ---- bumpers with bright line, intakes, fog lamps
  const fEnd = fbC.find((p) => p[0] < 1.6), rEnd = rbC.find((p) => p[0] > -1.6);
  const bump = (f, H, end) => M.grid('plastic_matt', (u, t) => { const lim = end + (f === rb ? 0.1 : 0.03) * smooth(0.75, 0.2, t); return f((u * 2 - 1) * lim, t); }, 120, 30, { flip: f === fb ? 1 : -1 });
  bump(fb, fbC.half, fEnd); bump(rb, rbC.half, rEnd);
  const line = (f, end, t, fl) => M.grid('chrome', (u, v) => { const a = (u * 2 - 1) * (end - 0.005), p = f(a, t + (v - 0.5) * 0.028), c = f(a, t), q = fl * 1; const n = V.norm(V.cross(V.sub(f(a + 2e-3, t), f(a - 2e-3, t)), V.sub(f(a, t + 2e-3), f(a, t - 2e-3))).map((k) => k * q)); return V.add(p, n, 0.0045 * (1 - Math.abs(2 * v - 1) ** 4) - 0.0005 + 0 * c[0]); }, 110, 6, { flip: fl });
  line(fb, fEnd, yToT(fbS, 0.522), 1); line(rb, rEnd, yToT(rbS, 0.538), -1);
  const fo = { flip: [1, 0, 0], m: [1, 0.5], dark: null, gap: 0, cell: 0.03 };
  panel(M, 'gap', fb, rect(-0.31, 0.31, 0.66, 0.79, 0.03), { ...fo, lift: 0.0015, bevel: 0.001, flange: 0.002 });
  for (let i = 0; i < 3; i++) M.grid('plastic', (u, v) => { const p = fb((u * 2 - 1) * 0.3, 0.685 + i * 0.038), t = v * 6.2832; return [p[0] + 0.002 + Math.cos(t) * 0.006, p[1] + Math.sin(t) * 0.004, p[2]]; }, 20, 8, { flip: -1 });
  panel(R, 'gap', fb, rect(0.41, 0.63, 0.65, 0.79, 0.03), { ...fo, lift: 0.0015, bevel: 0.001, flange: 0.002 }); panel(R, 'my_fog', fb, rect(0.44, 0.6, 0.67, 0.77, 0.025), { ...fo, lift: 0.004, bevel: 0.003, flange: 0.004 });

  // ---- tail lamps
  const inA = (y) => { const z = lampIn(clamp(y, 0.633, 0.876)); return tailC.find((p) => p[1] > z); }, outAt = tailOut, outA = outAt(0.633);
  const tl = (y0, y1) => { const o = []; for (let i = 0; i <= 14; i++) { const y = y0 + ((y1 - y0) * i) / 14; o.push([inA(y), y]); } for (let i = 14; i >= 0; i--) { const y = y0 + ((y1 - y0) * i) / 14; o.push([outAt(y), y]); } return o; };
  const tuv = (a, y) => [clamp((a - inA(0.633)) / (outA - inA(0.633)), 0, 1), clamp(1 - (y - 0.633) / 0.243, 0, 1)], to = { flip: [-1, 0, 0.3], uv: tuv, gap: 0.0008, bevel: 0.005, flange: 0.03, cell: 0.025 };
  panel(R, 'my_tail_red', tailF, tl(0.633, 0.782), to); panel(R, 'my_tail_clear', tailF, tl(0.784, 0.875), to);
  M.grid('gap', (u, v) => { const p = tailF((u * 2 - 1) * outA, 0.61 + v * 0.27); return [p[0] + 0.035, p[1], p[2] * 0.975]; }, 50, 6, { flip: 1 });
  // boot trim: lock wing and lock
  const lidAt = (z, y) => { let a = 0.45, b = 1; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (lid(0, m)[1] > y) a = m; else b = m; } const t = (a + b) / 2; return lid(z / lidZ(t), t); };
  // long oval recess across the seam: a raised lip above and below, shaded as a hollow in between
  const SY = lid(0, seam)[1], W = 0.33, up = 0.025, dn = 0.02, oval = (q, v) => { const h = (1 - Math.abs(q) ** 2.1); return SY + (v < 0 ? v * dn : v * up) * h; };
  for (const v of [1, -1]) M.tube('garnish', Array.from({ length: 17 }, (_, i) => { const q = i / 8 - 1; return V.add(lidAt(q * W, oval(q, v)), [-0.0015, 0, 0]); }), v > 0 ? 0.0052 : 0.0036, 8);
  { const id = [], nu = 48, nv = 12; for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const q = (i / nu) * 2 - 1, v = (j / nv) * 2 - 1, p = lidAt(q * W, oval(q, v)); id.push(M.vert('garnish', V.add(p, [-0.0025, 0, 0]), [-1, v * -1.15, q * 0.25])); } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j; M.tri('garnish', id[a], id[a + 1], id[a + nv + 2]); M.tri('garnish', id[a], id[a + nv + 2], id[a + nv + 1]); } }
  M.box('garnish', V.add(lidAt(0, SY), [-0.003, 0, 0]), [0.012, 0.05, 0.06], { r: 1, n: 8 });
  // small DAEWOO low on the right
  { const gl = { D: [[[0, 0], [0, 1], [0.6, 1], [0.8, 0.7], [0.8, 0.3], [0.6, 0], [0, 0]]], A: [[[0, 0], [0, 0.8], [0.2, 1], [0.8, 1], [0.8, 0]], [[0, 0.45], [0.8, 0.45]]], E: [[[0.8, 1], [0, 1], [0, 0], [0.8, 0]], [[0, 0.5], [0.7, 0.5]]], W: [[[0, 1], [0, 0], [0.8, 0], [0.8, 1]], [[0.4, 0], [0.4, 0.8]]], O: [[[0, 0], [0, 1], [0.8, 1], [0.8, 0], [0, 0]]] }; [...'DAEWOO'].forEach((c, i) => { for (const l of gl[c]) for (let k = 1; k < l.length; k++) { const P = (q) => V.add(lidAt(0.29 + (i + q[0]) * 0.0185, 0.652 + q[1] * 0.011), [-0.001, 0, 0]); M.tube('letters', [P(l[k - 1]), P(l[k])], 0.0011, 5); } }); }
  M.box('chrome', V.add(lidAt(0, SY), [-0.008, 0, 0]), [0.008, 0.026, 0.026], { r: 1, n: 6 }); M.box('gap', V.add(lidAt(0, SY), [-0.0118, 0, 0]), [0.002, 0.011, 0.004], { r: 0.3, n: 4 });

  // ---- wipers, aerial, exhaust, underside, wheel wells
  for (const [z0, z1] of [[0.02, 0.5], [-0.52, -0.06]]) { const P = (z, t, h) => { const s = z / 0.66; return V.add(ws1(s, t), [0.02 * h, 0.03 * h, 0]); }; M.tube('plastic', [P(z0, 0.02, 0.6), P((z0 + z1) / 2, 0.05, 1), P(z1, 0.085, 0.7)], 0.005, 6); M.tube('plastic', [P(z0 - 0.02, 0.075, 0.25), P((z0 + z1) / 2, 0.085, 0.25), P(z1 + 0.02, 0.1, 0.25)], 0.004, 6); }
  M.box('plastic', [-0.93, roofC(-0.93) + 0.004, 0], [0.06, 0.02, 0.035], { r: 0.8, n: 6 }); M.tube('plastic', [[-0.93, roofC(-0.93), 0], [-1.05, roofC(-0.93) + 0.05, 0], [-1.17, roofC(-0.93) + 0.1, 0]], 0.0028, 6);
  M.tube('satin', [[-2.0, 0.27, -0.48], [-2.15, 0.27, -0.48], [-2.31, 0.262, -0.48]], 0.024, 14); M.tube('gap', [[-2.05, 0.271, -0.48], [-2.312, 0.263, -0.48]], 0.02, 12);
  M.grid('underbody', (u, v) => [1.72 - u * 3.75, 0.235 + 0.03 * smooth(0.9, 1, u), (v * 2 - 1) * 0.6], 8, 4, { flip: 1 });
  for (const cx of [1.26, -1.26]) { R.grid('liner', (u, v) => { const a = u * Math.PI; return [cx + Math.cos(a) * 0.35, 0.3 + Math.sin(a) * 0.378, 0.5 + v * (zMax(cx) - 0.515)]; }, 26, 2, { flip: -1 }); R.grid('liner', (u, v) => { const a = u * Math.PI; return [cx + Math.cos(a) * 0.35 * v, 0.3 + Math.sin(a) * 0.378 * v, 0.5]; }, 26, 2, { flip: -1 }); }
  R.grid('underbody', (u, v) => [0.9 - u * 1.8, 0.225 + v * 0.02, 0.6 + v * 0.17], 6, 2, { flip: 1 });
  for (const s of [0.3, -0.3]) { const p = hood(s, 0.09); M.box('gap', V.add(p, [0, 0.002, 0]), [0.018, 0.008, 0.012], { r: 0.6, n: 4 }); } // washer jets
  for (const cx of [1.26, -1.26]) R.box('plastic_matt', [cx - 0.37, 0.215, zMax(cx) - 0.125], [0.01, 0.16, 0.16], { r: 0.15, pitch: -0.08, n: 5 }); // mud flaps
  // things only on one side
  { const c = [], x = -1.66, y = 0.8; for (let i = 0; i < 40; i++) c.push([x + Math.cos((i / 40) * 6.2832) * 0.068, y + Math.sin((i / 40) * 6.2832) * 0.068]); strip(M, 'gap', side, [...c, ...c.slice(0, 5)].map(([a, b]) => [a, qAt(a, b)]), 0.003, 0.0012, { ...so, n: 120 }); }
  const L = new Mesh(); L.mirror(R); M.merge(R); M.merge(L);
  return { mesh: M, lidAt, sideAt: (x, y) => side(x, qAt(x, y)), faceAt: (y) => face(0, y), plate: { front: fb(0, 0.52), rear: rb(0, 0.6) } };
}
