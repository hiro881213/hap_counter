import type { paths } from '../../../api-types/schema';

/** 公開画面のサーバーがブラウザーからの要求をバックエンドに転送する API のパス。 */
export const publicApiPaths: readonly string[] = ['/api/test'] satisfies (keyof paths)[];

export function apiTarget(): string {
  return process.env['API_TARGET'] || 'http://127.0.0.1:8080';
}
