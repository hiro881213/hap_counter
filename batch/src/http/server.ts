import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { checkBbsUrl } from '../jobs/check-bbs-url/check-bbs-url.ts';
import { fetchPublicUrl } from './public-http.ts';

export async function handleBatchRequest(
  request: IncomingMessage,
  response: ServerResponse,
  requestUrl = fetchPublicUrl,
): Promise<void> {
  if (request.url !== '/batch-api/check-bbs-url') {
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
    let body = '';
    for await (const chunk of request.setEncoding('utf8')) {
      body += chunk;
      if (body.length > 4096) throw new Error('Request body too large');
    }
    input = JSON.parse(body);
  } catch {
    response.writeHead(400).end();
    return;
  }

  if (!input || typeof input !== 'object' || !('url' in input) || typeof input.url !== 'string') {
    response.writeHead(400).end();
    return;
  }

  try {
    await checkBbsUrl(input.url, requestUrl);
    response.writeHead(204).end();
  } catch {
    response.writeHead(422).end();
  }
}

if (import.meta.main) {
  createServer((request, response) => handleBatchRequest(request, response))
    .listen(8090, process.env.BATCH_HOST ?? '127.0.0.1');
}
