import { mdiAccountQuestion, mdiFaceMan, mdiFaceWoman, mdiHeart } from '@mdi/js';
import type { BbsPost } from './store-record';

export const postAvatars = {
  MAN: { label: '男性', path: mdiFaceMan, color: '#32689f' },
  WOMAN: { label: '女性', path: mdiFaceWoman, color: '#aa406b' },
  CAPPLE: { label: 'カップル', path: mdiHeart, color: '#7651a0' },
  OTHER: { label: '謎の人', path: mdiAccountQuestion, color: '#626e7a' },
} satisfies Record<BbsPost['authorType'], { label: string; path: string; color: string }>;
