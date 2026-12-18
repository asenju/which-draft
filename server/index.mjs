import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import { createApp } from './app.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.env.PORT || 4317);
const app = createApp();
const server = createServer(app);
if (process.argv.includes('--production')) {
  app.use(express.static(path.join(root, 'dist')));
} else {
  const { createServer: createViteServer } = await import('vite');
  const vite = await createViteServer({ root, server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
  app.use(vite.middlewares);
}
server.listen(port, '127.0.0.1', () => console.log(`Which Draft is ready at http://127.0.0.1:${port}`));
