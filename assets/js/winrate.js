// 勝率の共通の数え方(T3206)。画面の勝率はすべてここを通す。別の数え方を各ファイルに書かない。
// 決まり:
//  - 平均差枚が数 → 日数に入れる。0より大きければ勝ち(0は勝ちにしない)。
//  - 平均差枚が空で平均Gがある → 日数に入れる。勝ちには数えない。
//  - 平均差枚も平均Gも空 → 取れていない日。数えない。
//  - 期間内に、0以外の数の差枚が1日もない店(差枚を公開しない店) → 勝率は該当なし(null)。
//  - 平均差枚の平均は、欠けがあれば今までどおり該当なし(ここでは扱わない)。
const fin = (v) => v != null && v !== '' && Number.isFinite(Number(v));

export const diffOf = (r) => { const v = r ? (r.avg_diff ?? r.real_avg_diff) : null; return fin(v) ? Number(v) : null; };
export const gOf = (r) => (r && fin(r.avg_g) && Number(r.avg_g) > 0 ? Number(r.avg_g) : null);

// その日を日数に入れるか
export const countsAsDay = (r) => diffOf(r) !== null || gOf(r) !== null;
// 勝ちか(差枚が数で、0より大きい)
export const isWin = (r) => { const d = diffOf(r); return d !== null && d > 0; };
// 期間内に数字の差枚(0以外)が1日もない店(compare.js の noDiff と同じ判定の基本形)
export const noDiffRows = (rows) => !(rows || []).some((r) => { const d = diffOf(r); return d !== null && d !== 0; });

// rows → { days, wins, rate(0〜1。該当なしは null) }
export function winStats(rows) {
  const list = (rows || []).filter(countsAsDay);
  if (!list.length || noDiffRows(rows)) return { days: 0, wins: 0, rate: null };
  const wins = list.filter(isWin).length;
  return { days: list.length, wins, rate: wins / list.length };
}
export const winPercent = (rows) => { const s = winStats(rows); return s.rate == null ? null : Math.round(s.rate * 100); };
