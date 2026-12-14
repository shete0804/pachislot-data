// 店ページの出玉データで共通に使う部品
import { realTag, signedMai, toISODate } from '../format.js';
import { tier } from '../tier.js';

export const locked = (dummy, unit, sign = 'plus') => `<span class="locked ${sign}">${dummy}</span>${unit}`;
export const lockedMai = () => locked('+███', '枚');
export const round1 = (v) => Math.round(v * 10) / 10;
export const value = (r) => {
  const v = r.avg_diff ?? r.real_avg_diff;
  return v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
};
export const average = (values) => values.reduce((s, v) => s + v, 0) / values.length;
// 値が無い・数でないときは色を付けず「該当なし」だけ(以前は null が緑の「該当なし」、NaN が赤の「該当なし」になった)
export const colored = (v) => (v == null || v === '' || !Number.isFinite(Number(v))
  ? '該当なし' : `<span class="${Number(v) >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`);
// 値が無い日は、まだ取れていない日
// マイナスの日は実差枚の札を付ける
export const dayValue = (r) => (value(r) == null ? '該当なし' : colored(value(r)) + realTag(value(r)));
// 平均差枚。1日でも値が欠けていたら、偏るので出さない
export function avgHtml(recs) {
  const values = recs.map(value);
  return !values.length || values.includes(null) ? '該当なし' : colored(round1(average(values)));
}

export const toDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toISODate(d);
};

// 店ページの集計期間。基本は直近180日(2026-12-09 ユーザー指示)。タブで切り替える
export const SPANS = [30, 90, 180, 365, 'all'];
export const DEFAULT_SPAN = 180;
export const toSpan = (v) => (v === 'all' ? v : Number(v));
export const spanName = (n) => (n === 'all' ? '全期間' : `${n}日`);
export const spanLabel = (n) => (n === 'all' ? '全期間' : `直近${n}日`);
export const sinceOf = (n) => (n === 'all' ? '' : daysAgo(n));
export const spanTabs = (current) => tier('period', '期間', `<div class="chips chips--period" role="group" aria-label="集計期間">${SPANS
  .map((n) => `<button type="button" data-span="${n}" aria-pressed="${n === current}">${spanName(n)}</button>`).join('')}</div>`);
// 回数のある行は「勝率が先・サンプルは下」: 「勝率n%」の下に小さく「n%(n勝/n日)」の形の分母
export const plusOf = (wins, total) => (total
  ? `勝率${Math.round((100 * wins) / total)}%<small>(${wins}勝/${total}日)</small>` : '該当なし');

export const eventPatterns =(store) => (store.event_days || '')
  .split(/[、,]/).map((p) => p.trim()).filter((p) => p && p !== '情報募集中');

export const card = (kind, id, title, body) => `
  <section class="card" id="${id}">
    <div class="card__band card__band--${kind}">${title}</div>
    <div class="card__body">${body}</div>
  </section>`;

export const table = (head, rows) => `
  <table class="data-table">
    <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;
