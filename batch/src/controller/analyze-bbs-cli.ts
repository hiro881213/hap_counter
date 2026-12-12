import { analyzeBbs } from '../service/analyze-bbs.ts';
import { storeIdPattern } from '../shared/store-id.ts';
import { runCli } from './run-cli.ts';

const args = process.argv.slice(2);
const flag = args[1];
const skipRecentSuccess = flag !== '--skip-recent-success=false';
if (flag === '--skip-recent-success=true' || !skipRecentSuccess) args.splice(1, 1);

await runCli(
  '使い方: npm --prefix batch run analyze-bbs -- <店舗ID（UUID）> [--skip-recent-success=true|false]',
  '掲示板へのアクセスに失敗しました。',
  (storeId) => analyzeBbs(storeId, { skipRecentSuccess }),
  (storeId) => storeIdPattern.test(storeId),
  args,
);
