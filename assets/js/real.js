// 特定日の本物度(build_real_days.py)。登録された特定日が店の他の日より本当に強いかの判定。
// 判定は無料(real_days/index.json = {店番号: {v: 店の判定, p: {特定日の表記: 判定}}})。数字は会員だけ(member の real/<店番号>.json)。
// 判定: 2=本物 1=弱め 0=名ばかり。日数・回数が足りない店と特定日は、ファイルに載らず判定しない。
import { once } from './pages/cache.js';

export const REAL = 2;
const NAMES = { 2: '本物', 1: '弱め', 0: '名ばかり' };

export const fetchRealIndex = () => once('real-index', async () => {
  try {
    const response = await fetch(new URL('../real_days/index.json', import.meta.url));
    return response.ok ? await response.json() : {};
  } catch (error) {
    console.error(error);
    return {};
  }
});

// 判定の札。判定が無いとき(null/undefined)は何も出さない
export const realBadge = (verdict, label = '') => (verdict == null ? ''
  : `<span class="real-badge real-badge--${verdict}">${label}${NAMES[verdict]}</span>`);
