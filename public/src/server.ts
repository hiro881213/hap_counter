import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { join } from 'node:path';
import { apiTarget, publicApiPaths } from './app/api-target.server';

const app = express();
const angularApp = new AngularNodeAppEngine();

app.disable('x-powered-by');

// 管理 API を外部に公開しないよう、公開画面で使うパスだけをバックエンドに転送する。
app.use(createProxyMiddleware({ target: apiTarget(), pathFilter: path => publicApiPaths.includes(path) }));
app.use('/api', (_req, res) => {
  res.sendStatus(404);
});

// Angular は `//` で始まるパスを描画できず HTTP 500 になるため、先に断る。
app.use((req, res, next) => {
  if (/^[/\\]{2}/.test(req.url)) res.sendStatus(400);
  else next();
});

app.use(express.static(join(import.meta.dirname, '../browser'), { maxAge: '1y', index: false, redirect: false }));

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then(response => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url)) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, error => {
    if (error) throw error;
    console.log(`公開画面を http://localhost:${port} で起動しました`);
  });
}

// Angular CLI の開発サーバーが使う。
export const reqHandler = createNodeRequestHandler(app);
