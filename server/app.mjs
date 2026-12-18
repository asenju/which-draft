import express from 'express';
import { ApiError, generate, listModels } from './providers.mjs';


export function createApp({ fetcher = fetch } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const host = (req.headers.host || '').toLowerCase();
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return res.status(403).json({ error: 'Local access only.' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
    const origin = req.headers.origin;
    if (origin !== `http://${req.headers.host}`) return res.status(403).json({ error: 'Request must come from this app.' });
    if (!req.is('application/json')) return res.status(415).json({ error: 'Use JSON.' });
    next();
  });
  app.use('/api', express.json({ limit: '900kb' }));
  for (const [route, handler] of [['models', listModels], ['generate', generate]]) {
    app.post(`/api/${route}`, async (req, res, next) => {
      const controller = new AbortController();
      const abort = () => { if (!res.writableEnded) controller.abort(); };
      res.on('close', abort);
      const timer = setTimeout(() => controller.abort(), route === 'models' ? 30000 : 600000);
      try { const result = await handler(req.body, { fetcher, signal: controller.signal });
        res.json(route === 'generate' ? { text: result.text, incomplete: result.incomplete } : result); }
      catch (error) { next(error); }
      finally { clearTimeout(timer); res.off('close', abort); }
    });
  }
  app.use('/api', (req, res) => res.status(404).json({ error: 'Unknown endpoint.' }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const message = error instanceof ApiError ? error.message : error.type === 'entity.too.large' ? 'This request is too large.' : error.type === 'entity.parse.failed' ? 'Invalid JSON.' : 'The request could not be completed.';
    res.status(error instanceof ApiError ? error.status : error.status || 500).json({ error: message });
  });
  return app;
}
