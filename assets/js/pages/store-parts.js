// 店ページの出玉データで共通に使う部品
import { signedMai, toISODate } from '../format.js';

export const locked = (dummy, unit, sign = 'plus') => `<span class="locked ${sign}">${dummy}</span>${unit}`;
export const lockedMai = () => locked('+███', '枚');
export const round1 = (v) => Math.round(v * 10) / 10;
export const value = (r) => r.avg_diff ?? r.real_avg_diff ?? null;
export const average = (values) => values.reduce((s, v) => s + v, 0) / values.length;
export const colored = (v) => `<span class="${v >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`;
// 値が無い日は、まだ取れていない日
export const dayValue = (r) => (value(r) == null ? '-' : colored(value(r)));
// 平均差枚。1日でも値が欠けていたら、偏るので出さない
export function avgHtml(recs) {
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
