import { lookup } from 'node:dns/promises';
import { addAbortListener } from 'node:events';
import { Agent as HttpAgent, request as httpRequest } from 'node:http';
import type { IncomingMessage, RequestOptions } from 'node:http';
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { RequestBody } from '../model/bbs-analytics.ts';
import { isHttpUrl } from '../shared/http-url.ts';

const blocked = new BlockList();
for (const [network, length] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['168.63.129.16', 32],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(network, length);
}
for (const [network, length] of [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const) {
  blocked.addSubnet(network, length, 'ipv6');
}
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

function isPublicAddress(address: string, family: number): boolean {
  return family === 4
    ? !blocked.check(address)
    : family === 6 && globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

async function resolveAddresses(hostname: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const family = isIP(hostname);
  if (family) return [{ address: hostname, family }];

  let abortListener: ReturnType<typeof addAbortListener> | undefined;
  try {
    return await Promise.race([
      lookup(hostname, { all: true }),
      new Promise<never>((_resolve, reject) => {
        abortListener = addAbortListener(signal, () => reject(signal.reason));
      }),
    ]);
  } finally {
    abortListener?.[Symbol.dispose]();
  }
}

// 続けてページを取得する間だけ接続を使い回す。掲示板側で切断された接続を使わないよう、短時間で閉じる。
const agentOptions = { keepAlive: true, timeout: 1000 };
const agents = { 'http:': new HttpAgent(agentOptions), 'https:': new HttpsAgent(agentOptions) };

const redirectStatuses = [301, 302, 303, 307, 308];
const maxHtmlBytes = 5 * 1024 * 1024;

async function readHtml(response: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    size += chunk.length;
    if (size > maxHtmlBytes) throw new Error('掲示板のHTMLが5 MiBを超えました。');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks, size);
  const charset =
    response.headers['content-type']?.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
    bytes
      .subarray(0, 1024)
      .toString('latin1')
      .match(/<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return new TextDecoder().decode(bytes);
  }
}

async function requestPage(url: URL, signal: AbortSignal, includeHtml: boolean, body?: RequestBody) {
  if (!isHttpUrl(url) || url.port) {
    throw new Error('公開 HTTP(S) URL を指定してください。');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = await resolveAddresses(hostname, signal);
  signal.throwIfAborted();
  if (addresses.length === 0 || addresses.some(entry => !isPublicAddress(entry.address, entry.family))) {
    throw new Error('公開ネットワーク上のURLを指定してください。');
  }

  const protocol = url.protocol === 'https:' ? 'https:' : 'http:';
  const request = protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise<{ status: number; location?: string; html?: string }>((resolve, reject) => {
    const options: RequestOptions & { autoSelectFamily: boolean } = {
      agent: agents[protocol],
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        'User-Agent': 'hap-counter-bbs-check/1.0',
        ...(body !== undefined && {
          'Content-Type': typeof body === 'string' ? 'application/json' : 'application/x-www-form-urlencoded',
        }),
      },
      signal,
      autoSelectFamily: true,
      // 接続にも検証済みのアドレスを使用し、DNS の再解決を避ける。
      lookup: (_hostname, options, callback) => {
        if (options.all) {
          callback(null, addresses);
        } else {
          const { address, family } = addresses[0];
          callback(null, address, family);
        }
      },
    };
    const outgoing = request(url, options, response => {
      const status = response.statusCode ?? 502;
      const location = redirectStatuses.includes(status) ? response.headers.location : undefined;
      if (includeHtml && !location) {
        readHtml(response).then(html => resolve({ status, html }), reject);
      } else {
        resolve({ status, location });
        response.destroy();
      }
    });
    outgoing.once('error', reject);
    outgoing.end(body?.toString());
  });
}

export async function fetchPublicUrl(
  initialUrl: URL,
  { signal, includeHtml = false, body }: { signal: AbortSignal; includeHtml?: boolean; body?: RequestBody },
): Promise<{ status: number; html?: string }> {
  let url = initialUrl;
  for (let redirects = 0; redirects <= 5; redirects++) {
    const { status, location, html } = await requestPage(url, signal, includeHtml, body);
    if (!location) {
      return html === undefined ? { status } : { status, html };
    }
    url = new URL(location, url);
  }
  throw new Error('リダイレクト回数が上限を超えました。');
}
