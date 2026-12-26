// Downloads OpenStreetMap data for the whole of Andijan, tile by tile, into data/osm.
// Tiles already on disk are skipped, so it is safe to re-run. Data (c) OpenStreetMap contributors, ODbL.
import fs from 'node:fs';
const W = 72.282, S = 40.738, E = 72.41, N = 40.828, NX = 4, NY = 4;
const dir = new URL('../data/osm/', import.meta.url);
fs.mkdirSync(dir, { recursive: true });
const jobs = [];
for (let i = 0; i < NX; i++) for (let k = 0; k < NY; k++) {
  const b = [S + ((N - S) * k) / NY, W + ((E - W) * i) / NX, S + ((N - S) * (k + 1)) / NY, W + ((E - W) * (i + 1)) / NX].map((v) => v.toFixed(5)).join(',');
  jobs.push({ name: `big${i}_${k}.osm`, q: `[out:xml][timeout:120];(node(${b})[~"."~"."];way(${b});rel(${b})[building];);(._;>;);out;` });
}
const todo = jobs.filter((j) => !fs.existsSync(new URL(j.name, dir))); let failed = 0;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function worker() {
  for (let j; (j = todo.shift()); ) {
    let ok = false;
    for (let t = 0; t < 4 && !ok; t++) {
      try {
        const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: j.q }), headers: { 'user-agent': 'game-map-prototype/0.2' }, signal: AbortSignal.timeout(170000) });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const s = await r.text(); if (!s.trimEnd().endsWith('</osm>') || /<remark>[^<]*error/i.test(s)) throw new Error('truncated');
        fs.writeFileSync(new URL(j.name, dir), s); console.log(j.name, (s.length / 1e6).toFixed(1) + ' MB'); ok = true;
      } catch (e) { console.log(j.name, 'retry', e.message); await wait(15000 * (t + 1)); }
    }
    if (!ok) failed++;
  }
}
await Promise.all([worker(), worker()]); // two at a time, to be polite to the server
console.log(`done, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
