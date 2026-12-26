import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** dist/files.json: version and size of every file, for playing without internet (public/sw.js) */
const fileList = (): Plugin => ({
  name: 'file-list', apply: 'build', closeBundle() {
    const l: Record<string, [string, number]> = {}; for (const e of readdirSync('dist', { recursive: true, withFileTypes: true })) { if (!e.isFile()) continue; const f = join(e.parentPath, e.name), p = relative('dist', f).replace(/\\/g, '/'); if (/^(sw\.js|files\.json|index\.html)$/.test(p)) continue; const b = readFileSync(f); l[p] = [createHash('sha1').update(b).digest('hex').slice(0, 10), b.length]; } writeFileSync('dist/files.json', JSON.stringify(l));
  },
});
// The built game is played on 5180. While programming it runs on 5181, so that the two never mix their files.
export default defineConfig({ base: './', plugins: [fileList()], server: { port: 5181, strictPort: true }, preview: { port: 5180, strictPort: true }, build: { target: 'es2022', chunkSizeWarningLimit: 4000 } });
