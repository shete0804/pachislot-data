// 店の分析: 台番別累計(期間切替つき)の描画。3/7/30日は無料で表示、90/180/365日は鍵の文言(会員は表示)。
// データは読まない。days = {日付: {units}} を受け取って HTML 文字列を返すだけ(配線は呼ぶ側)。
import { escapeHtml, nameText, signedMai } from '../format.js';
import { paywallBox } from '../paywall.js';
import { unitTotals } from './store-units-total.js';
import { card, locked, table } from './store-parts.js';
import { TAB_NAMES } from './store-units-total.js';

export const DAIBAN_FREE_PERIODS = [3, 7, 30];
export const DAIBAN_PAID_PERIODS = [90, 180, 365];
const TITLE = TAB_NAMES.daiban;
const UNIT_DAYS = 60; // 台番のデータが残る日数。store-day.js の FREE_DAYS(直近60日)と同じ値

const chips = (selected, isMember) => `<div class="chips chips--three chips--daiban">${[...DAIBAN_FREE_PERIODS, ...DAIBAN_PAID_PERIODS]
  .map((n) => (DAIBAN_PAID_PERIODS.includes(n) && !isMember
    ? `<button type="button" class="is-locked" style="opacity:.6" data-daiban-period="${n}" aria-pressed="${n === selected}" title="有料">🔒${n}日</button>`
    : `<button type="button" data-daiban-period="${n}" aria-pressed="${n === selected}">${n}日</button>`)).join('')}</div>`;

// 期間が不正なら30日にそろえる。未会員の90日以上は、表の代わりに鍵(ダミー値+有料の枠)を返す
export function renderDaibanCum(days, { period = 30, isMember = false } = {}) {
  const p = [...DAIBAN_FREE_PERIODS, ...DAIBAN_PAID_PERIODS].includes(Number(period)) ? Number(period) : 30;
  const head = ['台番', '累計差枚', '機種'];
  if (DAIBAN_PAID_PERIODS.includes(p) && !isMember) {
    return card('data', 'daiban-cum', TITLE, chips(p, isMember)
      + table(head, [1, 2, 3].map(() => [locked('█', '番', ''), locked('+████', '枚'), locked('██████', '', '')]))
      + paywallBox(`${p}日の台番の詳細を見る`));
  }
  if (p > UNIT_DAYS) return card('data', 'daiban-cum', TITLE, chips(p, isMember) + `<p class="state">台番のデータは直近${UNIT_DAYS}日分だけ</p>`);
  const list = days && Object.keys(days).length ? unitTotals(days, p) : [];
  const actual = Object.keys(days || {}).sort().filter((d) => Array.isArray(days[d]?.units) && days[d].units.length > 0).slice(-p).length; // units の無い日は数えない(表の日数と合わせる)
  const rows = list.map(({ unit, current }) => [
    nameText(unit), // 台番が欠けても「undefined」を出さない(store-dent.js と同じ「該当なし」)
    current.diffDays
      ? `<span class="${current.diff >= 0 ? 'plus' : 'minus'}">${signedMai(current.diff)}</span>`
      : '該当なし',
    `<span style="min-width:0;overflow-wrap:break-word;word-break:keep-all">${nameText(current.machine)}</span>`,
  ]);
  return card('data', 'daiban-cum', TITLE, chips(p, isMember)
    + (actual > 0 ? `<p class="state">${actual}日分</p>` : '') // 0日のとき「0日分」と下の「データがありません」が食い違わない
    + (rows.length ? table(head, rows) : '<p class="state">台番ごとのデータがありません</p>'));
}
