// 枚数・日付の書式
const DOW = ['日', '月', '火', '水', '木', '金', '土'];

export const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

// 値が無い(null/undefined/非数)ときは「NaN枚」「+0枚」にせず「該当なし」を出す(仕様書 A-3)
export const NO_DATA = '該当なし';
export const signedMai = (v) => {
  if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) return NO_DATA;
  const n = Math.round(Number(v)) + 0; // 枚は整数でそろえる(+147.2枚と+141枚が混ざらない)。+0 は -0 を 0 にする
  if (n === 0) return '±0枚'; // 丸めて0になった値(0.4枚など)を「+0枚」と見せない(T483)
  return `${n >= 0 ? '+' : ''}${n.toLocaleString('ja-JP')}枚`;
};

// 割合(0〜1)を「n%」に。値が無い・非数なら「NaN%」「0%」にせず「該当なし」(仕様書 A-3)
export const pctText = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))
  ? NO_DATA : `${Math.round(Number(v) * 100)}%`);
export const ptText = (v) => {
  if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) return NO_DATA;
  const n = Math.round(Number(v) * 100) + 0;
  if (n === 0) return '±0pt'; // 差枚の「±0枚」と同じ書き方にそろえる(「+0pt」と見せない)
  return `${n >= 0 ? '+' : ''}${n}pt`;
};

// 名前(機種名・台番・日の名前)が欠けたとき、表のセルを空欄にせず「該当なし」を出す(仕様書 A-3)。T670
export const nameText = (v) => (v === null || v === undefined || v === '' ? NO_DATA : escapeHtml(v));

// 強さランクの札(grade が空なら何も出さない)
export const gradeBadge = (grade, label = 'ランク') => (grade
  ? `<span class="grade grade--${grade}" aria-label="強さランク${grade}">${label}${grade}</span>` : '');

// マイナスの日の差枚は、みんレポが「-」としか出さない数字を復元した実差枚。その札
export const realTag = () => ''; // 「実差枚」の札は出さない(内部の呼び名で、見る人には意味が無い。2026-12-14)

const pad =(n) => String(n).padStart(2, '0');

export const toMMDD = (date) => `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const toISODate = (date) => `${date.getFullYear()}-${toMMDD(date)}`;

// 12/7(月)
export const dayLabel = (date) => (date instanceof Date && !Number.isNaN(date.getTime()) // 日付が読めないとき「NaN/NaN(undefined)」にしない
  ? `${date.getMonth() + 1}/${date.getDate()}(${DOW[date.getDay()]})` : NO_DATA);

// '2025-12-07' → 2025/12/7
export const slashDate = (iso) => (/^(\d{4}-)?\d{1,2}-\d{1,2}/.test(String(iso ?? '')) ? String(iso).slice(0, /^\d{4}-/.test(String(iso)) ? 10 : 5).split('-').map(Number).join('/') : NO_DATA); // 日付が無いとき落ちない・NaNを出さない
