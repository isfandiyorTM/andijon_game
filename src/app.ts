/** The page around the game: full screen, and the Download button that makes an app of the website. */
interface InstallEvent extends Event { prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }> }
type Files = Record<string, [hash: string, bytes: number]>;
const $ = (id: string) => document.getElementById(id)!, root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }, mode = (m: string) => matchMedia(`(display-mode: ${m})`).matches;
const phone = Math.min(screen.width, screen.height) < 600, apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const canFull = !!(root.requestFullscreen ?? root.webkitRequestFullscreen), installed = () => mode('standalone') || mode('fullscreen') && !document.fullscreenElement || !!(navigator as { standalone?: boolean }).standalone;

let was = false, left = false, asking = false; // left = the player closed the full screen: leave it so
/** a phone lies on its side to drive; Esc stays a key of the game where the browser allows it */
function settle() { if (phone) void (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.('landscape').catch(() => {}); void (navigator as unknown as { keyboard?: { lock?: (k: string[]) => Promise<void> } }).keyboard?.lock?.(['Escape'])?.catch(() => {}); }
export function goFull(force = false) { if (force) left = false; if (asking) return; if (left || document.fullscreenElement || !canFull) { if (!canFull) settle(); return; } if (root.requestFullscreen) { asking = true; root.requestFullscreen({ navigationUI: 'hide' }).then(settle).catch(() => {}).finally(() => (asking = false)); } else root.webkitRequestFullscreen!(); }
export function toggleFull() { if (document.fullscreenElement) void document.exitFullscreen(); else goFull(true); }

/** Browsers open full screen only after a click, a tap or a key: the very first one does it. */
export function fullOnFirstTouch() {
  const go = (e: Event) => { if ((e.target as HTMLElement).closest?.('#get, #full, #getBox, a') || (e as KeyboardEvent).key === 'Escape') return; for (const t of ['pointerup', 'keydown']) removeEventListener(t, go, true); if (!mode('fullscreen')) goFull(); }; for (const t of ['pointerup', 'keydown']) addEventListener(t, go, true);
  document.addEventListener('fullscreenchange', () => { const on = !!document.fullscreenElement; if (was && !on) left = true; was = on; $('full').setAttribute('aria-pressed', String(on)); }); $('full').hidden = !canFull; $('full').addEventListener('click', toggleFull);
}

/** keeps every file of the game on the device; the service worker (public/sw.js) stores what passes through it */
async function keepAll(say: (part: number, mb: number) => void) {
  const l = Object.entries((await (await fetch('./files.json', { cache: 'no-store' })).json()) as Files), all = l.reduce((s, [, f]) => s + f[1], 0), cache = await caches.open('andijon'); let done = 0, bad = 0; await navigator.storage?.persist?.().catch(() => false);
  const work = async () => { for (let f = l.pop(); f; f = l.pop()) { const [p, [hash, n]] = f, u = new URL(p, document.baseURI).href; try { if (!(await cache.match(`${u}?v=${hash}`))) { const r = await fetch(u); if (!r.ok) throw new Error(String(r.status)); await r.arrayBuffer(); } } catch { bad++; } done += n; say(done / all, all / 1e6); } }; await Promise.all([work(), work(), work(), work()]); return !bad;
}
export function downloadButton() {
  let ask: InstallEvent | null = null, busy = false; const box = $('getBox'), text = $('getText'), now = $('getNow') as HTMLButtonElement, save = $('getSave') as HTMLButtonElement, show = (on: boolean) => { box.hidden = !on; if (on) $('getClose').focus(); };
  const offline = () => !!navigator.serviceWorker?.controller, how = () => { now.hidden = !ask; save.hidden = !offline(); if (busy) return; text.innerHTML = installed() ? 'The game is already an app on this device.' : ask ? 'The game becomes an app with its own icon. It opens in full screen.' : apple ? '<ol><li>Tap the Share button <b>⎋</b> of Safari.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Open the game from its new icon. It opens in full screen.</li></ol>' : /Firefox|Safari(?!.*Chrom)/.test(navigator.userAgent) ? 'Open this page in Chrome or Edge and press Download there.' : 'Open the menu of the browser (<b>⋮</b> or <b>…</b>) and choose <b>Install app</b> or <b>Add to Home screen</b>. If it is not in the menu, the game is already installed.'; };
  const keep = async () => { if (busy || !offline()) return; busy = true; save.disabled = true; const ok = await keepAll((f, mb) => { text.textContent = `Saving the game on this device: ${Math.round(f * mb)} of ${Math.round(mb)} MB`; $('getBar').style.transform = `scaleX(${f})`; }).catch(() => false); text.textContent = ok ? 'Done. The game now works without internet too.' : 'Not everything could be saved. Check the internet connection and the free space, then try again.'; busy = false; save.disabled = false; save.hidden = ok; };
  const install = async () => { if (!ask) return; const e = ask; ask = null; const r = await e.prompt().catch(() => null); if (r?.outcome === 'accepted') { show(true); how(); void keep(); } else how(); };
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ask = e as InstallEvent; how(); }); addEventListener('appinstalled', () => { ask = null; how(); }); navigator.serviceWorker?.addEventListener('controllerchange', how);
  $('get').addEventListener('click', () => { if (ask) void install(); else { how(); show(true); } }); now.addEventListener('click', () => void install()); save.addEventListener('click', () => void keep()); $('getClose').addEventListener('click', () => show(false)); box.addEventListener('click', (e) => { if (e.target === box) show(false); }); addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) { e.stopImmediatePropagation(); show(false); } }, true);
}
/** only in the built game: while programming it would keep old files */
export function worker() { if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('no offline mode:', e)); }
