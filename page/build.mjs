// Builds the game as one HTML file that needs no server.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('.', import.meta.url));
const { output } = await build({ root, configFile: false, plugins: [react()], logLevel: 'warn', build: { write: false, modulePreload: false, assetsInlineLimit: 1e6 } });
const asset = test => output.filter(file => test.test(file.fileName)).map(file => file.code ?? file.source).join('\n');
const html = asset(/\.html$/)
  .replace(/\s*<script type="module"[^>]*><\/script>/, '')
  .replace(/\s*<link rel="stylesheet"[^>]*>/, () => '\n    <style>' + asset(/\.css$/) + '</style>')
  .replace('</body>', () => '<script type="module">' + asset(/\.js$/).replaceAll('</script', '<\\/script') + '</script></body>');
if (/(?:src|href)="[./]/.test(html.split('<script')[0])) throw new Error('The page still loads a separate file.');
const out = fileURLToPath(new URL('../dist-page/', import.meta.url));
await mkdir(out, { recursive: true });
await writeFile(out + 'index.html', html);
console.log('dist-page/index.html', Math.round(html.length / 1024) + ' kB');
