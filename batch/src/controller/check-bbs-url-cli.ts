import { checkBbsUrl } from '../service/check-bbs-url.ts';
import { runCli } from './run-cli.ts';

await runCli(
  '使い方: npm --prefix batch run check-bbs-url -- <掲示板URL>',
  '掲示板URLの確認に失敗しました。',
  async (url) => {
    const status = await checkBbsUrl(url);
    console.log(`掲示板URLにアクセスできました (HTTP ${status})`);
  },
);
