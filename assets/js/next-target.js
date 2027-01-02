// お気に入り店の「次の狙い日」と、その種類(周年・特定日)の過去の勝率。
// 勝ち = その日の平均差枚が0以上(公開データでは負の日が null。会員は実数なので、null か負なら負け)。
import { matchingPatterns } from './events.js';
import { toISODate, toMMDD } from './format.js';
import { countsAsDay, isWin, noDiffRows } from './winrate.js';

const LOOKAHEAD_DAYS = 366;

// 日付の文字列 'YYYY-MM-DD' → その日の0時
const parseISO = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

// その日が当たる狙い日の表記。周年が先頭。{ kind: 'anniv' | 'event', label }
export function hitsOn(store, date) {
  const hits = [];
  if (store.anniversary_date === toMMDD(date)) hits.push({ kind: 'anniv', label: '周年日' });
  for (const label of matchingPatterns(store.event_days, date)) hits.push({ kind: 'event', label });
  return hits;
}

// today(0時)以降でいちばん近い狙い日。登録が無い・1年先まで無いときは null
export function nextTarget(store, today) {
  for (let ahead = 0; ahead <= LOOKAHEAD_DAYS; ahead++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead);
    const hits = hitsOn(store, date);
    if (hits.length) return { date, hits, primary: hits[0] };
  }
  return null;
}

// days = [{date: 'YYYY-MM-DD', avg_diff}](その店の全期間)。today より前で、同じ種類の日だけを数える
export function pastRecord(store, hit, days, today) {
  const before = toISODate(today);
  let total = 0;
  let plus = 0;
  for (const row of days) {
    if (!row || !row.date || row.date >= before) continue; // 日付が欠けた行で落ちない
    // 差枚が取れていない日は日数にも入れない(負けに数えない。店ページ・2店比較と同じ数え方)
    if (!countsAsDay(row)) continue; // 共通の数え方(winrate.js): 差枚空でも平均Gがあれば日数に入れる(勝ちにしない)
    const date = parseISO(row.date);
    if (Number.isNaN(date.getTime())) continue; // 形が崩れた日付は数えない(「NaN-NaN」と照合しない)
    const same = hit.kind === 'anniv'
      ? store.anniversary_date === toMMDD(date)
      : matchingPatterns(hit.label, date).length > 0;
    if (!same) continue;
    total++;
    if (isWin(row)) plus++; // 店ページの勝ち(差枚が0より大きい日)と同じ数え方。0枚の日は勝ちにしない
  }
  if (noDiffRows(days)) return { total: 0, plus: 0, rate: null }; // 差枚を出さない店は勝率を該当なし
  return { total, plus, rate: total ? Math.round((100 * plus) / total) : null };
}

// 次の狙い日の過去の勝率は有料会員だけ(T072)。member は auth.js の member(paid_check() の結果)。
// 未課金には数字を渡さない: { locked: true } だけを返し、日別データも読まない。
export function pastRecordFor(member, store, hit, loadDays, today) {
  if (member !== true) return Promise.resolve({ locked: true });
  return loadDays().then((days) => pastRecord(store, hit, days, today));
}

// 未課金に見せる鍵とぼかしのダミー値(本物の数字ではない)。タップで会員案内へ
const blur = (dummy) => `<span class="locked plus">${dummy}</span>`;
// 呼び先が <a> の中(店リンク)なので、入れ子にならないよう <a> は使わない
export const lockedRecordHtml = () =>
  `🔒 過去の勝率 ${blur('██%')}(${blur('██')}勝/${blur('██')}日) 有料会員で表示`; // 会員の表示(my.js)と同じ「勝率 n%(n勝/n日)」(仕様書 A-2)
