// Converts the OpenStreetMap tiles in data/osm into public/city/: index.json (streets, places, railway) and one small file per 400 m tile (houses, trees, lamps).
// Units: decimetres, x = east, z = south, origin = city centre. Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
const LON0 = 72.345, LAT0 = 40.783, W = 72.2825, S = 40.7385, E = 72.4095, N = 40.8275;
const MX = 111320 * Math.cos((LAT0 * Math.PI) / 180), MZ = 111132;
const X = (lon) => (lon - LON0) * MX, Z = (lat) => -(lat - LAT0) * MZ;
const B = { x0: X(W), x1: X(E), z0: Z(N), z1: Z(S) };

// ---------- read
const nodes = new Map(), ways = new Map(), rels = new Map(), nodeTags = new Map();
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const tagsOf = (s) => { const t = {}; for (const m of s.matchAll(/<tag k="([^"]*)" v="([^"]*)"/g)) t[m[1]] = decode(m[2]); return t; };
const dir = new URL('../data/osm/', import.meta.url);
for (const f of fs.readdirSync(dir)) {
  const t = fs.readFileSync(new URL(f, dir), 'utf8');
  for (const m of t.matchAll(/<node id="(\d+)"[^>]*? lat="([^"]+)" lon="([^"]+)"[^>]*?(\/>|>([\s\S]*?)<\/node>)/g)) {
    nodes.set(m[1], [X(+m[3]), Z(+m[2])]);
    if (m[5]) nodeTags.set(m[1], tagsOf(m[5]));
  }
  for (const m of t.matchAll(/<way id="(\d+)"[\s\S]*?<\/way>/g)) if (!ways.has(m[1])) ways.set(m[1], { refs: [...m[0].matchAll(/<nd ref="(\d+)"/g)].map((r) => r[1]), tags: tagsOf(m[0]) });
  for (const m of t.matchAll(/<relation id="(\d+)"[\s\S]*?<\/relation>/g)) if (!rels.has(m[1])) rels.set(m[1], { members: [...m[0].matchAll(/<member type="way" ref="(\d+)" role="([^"]*)"/g)].map((r) => [r[1], r[2]]), tags: tagsOf(m[0]) });
}
const inside = ([x, z], pad = 0) => x > B.x0 - pad && x < B.x1 + pad && z > B.z0 - pad && z < B.z1 + pad;
const nice = (s) => s.replace(/([OoGg])['ʻ‘’`ʼ]/g, '$1ʻ').replace(/о‘/g, 'oʻ').trim();
const area = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return a / 2; };
const inPoly = (x, z, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > z !== r[j][1] > z && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const ptSeg = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz; const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0; return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz); };
const hash = (n) => { let h = (Number(n) ^ 0x9e3779b9) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
let rs = 12345; const rnd = () => ((rs = (Math.imul(rs, 1664525) + 1013904223) >>> 0) / 4294967296);

class Grid {
  constructor(c) { this.c = c; this.m = new Map(); }
  add(x0, z0, x1, z1, v) { for (let i = Math.floor(x0 / this.c); i <= Math.floor(x1 / this.c); i++) for (let k = Math.floor(z0 / this.c); k <= Math.floor(z1 / this.c); k++) { const q = i * 100003 + k; const a = this.m.get(q); if (a) a.push(v); else this.m.set(q, [v]); } }
  near(x, z, r) { const s = new Set(); for (let i = Math.floor((x - r) / this.c); i <= Math.floor((x + r) / this.c); i++) for (let k = Math.floor((z - r) / this.c); k <= Math.floor((z + r) / this.c); k++) for (const v of this.m.get(i * 100003 + k) || []) s.add(v); return s; }
}

// ---------- buildings
const ringOf = (refs) => { const r = refs.map((i) => nodes.get(i)).filter(Boolean); if (r.length > 1 && r[0] === r[r.length - 1]) r.pop(); return r.filter((p, i) => { const q = r[(i + r.length - 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.15; }); };
let buildings = [];
const push = (id, tags, outer, holes) => {
  if (outer.length < 3) return;
  const a = Math.abs(area(outer)); if (a < 12) return;
  if (area(outer) < 0) outer.reverse();
  const c = outer.reduce((s, p) => [s[0] + p[0] / outer.length, s[1] + p[1] / outer.length], [0, 0]);
  if (!inside(c)) return;
  buildings.push({ id, tags, outer, holes: holes.filter((h) => h.length > 2 && Math.abs(area(h)) > 6), a, c });
};
const inRel = new Set();
for (const [id, r] of rels) {
  if (!r.tags.building) continue;
  const chain = (role) => { // stitch member ways into closed rings
    const segs = r.members.filter((m) => (role === 'inner') === (m[1] === 'inner')).map((m) => { inRel.add(m[0]); return ways.get(m[0])?.refs.slice(); }).filter(Boolean);
    const out = [];
    while (segs.length) {
      const c = segs.pop();
      for (let ok = true; ok && c[0] !== c[c.length - 1]; ) { ok = false; for (let i = 0; i < segs.length; i++) { const s = segs[i], e = c[c.length - 1]; if (s[0] === e || s[s.length - 1] === e) { if (s[0] !== e) s.reverse(); c.push(...s.slice(1)); segs.splice(i, 1); ok = true; break; } } }
      if (c[0] === c[c.length - 1]) out.push(ringOf(c));
    }
    return out;
  };
  const inner = chain('inner');
  for (const o of chain('outer')) if (o.length > 2) push(id, r.tags, o, inner.filter((h) => h.length && inPoly(h[0][0], h[0][1], o)));
}
for (const [id, w] of ways) if (w.tags.building && !inRel.has(id)) push(id, w.tags, ringOf(w.refs), []);

// ---------- roads: [class, two-way width, one-way width]
const CLS = { primary: [0, 14, 10.5], trunk: [0, 14, 10.5], secondary: [1, 11, 8], tertiary: [2, 8.5, 7], primary_link: [2, 7, 6], secondary_link: [2, 7, 6], tertiary_link: [2, 7, 6], unclassified: [3, 6.5, 6], residential: [3, 6.5, 5.5], living_street: [3, 5.5, 5], service: [4, 4.2, 4] };
let chains = [];
for (const [, w] of ways) {
  const c = CLS[w.tags.highway]; if (!c || w.tags.area === 'yes') continue;
  const one = w.tags.oneway === 'yes'; let cur = [];
  const flush = () => { if (cur.length > 1) chains.push({ cls: c[0], w: one ? c[2] : c[1], one, name: nice(w.tags.name || ''), refs: cur }); cur = []; };
  for (const r of w.refs) { const p = nodes.get(r); if (p && inside(p)) cur.push(r); else flush(); }
  flush();
}
// join ways that simply continue each other
const ends = new Map(), deg = new Map();
for (const c of chains) c.refs.forEach((r, i) => deg.set(r, (deg.get(r) || 0) + (i === 0 || i === c.refs.length - 1 ? 1 : 2)));
for (const c of chains) for (const r of [c.refs[0], c.refs[c.refs.length - 1]]) (ends.get(r) || ends.set(r, new Set()).get(r)).add(c);
for (const [r, set] of ends) {
  if (set.size !== 2 || deg.get(r) !== 2) continue;
  const [a, b] = set; if (a.cls !== b.cls || a.one !== b.one || a.w !== b.w || (a.name && b.name && a.name !== b.name)) continue;
  if (a.refs[a.refs.length - 1] !== r) { if (a.one) { if (b.refs[b.refs.length - 1] !== r) continue; a.refs = [...b.refs, ...a.refs.slice(1)]; } else { a.refs.reverse(); if (b.refs[0] !== r) b.refs.reverse(); a.refs.push(...b.refs.slice(1)); } }
  else { if (b.refs[0] !== r) { if (b.one) continue; b.refs.reverse(); } a.refs.push(...b.refs.slice(1)); }
  a.name ||= b.name; b.dead = true;
  const far = b.refs[0] === r ? b.refs[b.refs.length - 1] : b.refs[0];
  const s = ends.get(far); if (s) { s.delete(b); s.add(a); }
}
chains = chains.filter((c) => !c.dead);
for (const c of chains) c.pts = c.refs.map((r) => nodes.get(r));

// drop buildings standing on real streets (gates, canopies, map errors); narrow lanes squeezed between houses
const bGrid = new Grid(25);
for (const b of buildings) { const xs = b.outer.map((p) => p[0]), zs = b.outer.map((p) => p[1]); bGrid.add(Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), b); }
const distB = (x, z, b) => { if (inPoly(x, z, b.outer)) return 0; let d = 1e9; for (let i = 0, j = b.outer.length - 1; i < b.outer.length; j = i++) d = Math.min(d, ptSeg(x, z, b.outer[j], b.outer[i])); return d; };
const walk = (pts, step, fn) => { let acc = 0; for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.01) continue; const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l; for (let t = acc; t < l; t += step) fn(a[0] + dx * t, a[1] + dz * t, dx, dz); acc = (acc - l) % step; if (acc < 0) acc += step; } };
let dropped = 0;
for (const c of chains) {
  const keep = c.cls <= 2 ? c.w * 0.36 : 1.7; const d = [];
  walk(c.pts, 2, (x, z) => { let m = 1e9; for (const b of bGrid.near(x, z, 9)) { if (b.gone) continue; const q = distB(x, z, b); if (c.cls < 4 && q < keep) { b.gone = true; dropped++; } else m = Math.min(m, q); } d.push(m); });
  if (c.cls >= 2) { d.sort((a, b) => a - b); const m = d[Math.floor(d.length * 0.08)] ?? 1e9; c.w = Math.max(3.4, Math.min(c.w, 2 * m - 0.5)); }
}
buildings = buildings.filter((b) => !b.gone);
const rGrid = new Grid(25);
for (const c of chains) for (let i = 1; i < c.pts.length; i++) { const a = c.pts[i - 1], b = c.pts[i]; rGrid.add(Math.min(a[0], b[0]) - 9, Math.min(a[1], b[1]) - 9, Math.max(a[0], b[0]) + 9, Math.max(a[1], b[1]) + 9, [a, b, c]); }
const roadGap = (x, z, maxCls = 4) => { let d = 1e9; for (const [a, b, c] of rGrid.near(x, z, 1)) if (c.cls <= maxCls) d = Math.min(d, ptSeg(x, z, a, b) - c.w / 2); return d; };

// junctions between real streets
const use = new Map();
for (const c of chains) if (c.cls < 4) c.refs.forEach((r, i) => { const u = use.get(r) || use.set(r, { n: 0, w: 0, cls: 9 }).get(r); u.n += i === 0 || i === c.refs.length - 1 ? 1 : 2; u.w = Math.max(u.w, c.w); u.cls = Math.min(u.cls, c.cls); });
const junctions = [...use].filter(([, u]) => u.n > 2).map(([r, u]) => [...nodes.get(r), u.w / 2, u.cls]);

// ---------- traffic lights: junctions of real streets with a mapped signal close by, grouped so a wide crossing switches as one
const signalNodes = [...nodeTags].filter(([, t]) => t.highway === 'traffic_signals').map(([id]) => nodes.get(id)); const clusters = [];
for (const j of junctions) { j.sig = -1; if (j[3] > 2) continue; if (!signalNodes.some((n) => Math.hypot(n[0] - j[0], n[1] - j[1]) < 38)) continue; let c = clusters.find((q) => Math.hypot(q.x - j[0], q.z - j[1]) < 48); if (!c) clusters.push((c = { x: j[0], z: j[1], n: 0 })); c.x = (c.x * c.n + j[0]) / (c.n + 1); c.z = (c.z * c.n + j[1]) / (c.n + 1); c.n++; j.sig = clusters.indexOf(c); }

// ---------- building types and heights (OSM rarely has heights here, so they are estimated)
const obb = (r) => { let best = null; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.5) continue; const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l; let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; for (const p of r) { const s = p[0] * ux + p[1] * uz, t = -p[0] * uz + p[1] * ux; p0 = Math.min(p0, s); p1 = Math.max(p1, s); q0 = Math.min(q0, t); q1 = Math.max(q1, t); } const A = (p1 - p0) * (q1 - q0); if (!best || A < best.A) best = { A, l: Math.max(p1 - p0, q1 - q0), w: Math.min(p1 - p0, q1 - q0) }; } return best || { A: 1, l: 1, w: 1 }; };
const kinds = [0, 0, 0, 0, 0];
for (const b of buildings) {
  const t = b.tags, h = hash(b.id), o = obb(b.outer), lv = parseFloat(t['building:levels']) || 0, main = roadGap(b.c[0], b.c[1], 1) < 35, asp = o.l / o.w;
  const name = (t.name || '').toLowerCase();
  let kind = 0, levels = 1, sh = 3.2;
  if (t.building === 'mosque' || t.amenity === 'place_of_worship' || /masjid|мечеть/.test(name)) { kind = 3; levels = 2; sh = 3.8; }
  else if (/school|college|university|hospital|public|government/.test(t.building + ' ' + t.amenity) || /hokim|театр|музей|библиот|muzey/.test(name)) { kind = 4; levels = 3; sh = 3.6; }
  else if (t.building === 'apartments' || (b.a > 380 && b.a < 2600 && asp > 2.6 && o.w > 9 && o.w < 19)) { kind = 1; levels = h < 0.75 ? 4 : 5; sh = 3; }
  else if (/commercial|retail|hotel|office/.test(t.building) || t.shop || t.office || b.a > 700 || (main && b.a > 160)) { kind = 2; levels = b.a > 700 ? 2 + (h > 0.7) : 1 + (h > 0.45); sh = 3.8; }
  else if (b.a > 110 && h > 0.86) levels = 2;
  if (lv) { levels = lv; if (lv > 3 && kind === 0) kind = 1; }
  b.kind = kind; b.levels = Math.min(12, Math.max(1, Math.round(levels))); b.h = b.levels * sh + (kind === 0 ? hash(b.id + 7) * 0.5 : 0.7); b.seed = Math.floor(h * 1000); b.box = o; kinds[kind]++;
}

