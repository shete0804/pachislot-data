// 店ページの狙い目タブ: 熱い日の根拠カード。次の周年・特定日ごとに、過去の同じ日に強かった機種・台番号の末尾・台番を1枚にまとめる。
// 作り方は build_evidence.py(回数が足りない対象・項目は出さない)。
// 無料は対象の名前と回数だけ(evidence_count/<店番号>.json = [[名前, 機種の日数, 台番の日数], ...])。機種・末尾・台番の中身は会員だけ。
import { escapeHtml, nameText as nameTextRaw } from '../format.js';
const nameText = (v) => nameTextRaw(typeof v === 'string' && v.trim() === '' ? null : v); // 空白だけの名前を空欄にせず「該当なし」にする(仕様書 A-3)
import { matchingPatterns } from '../events.js';
import { paywallBox } from '../paywall.js';
import { card, colored as coloredRaw, diffLine, locked, rateLine, statBars, table } from './store-parts.js';

// 画面は丸めた枚数。-0.4 は「±0枚」と出るので赤にしない(丸めてから色を決める)
const fin = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)); // 空白だけの文字・true は 0/1 になるので数とみなさない
const colored = (v) => (fin(v) && Math.round(Number(v)) === 0 ? '±0枚' : coloredRaw(fin(v) ? Math.round(Number(v)) : null)); // 丸めて0は緑にも赤にもしない(他の表の「±0枚」と同じ)
const TITLE = '🔥 熱い日の根拠';
const ANNIV = '周年';
// 機種名は語の途中で改行しない(長い語だけ枠で折る)
const kname = (v) => `<span style="word-break:keep-all;overflow-wrap:break-word">${nameText(v)}</span>`;
const MACHINE_HEAD = ['機種', '平均差枚', '他の日', '勝率', '回数'];
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

export async function fetchEvidenceCount(number) {
  try {
    const response = await fetch(new URL(`../../evidence_count/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 今日から1年以内で、その対象に当たる最初の日(今日を含む)。周年は店の周年日(MM-DD)で探す
export function nextDate(label, store, from = new Date()) {
  for (let i = 0; i < 400; i++) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    const hit = label === ANNIV
      ? store?.anniversary_date === `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      : matchingPatterns(label, date).length > 0;
    if (hit) return date;
  }
  return null;
}

const dateLabel = (d) => (d ? `${d.getMonth() + 1}/${d.getDate()}(${WEEK[d.getDay()]})` : '');
const name = (label) => (label === ANNIV ? '周年日' : label);

// 次に来る順(日付が読めない対象は後ろ)。同じ日なら周年を先に
function ordered(items, store) {
  return items.filter((item) => item != null && typeof item === 'object') // null・不正な行で落ちない
    .map((item) => { const l = item.label ?? item[0]; return { item, next: nextDate(l == null ? '' : String(l), store) }; })
    .sort((a, b) => { const x = a.next?.getTime() ?? Infinity; const y = b.next?.getTime() ?? Infinity; if (x !== y) return x < y ? -1 : 1; const isA = (o) => (o.item.label ?? o.item[0]) === ANNIV; return (isA(b) ? 1 : 0) - (isA(a) ? 1 : 0); }); // 同じ日なら周年を先に(上の説明どおり) // 日付なし同士の Infinity - Infinity(NaN)で並びが不定にならない
}

// 利用者の決まり: 先の日付は次の月までしか出さない(来月末より先の「次は…」は書かない。並び順には使う)
const withinNextMonth = (d, from = new Date()) => d instanceof Date && d.getTime() <= new Date(from.getFullYear(), from.getMonth() + 2, 0, 23, 59, 59).getTime();
const heading = (label, next, tail = '') => `<h3 class="data-sub">${nameText(name(label))}${ // 対象名が欠けても見出しを空欄にしない(仕様書 A-3)
  next && withinNextMonth(next) ? `（次は${dateLabel(next)}）` : ''}${tail}</h3>`;
// 見出しの「過去n回」。回数が欠けても「過去undefined回」にしない
const pastTimes = (n) => (!fin(n) ? '該当なし' : `過去${Number(n)}回`); // 空白・true は「過去0回/1回」にしない
// 1件分の棒(勝率と平均差枚)。勝率の分母は、機種・台番が回数(日)、末尾が延べ台数。勝ち数は勝率×分母
const winLine = (rate, n, unit) => (!fin(rate) ? { kind: 'rate', v: null }
  : fin(n) && Number(n) > 0 ? { ...rateLine(Math.round(Number(rate) * Number(n) / 100), Number(n), unit), v: Number(rate) }
    : { kind: 'rate', v: Number(rate), text: `${Math.round(Number(rate))}%` });
const row = (name, r, n, unit) => ({ name, sub: fin(r.base) ? `他の日 ${colored(r.base)}` : '',
  lines: [winLine(r.rate, n, unit), diffLine(fin(r.avg) ? Math.round(Number(r.avg)) : null, colored(r.avg))] });

function section(item, next) {
  const parts = [];
  item = { ...item, machines: (Array.isArray(item.machines) ? item.machines : []).filter(Boolean), tails: (Array.isArray(item.tails) ? item.tails : []).filter(Boolean), units: (Array.isArray(item.units) ? item.units : []).filter(Boolean) }; // 欠けた配列で落ちない
  if (item.machines.length) {
    parts.push(`<h4 class="data-sub">機種(${pastTimes(item.md)})</h4>${statBars(item.machines.map((m) => row(kname(m.name), m, m.times, '日')), { stack: true })}`);
  }
  if (item.tails.length) {
    parts.push(`<h4 class="data-sub">台番号の末尾(${pastTimes(item.ud)})</h4>${statBars(item.tails.map((t) => row(t.t === 'z' ? 'ゾロ目' : `末尾${nameText(t.t)}`, t, t.n, '台')))}`);
  }
  if (item.units.length) {
    parts.push(`<h4 class="data-sub">台番(${pastTimes(item.ud)})</h4>${statBars(item.units.map((u) => row(`<b>${nameText(u.unit)}番</b> ${kname(u.machine)}`, u, u.times, '日')), { stack: true })}`);
  }
  return heading(item.label, next) + parts.join('');
}

// 会員の表示。full = member_out/evidence/<店番号>.json、store = 店(anniversary_date を使う)
export function evidenceCard(full, store) {
  if (!full?.items?.length) return '';
  return card('anniv', 'evidence', TITLE, ordered(full.items, store).map(({ item, next }) => section(item, next)).join(''));
}

// 会員でない人の表示。対象の名前・次の日・回数は本当の値、機種・末尾・台番はダミー
export function lockedEvidenceCard(counts, store) {
  if (!counts?.length) return '';
  const dummy = [locked('██████', '', ''), locked('+███', '枚'), locked('-███', '枚', 'minus'), locked('██', '%', ''), locked('█', '回', '')];
  const rows = ordered(counts.filter(Array.isArray), store).map(({ item: [label, md, ud], next }) => { // 配列でない行(オブジェクト等)は分割代入で落ちるので外す
    const okN = (v) => fin(v) && Number(v) > 0; // 数でない回数(文字・NaN)は回数の文字にせず省く
    const times = [okN(md) ? `機種${Number(md)}回` : '', okN(ud) ? `台番${Number(ud)}回` : ''].filter(Boolean).join('・');
    return `${heading(label, next, times ? ` 過去${times}` : '')}${table(MACHINE_HEAD, [dummy, dummy])}`;
  });
  return card('anniv', 'evidence', TITLE, rows.join('') + paywallBox('強かった機種・末尾・台番を見る'));
}
