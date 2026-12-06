export function isHttpUrl(url: URL | null): url is URL {
  return url !== null && (url.protocol === 'http:' || url.protocol === 'https:')
    && !url.username && !url.password;
}
