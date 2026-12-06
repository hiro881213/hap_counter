import { lookup } from 'node:dns/promises';
import { addAbortListener } from 'node:events';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

const blocked = new BlockList();
for (const [network, length] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['168.63.129.16', 32], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 3],
] as const) {
  blocked.addSubnet(network, length);
}
for (const [network, length] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]] as const) {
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

async function requestStatus(url: URL, signal: AbortSignal) {
  if (
    !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port
  ) {
    throw new Error('公開 HTTP(S) URL を指定してください。');
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = await resolveAddresses(hostname, signal);
  signal.throwIfAborted();
  if (addresses.length === 0 || addresses.some((entry) => !isPublicAddress(entry.address, entry.family))) {
    throw new Error('公開ネットワーク上のURLを指定してください。');
  }

  const request = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise<{ status: number; location?: string }>((resolve, reject) => {
    const outgoing = request(url, {
      agent: false,
      headers: { 'User-Agent': 'hap-counter-bbs-check/1.0' },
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
    }, (response) => {
      resolve({ status: response.statusCode ?? 502, location: response.headers.location });
      response.destroy();
    });
    outgoing.once('error', reject);
    outgoing.end();
  });
}

export async function fetchPublicUrl(initialUrl: URL, { signal }: { signal: AbortSignal }) {
  let url = initialUrl;
  for (let redirects = 0; redirects <= 5; redirects++) {
    const { status, location } = await requestStatus(url, signal);
    if (!location || ![301, 302, 303, 307, 308].includes(status)) {
      return new Response(null, { status });
    }
    url = new URL(location, url);
  }
  throw new Error('リダイレクト回数が上限を超えました。');
}
