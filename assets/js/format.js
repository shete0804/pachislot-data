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

// 並び替えの名前・集計範囲の括弧・勝率の書き方は、ここ1か所で決める(昨日・今日・明日・日の画面が daylist.js 経由で読む。T2002)
export const SORT_LABELS = {
  avg: { tab: '平均差枚順', note: '平均差枚が多い順' },
  recent: { tab: '前回の差枚順', note: '前回の差枚が多い順' },
  win: { tab: '勝率順', note: '勝率が高い順' },
};
export const rangeText = (n, unit = '回') => (n ? `(直近${n}${unit})` : ''); // 並び順ボタンの下の小さい括弧
export const winText = (wins, days, unit = '日') => (days ? `${Math.round((wins / days) * 100)}%(${wins}勝/${days}${unit})` : ''); // 勝率の書き方

// 条件名の書き方(1か所): 18日→毎月18日 / 金曜日→毎週金曜日 / 第3金曜日→毎月第3金曜日。📅の名前・小さいカード・カレンダーはこれを使う
export const condLabel = (c) => {
  const s = String(c ?? '');
  if (/^\d{1,2}日$/.test(s)) return `毎月${s}`;
  if (/^[日月火水木金土]曜日$/.test(s)) return `毎週${s}`;
  if (/^(第\d|最終)[日月火水木金土]曜日$/.test(s)) return `毎月${s}`;
  return s;
};

// 周年の店で年数が少ない理由の1行(T2004)。周年カード・店ページ・周年検索・今日明日はこの1つだけを使う。
// years=周年の記録の年数 / firstYear=記録の最初の年 / openYear=オープン年。事実だけを書く(言い訳の注釈にしない)。
// 6年分そろっている店はオープン年だけ(分からなければ空)。年数が分からない時は空
export const ANNIV_SHOW_YEARS = 6;
export function annivNote({ years, firstYear, openYear } = {}) {
  const n = Number(years);
  const first = Number(firstYear);
  const open = Number(openYear);
  if (!Number.isFinite(n) || n < 1) return '';
  if (n >= ANNIV_SHOW_YEARS) return Number.isFinite(open) && open > 1800 ? `${open}年オープン` : ''; // 6年そろっている店は、オープン年が分かる時だけ
  const parts = [];
  if (Number.isFinite(open) && open > 1800) parts.push(`${open}年オープン`);
  if (Number.isFinite(first) && first > 1800) parts.push(`記録は${first}年から`);
  parts.push(`周年日は${n}年分`);
  return parts.join('・');
}

// 店のオープン日(build_v2.py が v2/assets/open_dates.json に店番号ごとに書く)。読めない時は空の表
let openDatesLoading;
export const openDates = new Map();
export function loadOpenDates() {
  openDatesLoading ||= fetch(new URL('../open_dates.json', import.meta.url))
    .then((r) => (r.ok ? r.json() : {}))
    .then((json) => { Object.entries(json || {}).forEach(([k, v]) => openDates.set(String(k), String(v))); return openDates; })
    .catch(() => openDates);
  return openDatesLoading;
}
export const openYearOf = (number) => { const m = /^(\d{4})/.exec(openDates.get(String(number)) || ''); return m ? Number(m[1]) : null; };

// '2025-12-07' → 2025/12/7
export const slashDate = (iso) => (/^(\d{4}-)?\d{1,2}-\d{1,2}/.test(String(iso ?? '')) ? String(iso).slice(0, /^\d{4}-/.test(String(iso)) ? 10 : 5).split('-').map(Number).join('/') : NO_DATA); // 日付が無いとき落ちない・NaNを出さない
