import { Builder, type CityIndex, type TileData } from './cityBuild';
// Background worker: downloads map tiles and turns them into meshes.
let builder: Promise<Builder>, base = '';
self.onmessage = async (e: MessageEvent<{ base?: string; hq?: boolean; key?: string }>) => {
  const m = e.data; if (m.base) { base = m.base; builder = fetch(base + 'index.json').then((r) => r.json()).then((ix: CityIndex) => new Builder(ix, !!m.hq)); return; }
  try {
    const b = await builder, r = await fetch(`${base}${m.key}.json`); if (!r.ok) throw new Error(`tile ${m.key}: ${r.status}`); const t = b.build(m.key!, (await r.json()) as TileData), move: Transferable[] = [];
    for (const w of t.walls) if (w) move.push(w.pos.buffer, w.nrm.buffer, w.uv.buffer, w.col.buffer, w.idx.buffer); for (const g of t.ground) if (g) move.push(g.pos.buffer, g.idx.buffer); for (const a of [t.trees, t.lamps, t.parks, t.poles, t.towers, t.wires, t.hard.v, t.hard.i]) move.push(a.buffer);
    (self as unknown as Worker).postMessage(t, move);
  } catch (err) { (self as unknown as Worker).postMessage({ key: m.key, error: String(err) }); }
};