// ---------- trees, lamps, green areas, places
const freeB = (x, z, r) => { for (const b of bGrid.near(x, z, r)) if (!b.gone && distB(x, z, b) < r) return false; return true; };
const trees = [], lamps = [], tGrid = new Grid(10);
const tree = (x, z, gap) => { if (!inside([x, z], -3) || roadGap(x, z) < 0.9 || !freeB(x, z, 1.6)) return; for (const t of tGrid.near(x, z, gap)) if (Math.hypot(t[0] - x, t[1] - z) < gap) return; const t = [x, z]; tGrid.add(x, z, x, z, t); trees.push(t); };
for (const c of chains) {
  if (c.cls > 3) continue;
  if (c.cls < 3) { let k = 0; walk(c.pts, 16, (x, z, dx, dz) => { const s = k++ % 2 ? 1 : -1, o = c.w / 2 + 0.9; const px = x - dz * o * s, pz = z + dx * o * s; if (inside([px, pz], -3) && roadGap(px, pz) > 0.5 && freeB(px, pz, 0.5)) lamps.push([px, pz, dz * s, -dx * s]); }); }
  walk(c.pts, c.cls < 3 ? 8 : 21, (x, z, dx, dz) => { for (const s of [1, -1]) { if (c.cls === 3 && rnd() < 0.45) continue; const o = c.w / 2 + (c.cls < 3 ? 2 : 1.3) + rnd() * 0.7, j = (rnd() - 0.5) * 3; tree(x - dz * o * s + dx * j, z + dx * o * s + dz * j, c.cls < 3 ? 5 : 8); } });
}
const areas = [];
const addArea = (tags, ring) => {
  if (ring.length < 3) return;
  const type = tags.leisure === 'park' || tags.natural === 'wood' || tags.landuse === 'cemetery' ? 0 : tags.landuse === 'grass' ? 1 : tags.landuse === 'reservoir' || tags.natural === 'water' || tags.leisure === 'swimming_pool' ? 2 : tags.leisure === 'pitch' ? 3 : -1;
  if (type < 0) return; if (area(ring) < 0) ring.reverse(); areas.push([type, ring]);
  if (type > 1) return;
  const n = Math.min(1500, Math.abs(area(ring)) / (type ? 170 : 75)); const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), dx = Math.max(...xs) - x0, dz = Math.max(...zs) - z0; const tries = (n * dx * dz) / Math.abs(area(ring));
  for (let i = 0; i < Math.min(tries, 8000); i++) { const x = x0 + rnd() * dx, z = z0 + rnd() * dz; if (inPoly(x, z, ring)) tree(x, z, 5); }
};
for (const [, w] of ways) if (!w.tags.building && w.refs[0] === w.refs[w.refs.length - 1]) addArea(w.tags, ringOf(w.refs));
const rivers = [...ways.values()].filter((w) => w.tags.waterway === 'river' || w.tags.waterway === 'canal').map((w) => w.refs.map((r) => nodes.get(r)).filter((p) => p && inside(p, 60))).filter((r) => r.length > 1);
const places = [];
for (const b of buildings) if (b.tags.name) places.push([nice(b.tags.name), ...b.c]);
for (const [, w] of ways) if (!w.tags.building && w.tags.name && (w.tags.amenity || w.tags.leisure)) { const r = ringOf(w.refs); if (r.length > 2) places.push([nice(w.tags.name), r.reduce((s, p) => s + p[0] / r.length, 0), r.reduce((s, p) => s + p[1] / r.length, 0)]); }
for (const [id, t] of nodeTags) if (t.name && (t.amenity || t.tourism || t.shop || t.historic)) { const p = nodes.get(id); if (inside(p)) places.push([nice(t.name), ...p]); }

