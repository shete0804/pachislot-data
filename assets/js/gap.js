// データ抜けの判定(計算だけ。画面・通信なし)。
// firstDate の取り方: fetchAllStores の店データ(slug,name,pref,ward,anniversary_date,event_days,lat,lng)には最初の記録日の列が無いので、呼ぶ側がその店の days 行の最小の date を渡す。
// 抜け = 最初の記録の日から昨日までの間に、当たる日なのに平均差枚の数字が無い日(途中の欠落)。開始が最近なだけ・回数が少ないだけは抜けにしない。
// 今日は当日分がまだ入っていないので数えない。回数の足りなさ(等級の最小日数・勝ち点)は見ない。

const pad = (n) => String(n).padStart(2, '0');

// 日本時間の今日 'YYYY-MM-DD'
function todayJst() {
  const t = new Date(Date.now() + 9 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

// 店の days 行から最初の記録の日(なければ '')
export function firstDateOf(rows) {
  let min = '';
  for (const r of rows || []) if (r?.date && (!min || r.date < min)) min = r.date;
  return min;
}

// expectedDates: 日付条件に当たる日 / rows: days の行 / firstDate: 店の最初の記録の日 / today: 試験用(省略可)
// 周年は、firstDate より前の年が自然に外れるので「周年日が来ている年のうち記録がある年だけ」になる。
export function findGap(expectedDates, rows, firstDate, today = todayJst()) {
  const valuedSet = new Set();
  for (const r of rows || []) {
    if (r && typeof r.avg_diff === 'number' && Number.isFinite(r.avg_diff)) valuedSet.add(r.date);
  }
  const days = [...new Set(expectedDates || [])].sort()
    .filter((d) => firstDate && d >= firstDate && d < today);
  const missing = days.filter((d) => !valuedSet.has(d));
  return { expected: days.length, valued: days.length - missing.length, missing, hasGap: missing.length > 0 };
}
