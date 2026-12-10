import { analyzeBbs } from '../jobs/analyze-bbs/analyze-bbs.ts';
import { storeIdPattern } from '../shared/store-id.ts';

const args = process.argv.slice(2);
const [storeId] = args;

if (args.length !== 1 || !storeId || !storeIdPattern.test(storeId)) {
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