// ---------- start point: right-hand lane of Navoiy avenue nearest the centre
let spawn = null, sd = 1e9;
for (const c of chains) if (/Navoiy/.test(c.name) && c.cls === 0) walk(c.pts, 5, (x, z, dx, dz) => { if (junctions.some((j) => Math.hypot(j[0] - x, j[1] - z) < 25)) return; const d = Math.hypot(x, z); if (d < sd) { sd = d; const o = c.one ? c.w / 3 : (c.w * 3) / 8; spawn = [x - dz * o, z + dx * o, dx, dz]; } });

// ---------- parked cars: beside the kerb of ordinary streets, and in car parks
const parks = [], pGrid = new Grid(12), lGrid = new Grid(12), jGrid = new Grid(30); for (const l of lamps) lGrid.add(l[0], l[1], l[0], l[1], l); for (const j of junctions) jGrid.add(j[0], j[1], j[0], j[1], j); const okPark = (x, z) => { if (!inside([x, z], -5) || !freeB(x, z, 1.35)) return false; for (const t of tGrid.near(x, z, 3)) if (Math.hypot(t[0] - x, t[1] - z) < 2.2) return false; for (const q of pGrid.near(x, z, 6)) if (Math.hypot(q[0] - x, q[1] - z) < 5.6) return false; for (const l of lGrid.near(x, z, 2)) if (Math.hypot(l[0] - x, l[1] - z) < 2) return false; for (const j of jGrid.near(x, z, 14)) if (Math.hypot(j[0] - x, j[1] - z) < 14) return false; return true; };
const addPark = (x, z, dx, dz) => { if (okPark(x, z)) { const q = [x, z, dx, dz]; parks.push(q); pGrid.add(x, z, x, z, q); } };
for (const c of chains) if (c.cls === 2 || c.cls === 3) walk(c.pts, 9, (x, z, dx, dz) => { const h = hash(Math.round(x * 7 + z * 13)); if (h > (c.cls === 2 ? 0.16 : 0.1)) return; const s = h * 100 % 1 < 0.6 ? 1 : -1, o = c.w / 2 + (c.w > 7.5 ? -1.05 : 0.95); addPark(x - dz * o * s, z + dx * o * s, dx * s, dz * s); });
for (const [, w] of ways) if (w.tags.amenity === 'parking' && w.refs[0] === w.refs[w.refs.length - 1]) { const r = ringOf(w.refs); if (r.length < 3) continue; areas.push([4, area(r) < 0 ? r.reverse() : r]); const a = r[0], b = r[1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, xs = r.map((p) => p[0]), zs = r.map((p) => p[1]), R = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)); for (let i = -R; i < R; i += 2.9) for (let k = -R; k < R; k += 11) { const x = a[0] + ux * i - uz * k, z = a[1] + uz * i + ux * k; if (inPoly(x, z, r) && hash(Math.round(x * 31 + z * 17)) < 0.45) addPark(x, z, -uz, ux); } }

