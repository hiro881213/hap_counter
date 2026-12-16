import { closeDatabase } from '../repository/database.ts';
import { analyzeBbs } from '../service/analyze-bbs.ts';
import { isCalendarDate } from '../shared/business-date.ts';
import { storeIdPattern } from '../shared/store-id.ts';
import { runCli } from './run-cli.ts';

const skipPrefix = '--skip-recent-success=';
const datePrefix = '--target-date=';

const options: { skipRecentSuccess?: boolean; targetDate?: string } = {};
// 認識できない引数や重複した指定は残し、使い方の表示につなげる。
const args = process.argv.slice(2).filter((arg, index) => {
  if (index === 0) return true;
  if (options.skipRecentSuccess === undefined && [`${skipPrefix}true`, `${skipPrefix}false`].includes(arg)) {
    options.skipRecentSuccess = arg === `${skipPrefix}true`;
    return false;
  }
  const date = arg.startsWith(datePrefix) ? arg.slice(datePrefix.length) : undefined;
  if (options.targetDate === undefined && isCalendarDate(date)) {
    options.targetDate = date;
    return false;
  }
  return true;
});

try {
  await runCli(
    '使い方: npm --prefix batch run analyze-bbs -- <店舗ID（UUID）> [--skip-recent-success=true|false] [--target-date=YYYY-MM-DD]',
    '掲示板へのアクセスに失敗しました。',
    storeId => analyzeBbs(storeId, options),
    storeId => storeIdPattern.test(storeId),
    args,
  );
} finally {
  await closeDatabase();
}
