import { load, bounds, picture } from './mesh.mjs'; import sharp from 'sharp'; import fs from 'fs'
const [,, out, ...files] = process.argv, W = 300, c = [];
for (const [i, f] of files.entries()) { const t0 = Date.now(), { pieces } = await load('assets/car/' + f), b = bounds(pieces), ce = b.lo.map((v, k) => (v + b.hi[k]) / 2), half = Math.max(...b.lo.map((v, k) => b.hi[k] - v)) / 2 * 1.02;
 console.log(f, 'size', b.lo.map((v, k) => +(b.hi[k] - v).toFixed(2)).join(' x '), 'lo', b.lo.map((v) => +v.toFixed(2)).join(','), Date.now() - t0, 'ms');
 let k = 0; for (const d of [[1, 0, 0], [0, 0, 1], [0, 1, 0]]) c.push({ input: await picture(pieces, d, half, ce, W), left: k++ * W, top: i * W }); c.push({ input: Buffer.from(`<svg width="600" height="20"><text x="4" y="15" font-size="15" font-family="Arial" fill="#c00">${f}: from +X | from +Z | from top</text></svg>`), left: 0, top: i * W }); }
await sharp({ create: { width: 3 * W, height: files.length * W, channels: 3, background: '#999' } }).composite(c).jpeg().toFile(out);