// ---------- places that matter in the game
const POI = { fuel: (t) => t.amenity === 'fuel', hospital: (t) => t.amenity === 'hospital' || t.amenity === 'clinic', police: (t) => t.amenity === 'police', repair: (t) => t.shop === 'car_repair' || t.shop === 'car_parts' || t.amenity === 'car_wash', food: (t) => /^(restaurant|cafe|fast_food|food_court)$/.test(t.amenity), clothes: (t) => /^(clothes|shoes|boutique)$/.test(t.shop), shop: (t) => /^(supermarket|convenience|mall|department_store)$/.test(t.shop) || t.amenity === 'marketplace', bank: (t) => t.amenity === 'bank', hotel: (t) => /^(hotel|hostel|guest_house)$/.test(t.tourism), sight: (t) => /^(museum|attraction|theme_park|monument)$/.test(t.tourism) || t.leisure === 'stadium' || !!t.historic || t.amenity === 'university' || t.amenity === 'theatre', cars: (t) => t.shop === 'car', station: (t) => t.railway === 'station' || t.amenity === 'bus_station' || !!t.aeroway && t.aeroway === 'aerodrome', mosque: (t) => t.amenity === 'place_of_worship' };
const pois = []; const addPoi = (t, x, z) => { if (!inside([x, z], -20)) return; for (const [k, f] of Object.entries(POI)) if (f(t)) { if (!pois.some((q) => q[0] === k && Math.hypot(q[2] - x, q[3] - z) < 40)) pois.push([k, nice(t.name || ''), x, z]); return; } };
for (const [id, t] of nodeTags) { const p = nodes.get(id); addPoi(t, ...p); } for (const [, w] of ways) if (Object.keys(w.tags).length) { const r = ringOf(w.refs); if (r.length > 2) addPoi(w.tags, r.reduce((q, p) => q + p[0] / r.length, 0), r.reduce((q, p) => q + p[1] / r.length, 0)); }

