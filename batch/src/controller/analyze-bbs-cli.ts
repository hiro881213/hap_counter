import { analyzeBbs } from '../service/analyze-bbs.ts';
import { storeIdPattern } from '../shared/store-id.ts';
import { runCli } from './run-cli.ts';

await runCli(
  '使い方: npm --prefix batch run analyze-bbs -- <店舗ID（UUID）>',
  '掲示板へのアクセスに失敗しました。',
  analyzeBbs,
  (storeId) => storeIdPattern.test(storeId),
);
