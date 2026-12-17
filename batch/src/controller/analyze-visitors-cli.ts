import { closeDatabase } from '../repository/database.ts';
import { analyzeVisitors } from '../service/analyze-visitors.ts';
import { storeIdPattern } from '../shared/store-id.ts';
import { runCli } from './run-cli.ts';

const allStores = '--all';
const dryRunFlag = '--dry-run';

const [target, ...flags] = process.argv.slice(2);
const dryRun = flags[0] === dryRunFlag;
const args = [target, ...flags.slice(dryRun ? 1 : 0)].filter(arg => arg !== undefined);

try {
  await runCli(
    `使い方: npm --prefix batch run analyze-visitors -- <店舗ID（UUID）|${allStores}> [${dryRunFlag}]`,
    '人数の解析に失敗しました。',
    async argument => {
      const result = await analyzeVisitors({ storeId: argument === allStores ? undefined : argument, dryRun });
      for (const { storeId, internalNo, reason } of result.review) {
        console.log(`要確認: 店舗 ${storeId} No.${internalNo} ${reason}`);
      }
      console.log(
        `自動: ${result.counted}件（男性${result.male}人・女性${result.female}人）、要確認: ${result.review.length}件、` +
          (dryRun ? '保存なし（確認のみ）' : `保存: ${result.saved}件`),
      );
    },
    argument => argument === allStores || storeIdPattern.test(argument),
    args,
  );
} finally {
  await closeDatabase();
}
