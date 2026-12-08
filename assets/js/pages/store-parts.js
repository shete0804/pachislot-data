// 店ページの出玉データで共通に使う部品
import { member } from '../auth.js';
import { signedMai, toISODate } from '../format.js';
import { paywallBox } from '../paywall.js';

export const locked = (dummy, unit, sign = 'plus') => `<span class="locked ${sign}">${dummy}</span>${unit}`;
export const lockedMai = () => locked('+███', '枚');
export const round1 = (v) => Math.round(v * 10) / 10;
export const value = (r) => r.avg_diff ?? r.real_avg_diff ?? null;
export const average = (values) => values.reduce((s, v) => s + v, 0) / values.length;
// 会員に中身が出る黄色枠。会員には枠を出さない
export const upsell = (text) => (member ? '' : paywallBox(text));
export const colored = (v) => `<span class="${v >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`;
// 非公開の日はマイナス。会員で値が無い日は、まだ取れていない日
export const hiddenValue = () => (member ? '-' : locked('-███', '枚', 'minus'));
export const dayValue = (r) => (value(r) == null ? hiddenValue() : colored(value(r)));
// 平均差枚(有料)。1日でも値が欠けていたら、偏るので出さない
export function memberAvg(recs) {
  if (!member) return lockedMai();
  const values = recs.map(value);
  return !values.length || values.includes(null) ? '-' : colored(round1(average(values)));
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

export const eventPatterns = (store) => (store.event_days || '')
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
