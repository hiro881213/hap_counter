import { checkBbsUrl } from '../jobs/check-bbs-url/check-bbs-url.ts';

const args = process.argv.slice(2);
if (args.length !== 1) {
  console.error('使い方: npm --prefix batch run check-bbs-url -- <掲示板URL>');
  process.exitCode = 1;
} else {
  try {
    console.log(await checkBbsUrl(args[0]));
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : '掲示板URLの確認に失敗しました。');
    process.exitCode = 1;
  }
}
