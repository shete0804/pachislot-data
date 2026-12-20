// 順位づけの共通ルール(classic.html と同じ)
// 並び替えの名前は daylist.js の SORT_LABELS が1か所(T2002)。ここは関数の中でだけ読む(読み込みの輪を避ける)
import { SORT_LABELS } from './daylist.js';
export const sortLabel = (key) => SORT_LABELS[key]?.tab || '';
export const sortNote = (key) => SORT_LABELS[key]?.note || '';

// 日数を考慮した勝率(ウィルソンの下限)
export function winScore(r) {
  const n = r.total_days || 0;
  if (!n) return -1;
  const p = (r.win_days || 0) / n;
  const z = 1.96;
  return (p + z * z / (2 * n) - z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / (1 + z * z / n);
}

// 強さランク S〜D(無料。数字は有料)。プラスだった割合(勝ち数/日数)で決める。
// 区切りは暫定(計算方法は docs/site_structure_plan.md 13章で未決定)。変えるときはここだけ直す。
// event=周年・特定日(全日の36%に対し周年74%・特定日55%)、store=店全体の直近180日(好調60%以上・苦戦30%以下の札と同じ線)
export const GRADE_MIN_DAYS = 3; // これより回数が少ないものは判定しない
const GRADE_CUTS = { event: [85, 70, 55, 40], store: [60, 50, 40, 30] };

export function strengthGrade(wins, total, kind = 'event') {
  if (!total || total < GRADE_MIN_DAYS) return '';
  if (!Number.isFinite(Number(total)) || !Number.isFinite(Number(wins ?? 0))) return ''; // 非数で NaN になり黙って「D」が付くのを防ぐ(T515)
  const i = GRADE_CUTS[kind].findIndex((cut) => (wins / total) * 100 >= cut);
  return 'SABCD'[i < 0 ? 4 : i];
}

// データ抜け(gap.js の findGap の結果 hasGap)の店だけ順位から外す。回数が少ないだけの店は残す。
// gapOf(row) は findGap の結果を返す(省略時は row.gap)。
export function withoutGap(rows, gapOf = (r) => r.gap) {
  return rows.filter((r) => !gapOf(r)?.hasGap);
}
