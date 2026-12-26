import type { City, Road } from './city';
import type { TileMesh } from './cityBuild';
import { drawIcon, iconSvg } from './icons';

export const $ = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E;
export const ROAD = ['#f3c65b', '#e9d9a8', '#dfe3e6', '#aab3bb', '#66717b'];
export interface Blip { x: number; z: number; icon: string; color?: string; label?: string; /** show at the edge of the small map when far away */ far?: boolean; r?: number }
export interface HudState { x: number; z: number; y?: number; heading: number; kmh: number; gear: number; rpm: number; inCar: boolean; fuel: number; damage: number; health: number; money: number; stars: number; blink: boolean; clock: number; route: number[] | null; blips: Blip[]; carName: string }
export const som = (n: number) => `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} soʻm`;
const K = 0.9;

export class Hud {
  private speed = $('speed'); private gear = $('gear'); private rpm = $('rpm'); private street = $('street'); private place = $('place'); private toastEl = $('toast'); private map = $<HTMLCanvasElement>('map'); private g = this.map.getContext('2d')!;
  private toastT = 0; private bigT = 0; private subT = 0; private last: Record<string, string> = {}; private next = 0; private tiles = new Map<string, HTMLCanvasElement>(); private roads = new Map<string, Road[]>(); private shown = -1; private money = -1;
  constructor(private city: City) {
    const s = 200 * Math.min(2, devicePixelRatio), T = city.tileSize; this.map.width = this.map.height = s; $('stars').innerHTML = iconSvg('star').repeat(5);
    for (const r of city.roads) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < r.pts.length; i += 2) { x0 = Math.min(x0, r.pts[i]); x1 = Math.max(x1, r.pts[i]); z0 = Math.min(z0, r.pts[i + 1]); z1 = Math.max(z1, r.pts[i + 1]); } for (let x = Math.floor((x0 - 8) / T); x <= Math.floor((x1 + 8) / T); x++) for (let z = Math.floor((z0 - 8) / T); z <= Math.floor((z1 + 8) / T); z++) { const k = `${x}_${z}`, a = this.roads.get(k); if (a) a.push(r); else this.roads.set(k, [r]); } }
    const old = city.onTile; city.onTile = (t, add) => { old(t, add); if (add) this.tiles.set(t.key, this.paint(t)); else this.tiles.delete(t.key); };
  }
  private paint(t: TileMesh) {
    const T = this.city.tileSize, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = Math.round(T * K); g.fillStyle = '#1d2329'; g.fillRect(0, 0, c.width, c.height); g.scale(K, K); g.translate(-(t.x - T / 2), -(t.z - T / 2));
    g.fillStyle = '#323b44'; for (const r of t.rings) { g.beginPath(); g.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) g.lineTo(r[i], r[i + 1]); g.fill(); } g.lineCap = g.lineJoin = 'round';
    const list = this.roads.get(t.key) ?? []; for (let cls = 4; cls >= 0; cls--) { g.strokeStyle = ROAD[cls]; for (const r of list) if (r.cls === cls) { g.lineWidth = r.w * (cls < 3 ? 1.15 : 1); g.beginPath(); for (let i = 0; i < r.pts.length; i += 2) g.lineTo(r.pts[i], r.pts[i + 1]); g.stroke(); } } return c;
  }
  toast(t: string, ms = 2200) { this.toastEl.textContent = t; this.toastEl.classList.add('show'); clearTimeout(this.toastT); this.toastT = window.setTimeout(() => this.toastEl.classList.remove('show'), ms); }
  /** large words in the middle: mission passed, busted */
  big(t: string, sub = '', color = '', ms = 4200) { const e = $('bigword'); e.innerHTML = ''; const b = document.createElement('b'), s = document.createElement('span'); b.textContent = t; b.style.color = color; s.textContent = sub; e.append(b, s); e.classList.add('show'); clearTimeout(this.bigT); this.bigT = window.setTimeout(() => e.classList.remove('show'), ms); }
  /** what people say */
  say(who: string, t: string, ms = 0) { const e = $('sub'); e.innerHTML = ''; if (t) { if (who) { const b = document.createElement('b'); b.textContent = who + ': '; e.append(b); } e.append(t); } e.classList.toggle('show', !!t); clearTimeout(this.subT); if (t) this.subT = window.setTimeout(() => e.classList.remove('show'), ms || 2200 + t.length * 55); }
  prompt(t: string) { this.set('prompt', this.touch ? t.replace(/^[EF] {2}/, '') : t); } private touch = document.body.classList.contains('touch');
  goal(t: string, right = '') { this.set('goalText', t); this.set('goalRight', right); $('goal').hidden = !t; }
  private set(id: string, t: string) { if (this.last[id] === t) return; this.last[id] = t; const e = $(id); e.textContent = t; e.hidden = !t; }
  private bar(id: string, v: number) { const t = Math.max(0, Math.min(1, v)).toFixed(3); if (this.last[id] === t) return; this.last[id] = t; $(id).style.transform = `scaleX(${t})`; }

  update(s: HudState, now: number, dt: number) {
    if (s.inCar) { this.set('speed', String(Math.round(s.kmh))); this.set('gear', s.kmh < 1 ? 'N' : s.gear < 0 ? 'R' : String(s.gear)); this.bar('rpm', s.rpm / 6500); this.rpm.classList.toggle('hot', s.rpm > 5700); this.bar('fuel', s.fuel); $('fuelRow').classList.toggle('low', s.fuel < 0.12); this.bar('carHp', 1 - s.damage); $('carRow').classList.toggle('low', s.damage > 0.7); } void this.speed; void this.gear;
    $('dash').classList.toggle('foot', !s.inCar); this.bar('hp', s.health); $('hpRow').classList.toggle('low', s.health < 0.25);
    if (this.money < 0) this.money = s.money; if (this.money !== s.money) { const d = s.money - this.money; this.money += Math.abs(d) < 200 ? d : d * Math.min(1, dt * 6); } this.set('money', som(this.money));
    const h = Math.floor(s.clock), m = Math.floor((s.clock - h) * 60); this.set('clock', `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    const st = s.stars * 2 + +(s.blink && now % 700 < 350); if (st !== this.shown) { this.shown = st; const e = $('stars'); e.hidden = !s.stars; [...e.children].forEach((c, i) => c.classList.toggle('on', i < s.stars && !(st & 1))); }
    if (now > this.next) {
      this.next = now + 250; const n = this.city.nearest(s.x, s.z); let name = n && n.d < 16 ? n.road.name : ''; if (!name) { const q = this.city.nearest(s.x, s.z, 3); if (q && q.d < 12) name = q.road.name; }
      let p = '', d = 75; for (const q of this.city.places) { const e = Math.hypot(q.x - s.x, q.z - s.z); if (e < d) { d = e; p = q.name; } } this.set('street', name); this.set('place', p); void this.street; void this.place;
    }
    this.minimap(s);
  }
  private minimap(s: HudState) {
    const c = this.g, w = this.map.width, u = w / 200, z = u * (0.66 - Math.min(0.26, s.kmh / 480)), T = this.city.tileSize, cy = w * 0.6, R = w / z; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#1d2329'; c.fillRect(0, 0, w, w); c.translate(w / 2, cy); c.rotate(-s.heading); c.scale(z, z); c.translate(-s.x, -s.z);
    for (let x = Math.floor((s.x - R) / T); x <= Math.floor((s.x + R) / T); x++) for (let q = Math.floor((s.z - R) / T); q <= Math.floor((s.z + R) / T); q++) { const t = this.tiles.get(`${x}_${q}`); if (t) c.drawImage(t, x * T, q * T, T + 0.5, T + 0.5); }
    if (s.route) { c.strokeStyle = '#b04cf0'; c.lineWidth = 6; c.lineJoin = c.lineCap = 'round'; c.beginPath(); for (let i = 0, up = true; i < s.route.length; i += 2) { const x = s.route[i], y = s.route[i + 1]; if (Math.abs(x - s.x) > R * 1.5 || Math.abs(y - s.z) > R * 1.5) { up = true; continue; } if (up) c.moveTo(x, y); else c.lineTo(x, y); up = false; } c.stroke(); }
    c.setTransform(1, 0, 0, 1, 0, 0); const cs = Math.cos(-s.heading) * z, sn = Math.sin(-s.heading) * z, M = 11 * u;
    for (const b of s.blips) { const dx = b.x - s.x, dz = b.z - s.z; let x = w / 2 + dx * cs - dz * sn, y = cy + dx * sn + dz * cs; const out = x < M || x > w - M || y < M || y > w - M; if (out && !b.far) continue; if (out) { const ex = x - w / 2, ey = y - cy, k = Math.min((w / 2 - M) / Math.abs(ex || 1e-6), (ey < 0 ? cy - M : w - M - cy) / Math.abs(ey || 1e-6)); x = w / 2 + ex * k; y = cy + ey * k; } drawIcon(c, b.icon, x, y, (b.r ?? 8.5) * u, b.color); }
    c.translate(w / 2, cy); c.fillStyle = '#fff'; c.strokeStyle = '#d5402b'; c.lineWidth = 2.5 * u; c.beginPath(); c.moveTo(0, -10 * u); c.lineTo(7 * u, 8 * u); c.lineTo(0, 4 * u); c.lineTo(-7 * u, 8 * u); c.closePath(); c.fill(); c.stroke();
    c.setTransform(1, 0, 0, 1, 0, 0); const nx = w / 2 + Math.sin(-s.heading) * w, ny = cy - Math.cos(s.heading) * w, k = Math.min((w / 2 - 9 * u) / Math.abs(nx - w / 2 || 1e-6), (ny < cy ? cy - 9 * u : w - 9 * u - cy) / Math.abs(ny - cy || 1e-6)); c.fillStyle = '#fff'; c.strokeStyle = '#10151a'; c.lineWidth = 3 * u; c.font = `700 ${12 * u}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; const X = w / 2 + (nx - w / 2) * k, Y = cy + (ny - cy) * k; c.strokeText('N', X, Y); c.fillText('N', X, Y);
  }
}
