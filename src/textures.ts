import * as T from 'three';

/** Procedural textures, drawn at start-up so the download stays small. */
type Ctx = CanvasRenderingContext2D;
let seed = 7;
const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
let scale = 1;
let aniso = 8;
export function setTextureQuality(s: number, a: number) { scale = s; aniso = a; }

function canvas(w: number, h: number): Ctx {
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale); c.height = Math.round(h * scale);
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  return g;
}
function tex(g: Ctx, srgb = true, repeat = true) {
  const t = new T.CanvasTexture(g.canvas);
  if (srgb) t.colorSpace = T.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}
function speckle(g: Ctx, w: number, h: number, n: number, size: number, shades: string[], alpha: number) {
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) { g.fillStyle = shades[Math.floor(rnd() * shades.length)]; const s = size * (0.4 + rnd()); g.fillRect(rnd() * w, rnd() * h, s, s); }
  g.globalAlpha = 1;
}
/** soft blotches that wrap around the edges */
function blotches(g: Ctx, w: number, h: number, n: number, r: number, color: string, alpha: number) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, q = r * (0.4 + rnd());
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      if (x + ox + q < 0 || x + ox - q > w || y + oy + q < 0 || y + oy - q > h) continue;
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q);
      gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = alpha; g.fillStyle = gr; g.fillRect(x + ox - q, y + oy - q, q * 2, q * 2);
    }
  }
  g.globalAlpha = 1;
}

export function asphalt() {
  const g = canvas(1024, 1024);
  g.fillStyle = '#55565a'; g.fillRect(0, 0, 1024, 1024);
  blotches(g, 1024, 1024, 26, 260, '#3f4044', 0.35);
  blotches(g, 1024, 1024, 20, 200, '#6c6c6f', 0.16);
  speckle(g, 1024, 1024, 150000, 1.05, ['#3a3b3e', '#6d6e72', '#606165', '#48494d', '#7a7b7e'], 0.42);
  g.strokeStyle = '#2b2b2e'; g.globalAlpha = 0.5; // tar-filled cracks
  for (let i = 0; i < 7; i++) { g.lineWidth = 1 + rnd() * 2; g.beginPath(); let x = rnd() * 1024, y = rnd() * 1024; g.moveTo(x, y); for (let k = 0; k < 14; k++) g.lineTo((x += (rnd() - 0.5) * 60), (y += (rnd() - 0.3) * 44)); g.stroke(); }
  g.globalAlpha = 1;
  return tex(g);
}
export function dirt() {
  const g = canvas(1024, 1024);
  g.fillStyle = '#a3967c'; g.fillRect(0, 0, 1024, 1024);
  blotches(g, 1024, 1024, 40, 190, '#857a60', 0.4);
  blotches(g, 1024, 1024, 34, 150, '#6f7a48', 0.42);
  blotches(g, 1024, 1024, 24, 170, '#c2b698', 0.35);
  speckle(g, 1024, 1024, 80000, 1.5, ['#7c705a', '#b8ad93', '#8f846b', '#6c744c', '#aca186'], 0.4);
  return tex(g);
}
export function grass() {
  const g = canvas(512, 512);
  g.fillStyle = '#5f7a3a'; g.fillRect(0, 0, 512, 512);
  blotches(g, 512, 512, 26, 110, '#7d8c46', 0.5); blotches(g, 512, 512, 20, 90, '#3f5c28', 0.45);
  g.globalAlpha = 0.55;
  for (let i = 0; i < 16000; i++) { g.strokeStyle = ['#48642c', '#7f9a4c', '#5d7d36', '#94a35c'][i & 3]; const x = rnd() * 512, y = rnd() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 5); g.stroke(); }
  return tex(g);
}
export function paving() {
  const g = canvas(512, 512);
  g.fillStyle = '#a9a59c'; g.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 138 + rnd() * 18; g.fillStyle = `rgb(${v},${v - 4},${v - 12})`; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
  blotches(g, 512, 512, 10, 120, '#77726a', 0.16); speckle(g, 512, 512, 9000, 2, ['#8a867d', '#c5c1b8'], 0.35);
  return tex(g);
}

