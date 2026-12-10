// 枚数・日付の書式
const DOW = ['日', '月', '火', '水', '木', '金', '土'];

export const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export const signedMai = (v) => `${v >= 0 ? '+' : ''}${Number(v).toLocaleString('ja-JP')}枚`;

// 強さランクの札(grade が空なら何も出さない)
export const gradeBadge = (grade, label = 'ランク') => (grade
  ? `<span class="grade grade--${grade}" aria-label="強さランク${grade}">${label}${grade}</span>` : '');

// マイナスの日の差枚は、みんレポが「-」としか出さない数字を復元した実差枚。その札
export const realTag = (v) => (v != null && v < 0 ? '<span class="real-tag" title="マイナスの日の実差枚">実差枚</span>' : '');

const pad =(n) => String(n).padStart(2, '0');

export const toMMDD = (date) => `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const toISODate = (date) => `${date.getFullYear()}-${toMMDD(date)}`;

// 12/7(月)
export const dayLabel = (date) => `${date.getMonth() + 1}/${date.getDate()}(${DOW[date.getDay()]})`;

// '2025-12-07' → 2025/12/7
export const slashDate = (iso) => iso.split('-').map(Number).join('/');
