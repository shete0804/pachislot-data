// 日付の絞り込みの共通部品(機種タブ・台番号タブ・優秀回数)。曜日×第N・最終 / Nのつく日・毎月N日・特定日 / 日付の範囲。
// 期間は「データのある日」で数える(30日 = データのある直近30日)。選んだ期間と画面の日数が食い違わない
import { escapeHtml, slashDate } from '../format.js';
import { matchingPatterns } from '../events.js';
import { tier } from '../tier.js';

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const newCond = () => ({ dow: '', nth: '', day: '', from: '', to: '' });

// 第N・最終の判定。nth は 1〜5 か 'L'(その月の最後の7日間 = 最終◯曜日)
export function isNth(date, nth) {
  if (nth === 'L') return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7).getMonth() !== date.getMonth();
  return Math.ceil(date.getDate() / 7) === Number(nth);
}
export const nthName = (nth) => (nth === 'L' ? '最終' : `第${nth}`);

// 日の条件: '5'=5のつく日 / 'm5'=毎月5日 / 's'=店の特定日
export function isDay(date, day, eventDays = '') {
  if (day === 's') return matchingPatterns(eventDays, date).length > 0;
  return day.startsWith('m') ? date.getDate() === Number(day.slice(1)) : date.getDate() % 10 === Number(day);
}
export const dayName = (day) => (day === 's' ? '特定日' : day.startsWith('m') ? `毎月${day.slice(1)}日` : `${day}のつく日`);

export function fits(iso, cond, eventDays = '') {
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return (cond.dow === '' || date.getDay() === Number(cond.dow))
    && (cond.nth === '' || isNth(date, cond.nth))
    && (cond.day === '' || isDay(date, cond.day, eventDays));
}

// 選んだ曜日・日の名前(例: 第4土曜日×毎月25日)。無ければ空
export function condName(cond) {
  const week = cond.nth !== '' ? `${nthName(cond.nth)}${cond.dow !== '' ? `${WEEK[cond.dow]}曜日` : '週'}` : cond.dow !== '' ? `${WEEK[cond.dow]}曜日` : '';
  return [week, cond.day !== '' ? dayName(cond.day) : ''].filter(Boolean).join('×');
}

export const hasRange = (cond) => Boolean(cond.from || cond.to);
export const canUse = (period, total) => period === 'all' || total >= Number(period); // データの日数が足りない期間は選べない(90日を選んで72日分にしない)

// dates(重複可)から、期間の日(window)と、その中で条件に当たる日(hits)を出す
export function pickDates(dates, period, cond, eventDays = '') {
  const all = [...new Set(dates)].sort();
  const window = hasRange(cond) ? all.filter((d) => (!cond.from || d >= cond.from) && (!cond.to || d <= cond.to))
    : period === 'all' || !(Number(period) > 0) ? all : all.slice(-Number(period));
  return { window, hits: window.filter((d) => fits(d, cond, eventDays)) };
}

// 見出しの日数: 「11/25〜12/25・30日分」「11/25〜12/25・30日のうち毎月25日は1日分」
export function spanText({ window, hits }, cond) {
  if (!window.length) return '0日分';
  const [a, b] = [window[0], window[window.length - 1]];
  const show = (iso) => (a.slice(0, 4) === b.slice(0, 4) ? slashDate(iso).replace(/^\d+\//, '') : slashDate(iso));
  const name = condName(cond);
  return `${show(a)}〜${show(b)}・${name ? `${window.length}日のうち${name}は${hits.length}日分` : `${window.length}日分`}`;
}

const option = (value, label, now) => `<option value="${value}"${String(value) === String(now) ? ' selected' : ''}>${escapeHtml(label)}</option>`;

export const rangeHtml = (cond, dates) => {
  const all = [...dates].sort();
  const lim = all.length ? ` min="${all[0]}" max="${all[all.length - 1]}"` : '';
  const input = (key, label) => `<input type="date" data-cond-key="${key}" value="${cond[key]}"${lim} aria-label="${label}">`;
  return tier('period', '日付の範囲', `<div class="cond-range">${input('from', 'この日から')}<span>〜</span>${input('to', 'この日まで')}</div>`);
};

// 曜日・第N・日の3つの選択。label は選択肢の文字に足す時の関数(無ければ名前だけ)
export function condHtml(cond, { eventDays = '', label = (name) => name } = {}) {
  const select = (key, aria, inner) => `<select data-cond-key="${key}" aria-label="${aria}">${inner}</select>`;
  return tier('cond', '曜日・日付', `<div class="cond-picks">${
    select('nth', '第N・最終', option('', '毎週', cond.nth) + [1, 2, 3, 4, 5].map((n) => option(n, `第${n}`, cond.nth)).join('') + option('L', '最終', cond.nth))}${
    select('dow', '曜日', option('', 'すべての曜日', cond.dow) + [1, 2, 3, 4, 5, 6, 0].map((n) => option(n, `${WEEK[n]}曜日`, cond.dow)).join(''))}${
    select('day', '日付', option('', 'すべての日', cond.day) + (eventDays ? option('s', '★ 特定日', cond.day) : '')
      + `<optgroup label="毎月N日">${Array.from({ length: 31 }, (_, i) => option(`m${i + 1}`, label(`毎月${i + 1}日`, `m${i + 1}`), cond.day)).join('')}</optgroup>`
      + `<optgroup label="Nのつく日">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => option(n, label(`${n}のつく日`, `d${n}`), cond.day)).join('')}</optgroup>`)}</div>`);
}

// 部品の変更を cond に入れる。当てはまらない要素・書きかけの日付なら false
export function changeCond(cond, el) {
  const key = el.dataset?.condKey;
  if (!(key in cond)) return false;
  if ((key === 'from' || key === 'to') && el.value && !ISO.test(el.value)) return false;
  cond[key] = el.value;
  return true;
}
