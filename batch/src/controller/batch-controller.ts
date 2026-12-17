import { closeDatabase } from '../repository/database.ts';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fetchPublicUrl } from '../client/public-http.ts';
import { analyzeBbs } from '../service/analyze-bbs.ts';
import { analyzeVisitors } from '../service/analyze-visitors.ts';
import { BbsHttpError, checkBbsUrl } from '../service/check-bbs-url.ts';
import { isCalendarDate } from '../shared/business-date.ts';
import { storeIdPattern } from '../shared/store-id.ts';

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of request.setEncoding('utf8')) {
    body += chunk;
    if (body.length > 4096) throw new Error('Request body too large');
  }
  return JSON.parse(body);
}

function writeAnalysisResponse(response: ServerResponse, status: number, html?: string): void {
  if (html === undefined) {
    response.writeHead(status).end();
    return;
  }
  response
    .writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    .end(JSON.stringify({ html }));
}

export async function handleBatchRequest(
  request: IncomingMessage,
  response: ServerResponse,
  requestUrl = fetchPublicUrl,
  runAnalysis: (
    storeId: string,
    options: { skipRecentSuccess?: boolean; targetDate?: string; untilSavedPost?: boolean },
  ) => Promise<string | undefined> = analyzeBbs,
  countVisitors: () => Promise<unknown> = analyzeVisitors,
): Promise<void> {
  let field: 'storeId' | 'url' | undefined;
  switch (request.url) {
    case '/batch-api/analyze-bbs':
      field = 'storeId';
      break;
    case '/batch-api/analyze-visitors':
      break;
    case '/batch-api/check-bbs-url':
      field = 'url';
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

  if (field === undefined) {
    try {
      await countVisitors();
      response.writeHead(204).end();
    } catch (error) {
      console.error('人数の解析に失敗しました。', error instanceof Error ? error.message : error);
      response.writeHead(422).end();
    }
    return;
  }

  const fields = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const value = fields[field];
  if (typeof value !== 'string' || (field === 'storeId' && !storeIdPattern.test(value))) {
    response.writeHead(400).end();
    return;
  }

  try {
    if (field === 'url') {
      await checkBbsUrl(value, requestUrl);
      response.writeHead(204).end();
      return;
    }

    const { skipRecentSuccess, targetDate, untilSavedPost } = fields;
    if (
      (skipRecentSuccess !== undefined && typeof skipRecentSuccess !== 'boolean') ||
      (targetDate !== undefined && !isCalendarDate(targetDate)) ||
      (untilSavedPost !== undefined && typeof untilSavedPost !== 'boolean') ||
      (untilSavedPost && targetDate !== undefined)
    ) {
      response.writeHead(400).end();
      return;
    }
    const html = await runAnalysis(value, { skipRecentSuccess, targetDate, untilSavedPost });
    writeAnalysisResponse(response, html === undefined ? 204 : 200, html);
  } catch (error) {
    const html = field === 'storeId' && error instanceof BbsHttpError ? error.html : undefined;
    writeAnalysisResponse(response, 422, html);
  }
}

if (import.meta.main) {
  const server = createServer((request, response) => handleBatchRequest(request, response)).listen(
    8090,
    process.env.BATCH_HOST ?? '127.0.0.1',
  );
  const shutdown = () => server.close(() => void closeDatabase());
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
