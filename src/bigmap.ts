import type { City, Road } from './city';
import type { TileData } from './cityBuild';
import { drawIcon } from './icons';
import { ROAD, type Blip } from './hud';

interface Label { text: string; x: number; z: number; angle: number; cls: number; len: number }
const FONT = '"Segoe UI Variable Display", "Segoe UI", system-ui, Roboto, sans-serif';
export interface MapState { x: number; z: number; heading: number; blips: Blip[]; route: number[] | null }

/** Full-screen city map: drag to move, wheel or pinch to zoom, street and place names. */
export class BigMap {
  open = false;
  private el = document.getElementById('big')!; private canvas = document.getElementById('bigCanvas') as HTMLCanvasElement; private g = this.canvas.getContext('2d')!;
  private cx = 0; private cz = 0; private scale = 1; private dirty = true; private me: MapState = { x: 0, z: 0, heading: 0, blips: [], route: null }; private rings = new Map<string, { r: Float32Array; b: number[] }[] | null>(); private asking = 0; private moved = 0; private base = document.createElement('canvas'); private k: number;
  private streets: Label[] = []; private roadBoxes: { r: Road; b: number[] }[]; private pointers = new Map<number, { x: number; y: number }>();

  /** a click on the map sets a mark, a click on the mark removes it */
  onPick: (x: number, z: number, blip: Blip | null) => void = () => {};