// ---------- doors: where the player stands to use a place. Always outside, and never in a closed yard (service lanes on the map can run under houses)
const DRIVE_IN = new Set(['fuel', 'repair', 'cars']), wayNear = (x, z, maxCls) => { let q = null; for (let r = 40; r < 1300 && !q; r *= 2) { for (const [a, b, c] of rGrid.near(x, z, r)) { if (c.cls > maxCls) continue; const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(px - x, pz - z); if (d < r && (!q || d < q.d)) q = { d, x: px, z: pz, w: c.w }; } } return q; };
/** walks on a 0.5 m grid until it finds a public street or is 60 m away */
const canLeave = (x, z) => { const N = 240, H = N / 2, seen = new Uint8Array(N * N), q = [[H, H]]; seen[H * N + H] = 1; for (let h = 0; h < q.length; h++) { const [i, j] = q[h]; if (i < 2 || j < 2 || i > N - 3 || j > N - 3) return true; if (h % 20 === 0 && roadGap(x + (i - H) / 2, z + (j - H) / 2, 3) < 0) return true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (i + a) * N + j + b; if (seen[k]) continue; seen[k] = 1; if (freeB(x + (i + a - H) / 2, z + (j + b - H) / 2, 0.36)) q.push([i + a, j + b]); } } return false; };
const door = (type, x, z) => { const drive = DRIVE_IN.has(type), pad = drive ? 1.5 : 0.7; for (const cls of drive ? [3] : [4, 3]) { const n = wayNear(x, z, cls); if (!n) continue; const l = n.d || 1; for (let e = Math.min(n.d, n.w / 2 + (drive ? 2.2 : 1.4)); ; e -= 0.4) { const o = Math.max(0, e), p = [n.x + ((x - n.x) / l) * o, n.z + ((z - n.z) / l) * o]; if (freeB(...p, pad) && canLeave(...p)) return p; if (e <= 0) break; } } return null; };
for (const p of pois) { if (p[0] === 'sight' || p[0] === 'mosque') continue; const d = door(p[0], p[2], p[3]); if (d) p.push(...d); else console.log('no door for', p[0], p[1]); }

