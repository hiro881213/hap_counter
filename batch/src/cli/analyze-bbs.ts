import { analyzeBbs } from '../jobs/analyze-bbs/analyze-bbs.ts';

const args = process.argv.slice(2);
const [storeId] = args;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

if (args.length !== 1 || !storeId || !uuidPattern.test(storeId)) {
  console.error('使い方: npm --prefix batch run analyze-bbs -- <店舗ID（UUID）>');
  process.exitCode = 1;
} else {
  try {
    await analyzeBbs(storeId);
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : '掲示板へのアクセスに失敗しました。');
    process.exitCode = 1;
  }
}
