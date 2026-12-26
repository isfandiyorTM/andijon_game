// Turns Microsoft Rocketbox people (MIT licence) into small game files: public/people/<id>.glb and one file with all the movements.
// Input folder (made by scripts/people/export.py in Blender): glb/*.glb, and the .tga pictures. Usage: node scripts/people/build.mjs <glb folder> <picture folder> [anims|name...]
import { NodeIO, Logger, Verbosity } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { simplifyPrimitive, weldPrimitive, prune, dedup, meshopt } from '@gltf-transform/functions'; import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer'; import sharp from 'sharp'; import fs from 'node:fs';
const [GLB, PIC, ...only] = process.argv.slice(2); await Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]); fs.mkdirSync('public/people', { recursive: true });
const io = () => new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
/** uncompressed or run-length TGA -> raw pixels */
function tga(file) {
  const b = fs.readFileSync(file), type = b[2], w = b.readUInt16LE(12), h = b.readUInt16LE(14), bpp = b[16] / 8, flip = !(b[17] & 32), out = Buffer.alloc(w * h * 4); let p = 18 + b[0], i = 0; const put = (o) => { const y = Math.floor(i / w), k = ((flip ? h - 1 - y : y) * w + (i % w)) * 4; if (bpp >= 3) { out[k] = b[o + 2]; out[k + 1] = b[o + 1]; out[k + 2] = b[o]; out[k + 3] = bpp === 4 ? b[o + 3] : 255; } else { out[k] = out[k + 1] = out[k + 2] = b[o]; out[k + 3] = 255; } i++; };
  if (type === 2 || type === 3) while (i < w * h) { put(p); p += bpp; } else if (type === 10 || type === 11) while (i < w * h) { const c = b[p++], n = (c & 127) + 1; if (c & 128) { for (let q = 0; q < n; q++) put(p); p += bpp; } else for (let q = 0; q < n; q++) { put(p); p += bpp; } } else throw new Error(`${file}: tga type ${type}`); return { data: out, w, h };
}
const PEOPLE = fs.readdirSync(GLB).filter((f) => /^[A-Z]/.test(f)).map((f) => f.replace('.glb', '')), CLIPS = fs.readdirSync(GLB).filter((f) => /^[a-z]/.test(f)).map((f) => f.replace('.glb', ''));
for (const p of PEOPLE) if (!only.length || only.includes(p)) await person(p).catch((e) => console.log('FAILED', p, e.message)); if (!only.length || only.includes('anims')) await clips();

async function person(name) {
  const doc = await io().read(`${GLB}/${name}.glb`); doc.setLogger(new Logger(Verbosity.ERROR)); const root = doc.getRoot(), id = name.toLowerCase().replace('_adult', '').replace(/_/g, ''); let before = 0, after = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { if (/pistol/.test(p.getMaterial()?.getName() ?? '')) { p.dispose(); continue; } const n = p.getIndices().getCount() / 3; before += n; for (const s of p.listSemantics()) if (/TEXCOORD_1|COLOR|TANGENT/.test(s)) p.setAttribute(s, null); weldPrimitive(p); const face = /head|opacity/.test(p.getMaterial().getName()); simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: face ? 0.55 : 0.5, error: 0.004, lockBorder: true }); after += p.getIndices().getCount() / 3; }
  for (const m of root.listMaterials()) {
    const mn = m.getName().replace('equpiment', 'equipment').replace(/\.\d+$/, ''); if (/pistol/.test(mn)) continue; const f = `${PIC}/${mn}_color.tga`; if (!fs.existsSync(f)) throw new Error('no picture ' + f); const t = tga(f), hair = /opacity/.test(mn), size = /body/.test(mn) ? 1024 : 512; m.setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(/head/.test(mn) ? 0.62 : 0.85);
    let img = sharp(t.data, { raw: { width: t.w, height: t.h, channels: 4 } }); if (!hair) img = img.removeAlpha(); m.setBaseColorTexture(doc.createTexture(mn).setMimeType('image/webp').setImage(await img.resize(size, size, { fit: 'fill' }).webp({ quality: 82 }).toBuffer())); if (hair) m.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true);
  }
  for (const a of root.listAnimations()) a.dispose(); await doc.transform(prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: 'medium' })); const out = `public/people/${id}.glb`; await io().write(out, doc); console.log(out, Math.round(before), '->', Math.round(after), (fs.statSync(out).size / 1e6).toFixed(2), 'MB');
}
/** every movement as 15 pictures a second of the main bones, in whole numbers */
async function clips() {
  const FPS = 15, head = { fps: FPS, clips: {} }, chunks = []; let at = 0; const useful = /^Bip01( (Pelvis|Spine\d?|Neck|Head|[LR] (Clavicle|UpperArm|Forearm|Hand|Thigh|Calf|Foot|Toe0|Finger[01234]1?)))?$/;
  for (const c of CLIPS) {
    const doc = await io().read(`${GLB}/${c}.glb`), an = doc.getRoot().listAnimations()[0], rot = [], bones = []; let len = 0, move = null; if (!an) { console.log('no movement in', c); continue; }
    for (const ch of an.listChannels()) { const n = ch.getTargetNode()?.getName() ?? ''; if (!useful.test(n)) continue; const s = ch.getSampler(), t = s.getInput().getArray(); len = Math.max(len, t[t.length - 1]); if (ch.getTargetPath() === 'rotation') { bones.push(n); rot.push(s); } if (ch.getTargetPath() === 'translation' && n === 'Bip01') move = s; }
    len = Math.min(len, 10); const N = Math.round(len * FPS) + 1, q = new Int16Array(N * bones.length * 4), m = new Int16Array(N * 3), at2 = (s, time, size, unit) => { const t = s.getInput().getArray(), o = s.getOutput(); let i = 0; while (i < t.length - 2 && t[i + 1] < time) i++; const f = Math.max(0, Math.min(1, (time - t[i]) / (t[i + 1] - t[i] || 1))), a = o.getElement(i, []), b = o.getElement(Math.min(i + 1, o.getCount() - 1), []); const dot = unit ? a.reduce((x, v, k) => x + v * b[k], 0) : 1, r = a.map((v, k) => v + ((dot < 0 ? -b[k] : b[k]) - v) * f); if (unit) { const l = Math.hypot(...r); return r.map((v) => v / l); } return r; };
    for (let i = 0; i < N; i++) { bones.forEach((_, b) => at2(rot[b], i / FPS, 4, true).forEach((v, k) => (q[(i * bones.length + b) * 4 + k] = Math.round(v * 32767)))); (move ? at2(move, i / FPS, 3, false) : [0, 0, 0]).forEach((v, k) => (m[i * 3 + k] = Math.round(v * 8000))); }
    const x = []; for (let i = 0; i < N; i += Math.max(1, N - 1)) x.push([m[i * 3] / 8000, m[i * 3 + 1] / 8000, m[i * 3 + 2] / 8000].map((v) => v.toFixed(2)).join(' ')); console.log(c, len.toFixed(2) + ' s', bones.length, 'bones, root', x.join(' -> ')); head.clips[c] = { n: N, bones, at }; chunks.push(Buffer.from(q.buffer), Buffer.from(m.buffer)); at += q.byteLength + m.byteLength;
  }
  fs.writeFileSync('public/people/moves.json', JSON.stringify(head)); fs.writeFileSync('public/people/moves.bin', Buffer.concat(chunks)); console.log('moves.bin', (at / 1e3).toFixed(0), 'kB');
}