// ---------- railway and power lines
const lineOf = (w) => w.refs.map((r) => nodes.get(r)).filter(Boolean); const cut = (l, pad) => { const o = []; let c = []; for (const p of l) if (inside(p, pad)) c.push(p); else { if (c.length > 1) o.push(c); c = []; } if (c.length > 1) o.push(c); return o; };
let rails = [...ways.values()].filter((w) => w.tags.railway === 'rail').flatMap((w) => cut(lineOf(w), 0)); const railMain = join(rails.map((r) => r.slice())).sort((a, b) => len(b) - len(a))[0];
function len(l) { let s = 0; for (let i = 1; i < l.length; i++) s += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); return s; }
/** joins lines end to end, straight on, to find the longest run for the train */
function join(ls) { for (let go = true; go; ) { go = false; out: for (const a of ls) for (const b of ls) { if (a === b) continue; const e = a[a.length - 1], d = [e[0] - a[a.length - 2][0], e[1] - a[a.length - 2][1]]; for (const q of [b, b.slice().reverse()]) if (q[0][0] === e[0] && q[0][1] === e[1]) { const f = [q[1][0] - e[0], q[1][1] - e[1]]; if ((d[0] * f[0] + d[1] * f[1]) / (Math.hypot(...d) * Math.hypot(...f)) > 0.8) { a.push(...q.slice(1)); ls.splice(ls.indexOf(b), 1); go = true; break out; } } } } return ls; }
const wires = [...ways.values()].filter((w) => w.tags.power === 'line').flatMap((w) => cut(lineOf(w), 0));

