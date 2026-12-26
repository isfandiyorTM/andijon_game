// Keeps the files of the game on the device, so that it starts fast and plays without internet.
// files.json (made by the build) says which version of every file is the right one: { path: [hash, bytes] }.
const NAME = 'andijon', BASE = new URL('./', self.location).href; let list = null;
const store = () => caches.open(NAME);
async function files() { if (!list) { const r = await (await store()).match(BASE + 'files.json'); list = r ? await r.json() : {}; } return list; }
/** the newest page and the newest list belong together: take both or none */
async function fresh(page) {
  const o = { cache: 'no-store', signal: AbortSignal.timeout(6000) }, [p, l] = await Promise.all([fetch(page, o), fetch(BASE + 'files.json', o)]); if (!p.ok || !l.ok) throw new Error('not reachable'); const c = await store(), next = await l.clone().json(); await Promise.all([c.put(BASE + 'index.html', p.clone()), c.put(BASE + 'files.json', l)]); list = next; return p;
}
async function tidy() { const c = await store(), l = await files(), good = new Set(Object.entries(l).map(([p, f]) => `${BASE}${p}?v=${f[0]}`)); for (const k of await c.keys()) if (k.url.includes('?v=') && !good.has(k.url)) await c.delete(k); }
async function file(path, req) { const f = (await files())[path]; if (!f) return fetch(req); const c = await store(), key = `${BASE}${path}?v=${f[0]}`, hit = await c.match(key); if (hit) return hit; const r = await fetch(req.url, { cache: 'no-cache' }); if (r.status === 200) await c.put(key, r.clone()).catch(() => {}); return r; }

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(fresh(BASE).then(async (p) => { void p; const l = await files(); await Promise.all(Object.keys(l).filter((k) => /^(assets|icons)\/|webmanifest$/.test(k)).map((k) => file(k, new Request(BASE + k)))); })); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), at = u.origin + u.pathname; if (e.request.method !== 'GET' || !at.startsWith(BASE)) return; const path = decodeURI(at.slice(BASE.length));
  if (e.request.mode === 'navigate') { if (path && path !== 'index.html') return; e.respondWith(fresh(BASE).catch(async () => (await (await store()).match(BASE + 'index.html')) ?? fetch(e.request))); e.waitUntil(new Promise((r) => setTimeout(r, 8000)).then(tidy).catch(() => {})); return; }
  if (path === 'files.json' || path === 'sw.js') return; e.respondWith(file(path, e.request));
});
