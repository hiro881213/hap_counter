import { closeDatabase } from '../repository/database.ts';
import { analyzeBbs } from '../service/analyze-bbs.ts';
import { storeIdPattern } from '../shared/store-id.ts';
import { runCli } from './run-cli.ts';

const args = process.argv.slice(2);
const flag = args[1];
const acceptsFlag =
  args.length === 2 && (flag === '--skip-recent-success=true' || flag === '--skip-recent-success=false');

try {
  await runCli(
    '使い方: npm --prefix batch run analyze-bbs -- <店舗ID（UUID）> [--skip-recent-success=true|false]',
    '掲示板へのアクセスに失敗しました。',
    storeId => analyzeBbs(storeId, { skipRecentSuccess: flag !== '--skip-recent-success=false' }),
    storeId => storeIdPattern.test(storeId),
    acceptsFlag ? args.slice(0, 1) : args,
  );
} finally {
  await closeDatabase();
}