// ---------- streets cut at every junction: the graph used by traffic, people and the route finder
const useAll = new Map(); for (const c of chains) c.refs.forEach((r, i) => useAll.set(r, (useAll.get(r) || 0) + (i === 0 || i === c.refs.length - 1 ? 1 : 2)));
const gid = new Map(), gnodes = [], edges = []; const g = (r) => { let i = gid.get(r); if (i === undefined) { gid.set(r, (i = gnodes.length)); gnodes.push(nodes.get(r)); } return i; };
for (const c of chains) { let from = 0; for (let i = 1; i < c.refs.length; i++) if (i === c.refs.length - 1 || useAll.get(c.refs[i]) > 2 || c.refs[i] === c.refs[from]) { const pts = c.refs.slice(from, i + 1).map((r) => nodes.get(r)); if (len(pts) > 0.5) edges.push({ ...c, a: g(c.refs[from]), b: g(c.refs[i]), pts }); from = i; } }

const names = []; const nm = new Map(), ni = (s) => { let i = nm.get(s); if (i === undefined) { nm.set(s, (i = names.length)); names.push(s); } return i; };
const D = (v) => Math.round(v * 10), flat = (r) => r.flatMap((p) => [D(p[0]), D(p[1])]);
// ---------- tiles
const TILE = 400, tiles = new Map(), T = (x, z) => { const i = Math.floor(x / TILE), k = Math.floor(z / TILE), key = `${i}_${k}`; let t = tiles.get(key); if (!t) tiles.set(key, (t = { b: [], a: [], t: [], l: [], p: [], w: [], r: [] })); return t; };
for (const b of buildings) T(...b.c).b.push([b.kind, D(b.h), b.levels, b.seed, flat(b.outer), ...b.holes.map(flat)]);
for (const t of trees) T(...t).t.push(D(t[0]), D(t[1])); for (const l of lamps) T(l[0], l[1]).l.push([D(l[0]), D(l[1]), +l[2].toFixed(2), +l[3].toFixed(2)]); for (const p of parks) T(p[0], p[1]).p.push([D(p[0]), D(p[1]), +p[2].toFixed(3), +p[3].toFixed(3)]);
const clip = (r, x0, z0, x1, z1) => { for (const [k, v, s] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]]) { const o = []; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], ia = (a[k] - v) * s >= 0, ib = (b[k] - v) * s >= 0; if (ia) o.push(a); if (ia !== ib) { const t = (v - a[k]) / (b[k] - a[k]); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } } r = o; if (r.length < 3) return []; } return r; };
for (const [type, r] of areas) { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); for (let i = Math.floor(Math.max(Math.min(...xs), B.x0) / TILE); i <= Math.floor(Math.min(Math.max(...xs), B.x1) / TILE); i++) for (let k = Math.floor(Math.max(Math.min(...zs), B.z0) / TILE); k <= Math.floor(Math.min(Math.max(...zs), B.z1) / TILE); k++) { const c = clip(r, i * TILE, k * TILE, (i + 1) * TILE, (k + 1) * TILE); if (c.length > 2) T((i + 0.5) * TILE, (k + 0.5) * TILE).a.push([type, flat(c)]); } }
for (const l of wires) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).w.push([D(a[0]), D(a[1]), D(b[0]), D(b[1])]); } // pylon at a, wires to b
for (const l of rivers) for (let i = 1; i < l.length; i++) { const a = l[i - 1], b = l[i]; T((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).r.push([D(a[0]), D(a[1]), D(b[0]), D(b[1])]); }
const dirOut = new URL('../public/city/', import.meta.url); fs.rmSync(dirOut, { recursive: true, force: true }); fs.mkdirSync(dirOut, { recursive: true }); let bytes = 0; const list = [];
for (const [k, t] of tiles) { const s = JSON.stringify(t); bytes += s.length; list.push(k); fs.writeFileSync(new URL(`${k}.json`, dirOut), s); }
const out = {
  attribution: '© OpenStreetMap contributors (ODbL)', tile: TILE, tiles: list, bounds: [B.x0, B.z0, B.x1, B.z1].map(D), names, nodes: flat(gnodes),
  roads: edges.map((c) => [c.cls, D(c.w), ni(c.name), c.one ? 1 : 0, c.a, c.b, flat(c.pts)]), junctions: junctions.map((j) => [D(j[0]), D(j[1]), D(j[2]), j[3], j.sig]),
  signals: clusters.map((c) => [D(c.x), D(c.z)]), places: places.map((p) => [p[0], D(p[1]), D(p[2])]), pois: pois.map((p) => [p[0], p[1], ...p.slice(2).map(D)]), rails: rails.map(flat), train: railMain ? flat(railMain) : [],
  spawn: spawn && [D(spawn[0]), D(spawn[1]), +spawn[2].toFixed(4), +spawn[3].toFixed(4)],
};
const js = JSON.stringify(out); fs.writeFileSync(new URL('index.json', dirOut), js); const pc = {}; for (const p of pois) pc[p[0]] = (pc[p[0]] || 0) + 1;
console.log({ index: (js.length / 1e6).toFixed(2) + ' MB', tiles: list.length, tilesMB: (bytes / 1e6).toFixed(1), map: `${(B.x1 - B.x0).toFixed(0)} x ${(B.z1 - B.z0).toFixed(0)} m`, buildings: buildings.length, dropped, kinds: kinds.join('/'), edges: edges.length, km: (edges.reduce((s, c) => s + len(c.pts), 0) / 1000).toFixed(0), junctions: junctions.length, signals: clusters.length, trees: trees.length, lamps: lamps.length, areas: areas.length, parked: parks.length, places: places.length, pois: pc, rails: rails.length, train: railMain ? len(railMain).toFixed(0) + ' m' : 0, wires: wires.length, spawn: out.spawn });