export function gravel() { const g = canvas(512, 512); g.fillStyle = '#7d766c'; g.fillRect(0, 0, 512, 512); speckle(g, 512, 512, 26000, 7, ['#5f5a53', '#948d82', '#6f695f', '#a59d91', '#4c4842'], 0.6); return tex(g); }
/** roughness of tarmac: smooth patches become puddles when it rains */
export function puddles() { const g = canvas(512, 512); g.fillStyle = 'rgb(0,255,0)'; g.fillRect(0, 0, 512, 512); blotches(g, 512, 512, 30, 95, 'rgb(0,60,0)', 0.55); speckle(g, 512, 512, 9000, 2, ['rgb(0,200,0)', 'rgb(0,255,0)', 'rgb(0,225,0)'], 0.4); return tex(g, false); }

/** bump: light = sticks out, dark = set back */
export interface Facade { map: T.Texture; emissive: T.Texture; rough: T.Texture; bump: T.Texture }
interface Pens { c: Ctx; e: Ctx; r: Ctx; b: Ctx }
function facade(w: number, h: number, draw: (p: Pens) => void): Facade {
  const p = { c: canvas(w, h), e: canvas(w, h), r: canvas(w, h), b: canvas(w, h) };
  p.b.fillStyle = '#909090'; p.b.fillRect(0, 0, w, h); speckle(p.b, w, h, (w * h) / 60, 3, ['#868686', '#9a9a9a'], 0.5);
  p.e.fillStyle = '#000'; p.e.fillRect(0, 0, w, h);
  p.r.fillStyle = 'rgb(0,235,0)'; p.r.fillRect(0, 0, w, h);
  draw(p);
  return { map: tex(p.c), emissive: tex(p.e), rough: tex(p.r, false), bump: tex(p.b, false) };
}
const LIT = ['#ffcf8a', '#ffe0b0', '#fff1d8', '#ffc070', '#dfe9ff'];
function window_(p: Pens, x: number, y: number, w: number, h: number, frame: string, panes: number, litChance: number) {
  const { c, e, r, b } = p; b.fillStyle = '#c4c4c4'; b.fillRect(x - 9, y - 9, w + 18, h + 18); b.fillStyle = '#e8e8e8'; b.fillRect(x - 11, y + h + 4, w + 22, 8); b.fillStyle = '#3c3c3c'; b.fillRect(x, y, w, h); b.fillStyle = '#7a7a7a'; for (let i = 1; i < panes; i++) b.fillRect(x + (w * i) / panes - 3, y, 6, h);
  c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(x - 4, y - 4, w + 10, h + 11);
  c.fillStyle = frame; c.fillRect(x - 5, y - 5, w + 10, h + 10);
  const gr = c.createLinearGradient(x, y, x + w * 0.4, y + h);
  gr.addColorStop(0, '#5d7283'); gr.addColorStop(0.45, '#2b3943'); gr.addColorStop(1, '#171f26');
  c.fillStyle = gr; c.fillRect(x, y, w, h);
  if (rnd() < 0.55) { c.fillStyle = 'rgba(232,224,208,.38)'; const k = w * (0.15 + rnd() * 0.18); c.fillRect(x, y, k, h); c.fillRect(x + w - k, y, k, h); } // curtains
  r.fillStyle = 'rgb(0,28,0)'; r.fillRect(x, y, w, h);
  if (rnd() < litChance) { e.fillStyle = LIT[Math.floor(rnd() * LIT.length)]; e.globalAlpha = 0.5 + rnd() * 0.5; e.fillRect(x, y, w, h); e.globalAlpha = 1; }
  c.fillStyle = frame; e.fillStyle = '#000';
  for (let i = 1; i < panes; i++) { c.fillRect(x + (w * i) / panes - 2, y, 4, h); e.fillRect(x + (w * i) / panes - 2, y, 4, h); }
  c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x - 9, y + h + 5, w + 18, 5); // sill
}
/** 8 bays x 1 floor. Bays 5-7 are blank wall: courtyard houses in Andijan mostly turn their backs to the street. */
export const houseFacade = () => facade(2048, 256, (p) => {
  const { c } = p;
  c.fillStyle = '#e6dfd0'; c.fillRect(0, 0, 2048, 256);
  blotches(c, 2048, 256, 60, 90, '#c9bfab', 0.2); speckle(c, 2048, 256, 14000, 2, ['#cfc6b4', '#f3eee3', '#b7ac97'], 0.35);
  for (let i = 0; i < 5; i++) {
    if (i === 3) { // gate
      p.b.fillStyle = '#404040'; p.b.fillRect(i * 256 + 34, 46, 188, 210); p.b.fillStyle = '#7c7c7c'; for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) p.b.fillRect(i * 256 + 44 + k * 92, 56 + j * 66, 78, 54);
      c.fillStyle = '#4a5f56'; c.fillRect(i * 256 + 34, 46, 188, 210); c.fillStyle = '#5d766b';
      for (let k = 0; k < 2; k++) for (let j = 0; j < 3; j++) c.fillRect(i * 256 + 44 + k * 92, 56 + j * 66, 78, 54);
      c.fillStyle = '#2d3a35'; c.fillRect(i * 256 + 126, 46, 4, 210);
    } else window_(p, i * 256 + 66, 66, 124, 112, i & 1 ? '#f4f4f1' : '#8d6a45', 2, 0.6);
  }
  const g = c.createLinearGradient(0, 205, 0, 256); g.addColorStop(0, 'rgba(105,96,82,0)'); g.addColorStop(1, 'rgba(105,96,82,.75)');
  c.fillStyle = g; c.fillRect(0, 205, 2048, 51); // splashed base
});
/** 8 bays x 4 floors, Soviet panel block with glazed-in balconies */
export const apartmentFacade = () => facade(1536, 768, (p) => {
  const { c } = p;
  c.fillStyle = '#d9d2c3'; c.fillRect(0, 0, 1536, 768);
  blotches(c, 1536, 768, 60, 120, '#a99f8c', 0.3); speckle(c, 1536, 768, 20000, 2, ['#c2b9a7', '#ece6da', '#a89e8b'], 0.35);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 8; x++) {
    const X = x * 192, Y = y * 192, k = x % 4;
    if (k === 1 || k === 2) {
      c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(X + 8, Y + 26, 182, 156);
      const open = rnd() < 0.3; const wall = ['#b9c4c4', '#cdbfa3', '#9fb0a6', '#d8d2c6'][Math.floor(rnd() * 4)];
      if (open) { c.fillStyle = '#4d4a45'; c.fillRect(X + 10, Y + 28, 172, 146); window_(p, X + 56, Y + 40, 74, 84, '#e9e6df', 2, 0.5); }
      else window_(p, X + 18, Y + 36, 156, 76, '#f0efea', 4, 0.45);
      p.b.fillStyle = '#f0f0f0'; p.b.fillRect(X + 8, Y + 116, 176, 62); c.fillStyle = wall; c.fillRect(X + 10, Y + 118, 172, 58); c.fillStyle = 'rgba(0,0,0,.16)'; for (let i = 0; i < 9; i++) c.fillRect(X + 14 + i * 19, Y + 118, 3, 58);
    } else {
      window_(p, X + 44, Y + 48, 104, 92, rnd() < 0.7 ? '#f2f1ed' : '#94704a', 2, 0.5);
      if (rnd() < 0.35) { c.fillStyle = '#dcdedd'; c.fillRect(X + 152, Y + 122, 34, 24); c.fillStyle = '#8d9191'; c.beginPath(); c.arc(X + 166, Y + 134, 9, 0, 7); c.fill(); } // air conditioner
    }
    c.fillStyle = 'rgba(90,82,70,.5)'; c.fillRect(X, Y, 192, 2); c.fillRect(X, Y, 2, 192);
  }
});
/** 8 bays x 2 floors, newer offices and shops */
export const officeFacade = () => facade(1536, 384, (p) => {
  const { c } = p;
  c.fillStyle = '#ded8cb'; c.fillRect(0, 0, 1536, 384);
  speckle(c, 1536, 384, 9000, 2, ['#c9c2b3', '#efeae0'], 0.35);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 8; x++) { window_(p, x * 192 + 30, y * 192 + 34, 132, 124, x % 4 === 3 ? '#8c8f92' : '#efece4', 2, 0.35); c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(x * 192, y * 192, 12, 192); }
  c.fillStyle = '#c6bda9'; for (let y = 0; y < 2; y++) c.fillRect(0, y * 192 + 172, 1536, 12);
});
/** two rows of 8 shopfronts with sign boards, as you see them in Andijan */
export const shopFacade = () => facade(2048, 512, (p) => {
  const { c, e, b } = p; c.fillStyle = '#cbc4b6'; c.fillRect(0, 0, 2048, 512);
  const names = ['DORIXONA', 'OSHXONA', 'MARKET', 'NON', 'SARTAROSH', 'CHOYXONA', 'KIYIMLAR', 'TELEFON', 'SOMSA', 'AVTO QISMLAR', 'GOʻSHT', 'MEVA SABZAVOT', 'POYABZAL', 'ELEKTRONIKA', 'KABOBXONA', 'GULLAR'];
  const cols = ['#1f7a4d', '#a3312b', '#1d5fa8', '#b8791b', '#4b3d8f', '#0f7d86', '#8f2f63', '#2b2f36', '#c2541c', '#273a63', '#8c1f28', '#3f7d2c', '#5b4636', '#1b6fb3', '#7c2d1f', '#a83c78'];
  names.forEach((n, i) => {
    const x = (i % 8) * 256, y = i < 8 ? 0 : 256; c.fillStyle = i % 3 ? '#cbc4b6' : '#b9b3a8'; c.fillRect(x, y, 256, 256);
    window_(p, x + 14, y + 78, 142, 150, '#5b6064', 2, 1); window_(p, x + 172, y + 78, 66, 172, '#5b6064', 1, 1); b.fillStyle = '#ffffff'; b.fillRect(x + 6, y + 10, 244, 54);
    for (const [g, bg, fg] of [[c, cols[i], '#fff'], [e, cols[i], '#fff']] as [Ctx, string, string][]) { g.fillStyle = bg; g.fillRect(x + 8, y + 12, 240, 50); g.fillStyle = fg; g.font = '700 34px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n, x + 128, y + 39, 220); }
  });
});
export function metalRoof() {
  const g = canvas(256, 256); g.fillStyle = '#d6d6d4'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) { const gr = g.createLinearGradient(i * 32, 0, i * 32 + 32, 0); gr.addColorStop(0, '#8f8f8d'); gr.addColorStop(0.2, '#f0f0ee'); gr.addColorStop(0.7, '#cfcfcd'); gr.addColorStop(1, '#a4a4a2'); g.fillStyle = gr; g.fillRect(i * 32, 0, 32, 256); }
  blotches(g, 256, 256, 14, 60, '#7a6a58', 0.3);
  return tex(g);
}
export function leaves() {
  const g = canvas(256, 256); const cols = ['#3d5a26', '#4f7130', '#64873c', '#2f4a1f', '#7a9a4a'];
  for (let i = 0; i < 620; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()) * (78 + 40 * Math.abs(Math.sin(a * 3.5))), s = 5 + rnd() * 6;
    g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(rnd() * 6.283); g.fillStyle = cols[Math.floor(rnd() * 5)];
    g.beginPath(); g.ellipse(0, 0, s, s * 0.5, 0, 0, 7); g.fill(); g.restore();
  }
  return tex(g, true, false);
}
/** headlight pool on the road: bright near the car, fading forward; black = no light */
export function beam() {
  const g = canvas(256, 256); g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256); g.globalCompositeOperation = 'lighter';
  for (const cy of [104, 152]) for (let i = 0; i < 26; i++) { const x = 14 + i * 7.5, r = 12 + i * 2.7, k = Math.sin(Math.min(1, i / 7) * 1.57) * Math.max(0, 1 - i / 27) ** 1.3; const gr = g.createRadialGradient(x, cy, 0, x, cy, r); gr.addColorStop(0, `rgba(255,240,214,${0.16 * k})`); gr.addColorStop(1, 'rgba(255,240,214,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }
  return tex(g, true, false);
}
export function glow() {
  const g = canvas(128, 128); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.35, '#777'); gr.addColorStop(0.7, '#1c1c1c'); gr.addColorStop(1, '#000');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(g, true, false);
}
