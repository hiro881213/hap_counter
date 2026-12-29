import { closeDatabase } from '../repository/database.ts';
import { analyzeVisitors } from '../service/analyze-visitors.ts';
import { runCli } from './run-cli.ts';

const dryRun = '--dry-run';
const args = process.argv.slice(2);

try {
  await runCli(
    `使い方: npm --prefix batch run analyze-visitors [-- ${dryRun}]`,
    '人数の解析に失敗しました。',
    async argument => {
      const result = await analyzeVisitors({ dryRun: argument === dryRun });
      for (const { storeId, internalNo, reason } of result.review) {
        console.log(`要確認: 店舗 ${storeId} No.${internalNo} ${reason}`);
      }
      console.log(
        `自動: ${result.counted}件（男性${result.male}人・女性${result.female}人・性別不明${result.unknown}人）、要確認: ${result.review.length}件、` +
          (argument === dryRun ? '保存なし（確認のみ）' : `保存: ${result.saved}件`),
      );
    },
    argument => argument === '' || argument === dryRun,
    args.length ? args : [''],
  );
} finally {
  await closeDatabase();
}
