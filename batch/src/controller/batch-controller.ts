import { closeDatabase } from '../repository/database.ts';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import * as v from 'valibot';
import { fetchPublicUrl } from '../client/public-http.ts';
import { analyzeBbs } from '../service/analyze-bbs.ts';
import { analyzeVisitors } from '../service/analyze-visitors.ts';
import { BbsHttpError, checkBbsUrl } from '../service/check-bbs-url.ts';
import { isCalendarDate } from '../shared/business-date.ts';
import { storeIdPattern } from '../shared/store-id.ts';

const checkInputSchema = v.object({ url: v.string() });

const analyzeInputSchema = v.pipe(
  v.object({
    storeId: v.pipe(v.string(), v.regex(storeIdPattern)),
    skipRecentSuccess: v.optional(v.boolean()),
    targetDate: v.optional(v.custom<string>(isCalendarDate)),
    untilSavedPost: v.optional(v.boolean()),
  }),
  // 取得日付と、登録済みの投稿Noまでの取得は同時に指定できない。
  v.check(({ targetDate, untilSavedPost }) => !untilSavedPost || targetDate === undefined),
);

const paths = ['/batch-api/analyze-bbs', '/batch-api/analyze-visitors', '/batch-api/check-bbs-url'];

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
  const path = request.url ?? '';
  if (!paths.includes(path)) {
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

  if (path === '/batch-api/analyze-visitors') {
    try {
      await countVisitors();
      response.writeHead(204).end();
    } catch (error) {
      console.error('人数の解析に失敗しました。', error instanceof Error ? error.message : error);
      response.writeHead(422).end();
    }
    return;
  }

  if (path === '/batch-api/check-bbs-url') {
    const { success, output } = v.safeParse(checkInputSchema, input);
    if (!success) {
      response.writeHead(400).end();
      return;
    }
    try {
      await checkBbsUrl(output.url, requestUrl);
      response.writeHead(204).end();
    } catch {
      response.writeHead(422).end();
    }
    return;
  }

  const { success, output } = v.safeParse(analyzeInputSchema, input);
  if (!success) {
    response.writeHead(400).end();
    return;
  }
  const { storeId, ...options } = output;
  try {
    const html = await runAnalysis(storeId, options);
    writeAnalysisResponse(response, html === undefined ? 204 : 200, html);
  } catch (error) {
    writeAnalysisResponse(response, 422, error instanceof BbsHttpError ? error.html : undefined);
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
