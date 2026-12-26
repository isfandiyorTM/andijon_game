import type { City, Road } from './city';

export interface Leg { road: Road; dir: 1 | -1 }
export interface Route { pts: number[]; len: number; legs: Leg[] }
/** metres from the start of a road to the point nearest to x,z */
export function along(r: Road, x: number, z: number) { let best = 1e9, at = 0, run = 0; const p = r.pts; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz) || 1e-6, t = Math.max(0, Math.min(1, ((x - p[i - 2]) * dx + (z - p[i - 1]) * dz) / (l * l))), d = Math.hypot(p[i - 2] + dx * t - x, p[i - 1] + dz * t - z); if (d < best) { best = d; at = run + t * l; } run += l; } return at; }
/** the piece of a road between two distances, in driving order */
export function slice(r: Road, s0: number, s1: number, out: number[] = []) {
  const p = r.pts, back = s1 < s0, a = back ? s1 : s0, b = back ? s0 : s1, tmp: number[] = []; let run = 0; const at = (i: number, t: number) => tmp.push(p[i - 2] + (p[i] - p[i - 2]) * t, p[i - 1] + (p[i + 1] - p[i - 1]) * t);
  for (let i = 2; i < p.length; i += 2) { const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) || 1e-6, e = run + l; if (e >= a && run <= b) { if (!tmp.length) at(i, Math.max(0, (a - run) / l)); at(i, Math.min(1, (b - run) / l)); } run = e; }
  if (back) for (let i = tmp.length - 2; i >= 0; i -= 2) out.push(tmp[i], tmp[i + 1]); else for (const v of tmp) out.push(v); return out;
}
const SPEED = [17, 15, 12.5, 7, 3];
/** Quickest way through the streets (A*). dx,dz = the way the car is facing, so that it does not have to turn round if there is another way. */
export function findRoute(city: City, from: { x: number; z: number; dx?: number; dz?: number }, to: { x: number; z: number }, maxCls = 3): Route | null {
  const A = city.nearest(from.x, from.z, maxCls, true), B = city.nearest(to.x, to.z, maxCls, true); if (!A || !B) return null; const sA = along(A.road, A.x, A.z), sB = along(B.road, B.x, B.z), facing = from.dx === undefined ? 0 : A.dx * from.dx + A.dz * from.dz!;
  if (A.road === B.road && (!A.road.one || sB >= sA) && Math.abs(facing) * (sB - sA) * Math.sign(facing || 1) >= -20) { const pts = slice(A.road, sA, sB); return { pts, len: Math.abs(sB - sA), legs: [{ road: A.road, dir: sB >= sA ? 1 : -1 }] }; }
  const n = city.nodes.length, cost = new Float64Array(n).fill(Infinity), via: (Leg | null)[] = new Array(n).fill(null), done = new Uint8Array(n), heap: [number, number][] = []; const push = (f: number, v: number) => { heap.push([f, v]); let i = heap.length - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } }, pop = () => { const top = heap[0], l = heap.pop()!; if (heap.length) { heap[0] = l; let i = 0; for (;;) { let m = i; const a = i * 2 + 1; if (a < heap.length && heap[a][0] < heap[m][0]) m = a; if (a + 1 < heap.length && heap[a + 1][0] < heap[m][0]) m = a + 1; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const h = (v: number) => Math.hypot(city.nodes[v].x - B.x, city.nodes[v].z - B.z) / 17, time = (r: Road, l: number) => l / SPEED[r.cls] + (r.w < 4.5 ? 4 : 1.2), relax = (v: number, c: number, leg: Leg) => { if (c < cost[v]) { cost[v] = c; via[v] = leg; push(c + h(v), v); } };
  const first: Leg[] = [{ road: A.road, dir: 1 }, { road: A.road, dir: -1 }]; relax(A.road.b, time(A.road, A.road.len - sA) + (facing < -0.2 ? 12 : 0), first[0]); if (!A.road.one) relax(A.road.a, time(A.road, sA) + (facing > 0.2 ? 12 : 0), first[1]);
  let end = -1, best = Infinity; const finish = [[B.road.a, sB], ...(B.road.one ? [] : [[B.road.b, B.road.len - sB]])];
  while (heap.length) { const [f, v] = pop(); if (done[v]) continue; if (f >= best) break; done[v] = 1; for (const [q, l] of finish) if (q === v && cost[v] + l / SPEED[B.road.cls] < best) { best = cost[v] + l / SPEED[B.road.cls]; end = v; } for (const r of city.nodes[v].out) { if (r.cls > maxCls) continue; if (r.a === v) relax(r.b, cost[v] + time(r, r.len), { road: r, dir: 1 }); if (r.b === v && !r.one) relax(r.a, cost[v] + time(r, r.len), { road: r, dir: -1 }); } }
  if (end < 0) return null; const legs: Leg[] = []; for (let v = end; ; ) { const l = via[v]!; legs.unshift(l); if (first.includes(l)) break; v = l.dir > 0 ? l.road.a : l.road.b; }
  const pts: number[] = []; let len = 0; legs.forEach((l, i) => slice(l.road, i ? (l.dir > 0 ? 0 : l.road.len) : sA, l.dir > 0 ? l.road.len : 0, pts)); slice(B.road, end === B.road.a ? 0 : B.road.len, sB, pts); legs.push({ road: B.road, dir: end === B.road.a ? 1 : -1 }); for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); return { pts, len, legs };
}