  constructor(private city: City, hq: boolean, private onToggle: (open: boolean) => void) {
    { const b = city.bounds, k = (this.k = hq ? 0.3 : 0.17), c = this.base; c.width = (b.x1 - b.x0) * k; c.height = (b.z1 - b.z0) * k; const g = c.getContext('2d')!; g.scale(k, k); g.translate(-b.x0, -b.z0); g.fillStyle = '#1d2329'; g.fillRect(b.x0, b.z0, 99999, 99999); g.lineCap = g.lineJoin = 'round'; for (let cls = 4; cls >= 0; cls--) { g.strokeStyle = ['#f3c65b', '#e9d9a8', '#c9ced2', '#5d6872', '#38424b'][cls]; g.lineWidth = [22, 17, 13, 6.5, 4][cls]; g.beginPath(); for (const r of city.roads) if (r.cls === cls) { g.moveTo(r.pts[0], r.pts[1]); for (let i = 2; i < r.pts.length; i += 2) g.lineTo(r.pts[i], r.pts[i + 1]); } g.stroke(); } }
    const box = (p: number[]) => { const b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i += 2) { b[0] = Math.min(b[0], p[i]); b[1] = Math.min(b[1], p[i + 1]); b[2] = Math.max(b[2], p[i]); b[3] = Math.max(b[3], p[i + 1]); } return b; };
    this.roadBoxes = city.roads.map((r) => ({ r, b: box(r.pts) }));
    for (const r of city.roads) {
      if (!r.name) continue; let total = 0; for (let i = 2; i < r.pts.length; i += 2) total += Math.hypot(r.pts[i] - r.pts[i - 2], r.pts[i + 1] - r.pts[i - 1]);
      const n = Math.max(1, Math.round(total / 450)); let run = 0, next = total / n / 2;
      for (let i = 2; i < r.pts.length; i += 2) {
        const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, l = Math.hypot(dx, dz);
        while (run + l >= next && l > 0) { const t = (next - run) / l; let a = Math.atan2(dz, dx); if (a > Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI; this.streets.push({ text: r.name, x: ax + dx * t, z: az + dz * t, angle: a, cls: r.cls, len: total / n }); next += total / n; } run += l;
      }
    }
    this.streets.sort((a, b) => a.cls - b.cls || b.len - a.len);
    const c = this.canvas; const drop = (e: PointerEvent) => this.pointers.delete(e.pointerId);
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.moved = this.pointers.size > 1 ? 99 : 0; }); c.addEventListener('pointerup', (e) => { if (this.moved < 6 && this.pointers.size === 1) this.pick(e.clientX, e.clientY); drop(e); }); c.addEventListener('pointercancel', drop);
    c.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId); if (!p) return; const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
      if (other) { const d0 = Math.hypot(p.x - other.x, p.y - other.y), d1 = Math.hypot(e.clientX - other.x, e.clientY - other.y); if (d0 > 5) this.zoom(d1 / d0, (e.clientX + other.x) / 2, (e.clientY + other.y) / 2); }
      this.moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y); const f = other ? 0.5 : 1; this.cx -= ((e.clientX - p.x) * f) / this.scale; this.cz -= ((e.clientY - p.y) * f) / this.scale; p.x = e.clientX; p.y = e.clientY; this.clamp();
    });
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    document.getElementById('bigCar')!.addEventListener('click', () => { this.cx = this.me.x; this.cz = this.me.z; this.scale = Math.max(this.scale, 0.9); this.clamp(); });
    addEventListener('resize', () => (this.dirty = true));
  }
  private get minScale() { const b = this.city.bounds; return Math.min(innerWidth / (b.x1 - b.x0), innerHeight / (b.z1 - b.z0)) * 0.96; }
  private pick(px: number, py: number) { const x = this.cx + (px - innerWidth / 2) / this.scale, z = this.cz + (py - innerHeight / 2) / this.scale; let hit: Blip | null = null, d = 18; for (const b of this.me.blips) { const e = Math.hypot(b.x - x, b.z - z) * this.scale; if (e < d) { d = e; hit = b; } } this.onPick(hit?.x ?? x, hit?.z ?? z, hit); this.dirty = true; }
  toggle(me: MapState) {
    this.open = !this.open; this.el.hidden = !this.open; this.pointers.clear(); this.onToggle(this.open); if (this.open) { this.me = me; this.cx = me.x; this.cz = me.z; this.scale = Math.max(this.minScale, 0.42); this.clamp(); }
  }
  /** houses of the tiles in view, downloaded when needed */
  private houses(x0: number, z0: number, x1: number, z1: number) {
    const T = this.city.tileSize, out: { r: Float32Array; b: number[] }[] = []; for (let x = Math.floor(x0 / T); x <= Math.floor(x1 / T); x++) for (let z = Math.floor(z0 / T); z <= Math.floor(z1 / T); z++) {
      const k = `${x}_${z}`, h = this.rings.get(k); if (h) { out.push(...h); continue; } if (h === null || this.asking > 5) continue; this.rings.set(k, null); this.asking++;
      fetch(`./city/${k}.json`).then((r) => (r.ok ? (r.json() as Promise<TileData>) : null)).then((t) => { this.rings.set(k, (t?.b ?? []).map((q) => { const r = new Float32Array(q[4] as number[]).map((v) => v / 10), b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.length; i += 2) { b[0] = Math.min(b[0], r[i]); b[1] = Math.min(b[1], r[i + 1]); b[2] = Math.max(b[2], r[i]); b[3] = Math.max(b[3], r[i + 1]); } return { r, b }; })); }).catch(() => this.rings.set(k, [])).finally(() => { this.asking--; this.dirty = true; });
    } return out;
  }
  zoom(f: number, px = innerWidth / 2, py = innerHeight / 2) {
    const s = Math.min(6, Math.max(this.minScale, this.scale * f)), ox = px - innerWidth / 2, oy = py - innerHeight / 2; this.cx += ox / this.scale - ox / s; this.cz += oy / this.scale - oy / s; this.scale = s; this.clamp();
  }
  private clamp() { const b = this.city.bounds, fit = (c: number, lo: number, hi: number, half: number) => (hi - lo < half * 2 ? (lo + hi) / 2 : Math.min(hi - half, Math.max(lo + half, c))); this.cx = fit(this.cx, b.x0, b.x1, innerWidth / 2 / this.scale); this.cz = fit(this.cz, b.z0, b.z1, innerHeight / 2 / this.scale); this.dirty = true; }

  refresh(me: MapState) { this.me = me; this.dirty = true; }
  draw() {
    if (!this.dirty) return; this.dirty = false; const me = this.me;
    const { g, canvas: c, scale: s, city } = this, W = innerWidth, H = innerHeight, dpr = Math.min(2, devicePixelRatio); if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    const X = (x: number) => (x - this.cx) * s + W / 2, Z = (z: number) => (z - this.cz) * s + H / 2; const x0 = this.cx - W / 2 / s, x1 = this.cx + W / 2 / s, z0 = this.cz - H / 2 / s, z1 = this.cz + H / 2 / s;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = '#14181c'; g.fillRect(0, 0, W, H);
    if (s < 0.75) { g.imageSmoothingQuality = 'high'; g.drawImage(this.base, X(city.bounds.x0), Z(city.bounds.z0), (this.base.width / this.k) * s, (this.base.height / this.k) * s); }
    else { // close up: draw sharp shapes, only those in view
      g.fillStyle = '#1d2329'; g.fillRect(X(city.bounds.x0), Z(city.bounds.z0), (city.bounds.x1 - city.bounds.x0) * s, (city.bounds.z1 - city.bounds.z0) * s); g.save(); g.setTransform(dpr * s, 0, 0, dpr * s, dpr * X(0), dpr * Z(0));
      g.fillStyle = '#3a444e'; for (const { r, b } of this.houses(x0, z0, x1, z1)) { if (b[0] > x1 || b[2] < x0 || b[1] > z1 || b[3] < z0) continue; g.beginPath(); g.moveTo(r[0], r[1]); for (let q = 2; q < r.length; q += 2) g.lineTo(r[q], r[q + 1]); g.fill(); }
      g.lineCap = g.lineJoin = 'round'; for (let cls = 4; cls >= 0; cls--) { g.strokeStyle = ROAD[cls]; for (const { r, b: q } of this.roadBoxes) { if (r.cls !== cls || q[0] > x1 || q[2] < x0 || q[1] > z1 || q[3] < z0) continue; g.lineWidth = r.w; g.beginPath(); for (let i = 0; i < r.pts.length; i += 2) g.lineTo(r.pts[i], r.pts[i + 1]); g.stroke(); } } g.restore();
    }
    if (me.route) { g.strokeStyle = '#b04cf0'; g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < me.route.length; i += 2) g.lineTo(X(me.route[i]), Z(me.route[i + 1])); g.stroke(); }
    // names, most important first, skipping any that would overlap
    const taken: number[][] = [[X(me.x) - 24, Z(me.z) - 24, X(me.x) + 24, Z(me.z) + 24]]; const free = (q: number[]) => { if (taken.some((t) => q[0] < t[2] && q[2] > t[0] && q[1] < t[3] && q[3] > t[1])) return false; taken.push(q); return true; };
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; const seen: { t: string; x: number; y: number }[] = [];
    const street = (l: Label) => {
      const x = X(l.x), y = Z(l.z); if (x < -50 || x > W + 50 || y < -50 || y > H + 50 || seen.some((q) => q.t === l.text && Math.hypot(q.x - x, q.y - y) < 420)) return; g.font = `600 ${l.cls < 2 ? 14 : 12.5}px ${FONT}`; const w = g.measureText(l.text).width; if (w > l.len * s * 1.15) return;
      const hw = (Math.abs(Math.cos(l.angle)) * w) / 2 + 8, hh = (Math.abs(Math.sin(l.angle)) * w) / 2 + 9; if (!free([x - hw, y - hh, x + hw, y + hh])) return; seen.push({ t: l.text, x, y });
      g.save(); g.translate(x, y); g.rotate(l.angle); g.lineWidth = 4; g.strokeStyle = 'rgba(14,18,22,.92)'; g.strokeText(l.text, 0, 0); g.fillStyle = '#fff'; g.fillText(l.text, 0, 0); g.restore();
    };
    const signs: [Blip, number, number][] = []; for (const b of [...me.blips].reverse()) { const x = X(b.x), y = Z(b.z), r = b.far ? 14 : 10; if (x < -20 || x > W + 20 || y < -20 || y > H + 20 || (!b.far && s < 0.12)) continue; if (b.far) taken.push([x - r, y - r, x + r, y + r]); else if (!free([x - r, y - r, x + r, y + r])) continue; signs.push([b, x, y]); }
    for (const l of this.streets) if (l.cls < 3) street(l);
    if (s > 0.5) for (const p of city.places) {
      const x = X(p.x), y = Z(p.z); if (x < 0 || x > W || y < 0 || y > H) continue; const text = p.name.length > 34 ? p.name.slice(0, 32) + '…' : p.name; g.font = `500 12.5px ${FONT}`; const w = g.measureText(text).width; if (!free([x - 8, y - 10, x + w + 16, y + 10])) continue;
      g.fillStyle = '#6fc3d6'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); g.textAlign = 'left'; g.lineWidth = 4; g.strokeStyle = 'rgba(14,18,22,.92)'; g.strokeText(text, x + 9, y); g.fillStyle = '#a9e2ee'; g.fillText(text, x + 9, y); g.textAlign = 'center';
    }
    if (s > 1.3) for (const l of this.streets) if (l.cls > 2) street(l);
    for (const [b, x, y] of signs.reverse()) { drawIcon(g, b.icon, x, y, b.far ? 13 : 10, b.color); if (b.label && (b.far || s > 0.6)) { g.font = `600 13px ${FONT}`; g.textAlign = 'left'; g.lineWidth = 4; g.strokeStyle = 'rgba(14,18,22,.92)'; g.strokeText(b.label, x + 17, y); g.fillStyle = '#fff'; g.fillText(b.label, x + 17, y); g.textAlign = 'center'; } }
    g.save(); g.translate(X(me.x), Z(me.z)); g.fillStyle = 'rgba(213,64,43,.28)'; g.beginPath(); g.arc(0, 0, 22, 0, 7); g.fill(); g.rotate(me.heading); g.beginPath(); g.moveTo(0, -14); g.lineTo(10, 11); g.lineTo(0, 6); g.lineTo(-10, 11); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#d5402b'; g.stroke(); g.restore();
  }
}
