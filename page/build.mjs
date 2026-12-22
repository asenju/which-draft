// Builds the game as one HTML file that needs no server.
// Pass a draft set file to bundle it: npm run build:page -- my-set.json
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { readSet, setFile } from '../src/eval.js';

const root = fileURLToPath(new URL('.', import.meta.url));
const file = process.argv[2];
const set = file ? readSet(await readFile(file, 'utf8')) : null;
// Saved games point at this ID. Changed drafts get a new one, so old picks never count for new text.
if (set) set.id = 'bundled-' + file.replace(/^.*[/\\]|\.json$/g, '') + '-' + createHash('sha256').update(JSON.stringify(setFile(set))).digest('hex').slice(0, 12);
const { output } = await build({ root, define: { __SET__: JSON.stringify(set) }, configFile: false, plugins: [react()], logLevel: 'warn', build: { write: false, modulePreload: false, assetsInlineLimit: 1e6 } });
const asset = test => output.filter(file => test.test(file.fileName)).map(file => file.code ?? file.source).join('\n');
const html = asset(/\.html$/)
  .replace(/\s*<script type="module"[^>]*><\/script>/, '')
  .replace(/\s*<link rel="stylesheet"[^>]*>/, () => '\n    <style>' + asset(/\.css$/) + '</style>')
  .replace('</body>', () => '<script type="module">' + asset(/\.js$/).replaceAll('</script', '<\\/script').replaceAll('<!--', '\\x3C!--') + '</script></body>');
if (/(?:src|href)="[./]/.test(html.split('<script')[0])) throw new Error('The page still loads a separate file.');
const out = fileURLToPath(new URL('../dist-page/', import.meta.url));
await mkdir(out, { recursive: true });
await writeFile(out + 'index.html', html);
console.log('dist-page/index.html', Math.round(html.length / 1024) + ' kB');
