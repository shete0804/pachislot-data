// 順位づけの共通ルール(classic.html と同じ)
// 日数を考慮した勝率(ウィルソンの下限)
export function winScore(r) {
  const n = r.total_days || 0;
  if (!n) return -1;
  const p = (r.win_days || 0) / n;
  const z = 1.96;
  return (p + z * z / (2 * n) - z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / (1 + z * z / n);
}

// 日数がいちばん多い店の半分に満たない店は順位に入れない
export function enoughDays(rows) {
  const max = Math.max(0, ...rows.map((r) => r.total_days || 0));
  return rows.filter((r) => (r.total_days || 0) >= max / 2);
}
