import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchPublicUrl } from '../client/public-http.ts';
import { analyzeBbs } from '../service/analyze-bbs.ts';
import { BbsHttpError, checkBbsUrl } from '../service/check-bbs-url.ts';
import { storeIdPattern } from '../shared/store-id.ts';

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of request.setEncoding('utf8')) {
    body += chunk;
    if (body.length > 4096) throw new Error('Request body too large');
  }
  return JSON.parse(body);
}

export async function handleBatchRequest(
  request: IncomingMessage,
  response: ServerResponse,
  requestUrl = fetchPublicUrl,
  runAnalysis: (storeId: string) => Promise<string | undefined> = analyzeBbs,
): Promise<void> {
  let field: 'storeId' | 'url';
  let run: (input: string) => Promise<unknown>;
  switch (request.url) {
    case '/batch-api/analyze-bbs':
      field = 'storeId';
      run = runAnalysis;
      break;
    case '/batch-api/check-bbs-url':
      field = 'url';
      run = (url) => checkBbsUrl(url, requestUrl);
      break;
    default:
      response.writeHead(404).end();
      return;
  }

  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'POST' }).end();
    return;
  }

  if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] ?? '')) {
    response.writeHead(415).end();
    return;
  }

  let input: unknown;
  try {
    input = await readJsonBody(request);
  } catch {
    response.writeHead(400).end();
    return;
  }

  const value = input && typeof input === 'object' ? (input as Record<string, unknown>)[field] : undefined;
  if (typeof value !== 'string' || (field === 'storeId' && !storeIdPattern.test(value))) {
    response.writeHead(400).end();
    return;
  }

  try {
    const result = await run(value);
    if (typeof result === 'string') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify({ html: result }));
    } else {
      response.writeHead(204).end();
    }
  } catch (error) {
    if (error instanceof BbsHttpError && error.html !== undefined) {
      response.writeHead(422, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify({ html: error.html }));
    } else {
      response.writeHead(422).end();
    }
  }
}

if (import.meta.main) {
  createServer((request, response) => handleBatchRequest(request, response))
    .listen(8090, process.env.BATCH_HOST ?? '127.0.0.1');
}
