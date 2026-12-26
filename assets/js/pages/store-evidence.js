// 店ページの狙い目タブ: 熱い日の根拠カード。次の周年・特定日ごとに、過去の同じ日に強かった機種・台番号の末尾・台番を1枚にまとめる。
// 作り方は build_evidence.py(回数が足りない対象・項目は出さない)。
// 無料は対象の名前と回数だけ(evidence_count/<店番号>.json = [[名前, 機種の日数, 台番の日数], ...])。機種・末尾・台番の中身は会員だけ。
import { escapeHtml, nameText as nameTextRaw } from '../format.js';
const nameText = (v) => nameTextRaw(typeof v === 'string' && v.trim() === '' ? null : v); // 空白だけの名前を空欄にせず「該当なし」にする(仕様書 A-3)
import { matchingPatterns } from '../events.js';
import { paywallBox } from '../paywall.js';
import { card, colored as coloredRaw, countText as countTextRaw, locked, table } from './store-parts.js';
// 空白だけの文字・true は Number() で 0/1 になり「0回」「1台」と出るので、欠けとして「該当なし」にする
const countText = (v, unit) => countTextRaw(typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? v : null, unit);

// 画面は丸めた枚数。-0.4 は「±0枚」と出るので赤にしない(丸めてから色を決める)
const fin = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)); // 空白だけの文字・true は 0/1 になるので数とみなさない
const colored = (v) => (fin(v) && Math.round(Number(v)) === 0 ? '±0枚' : coloredRaw(fin(v) ? Math.round(Number(v)) : null)); // 丸めて0は緑にも赤にもしない(他の表の「±0枚」と同じ)
const TITLE = '🔥 熱い日の根拠';
const ANNIV = '周年';
const MACHINE_HEAD = ['機種', '平均差枚', '他の日', '勝率', '回数'];
const TAIL_HEAD = ['台番号の末尾', '平均差枚', '他の日', '勝率', '台数'];
const UNIT_HEAD = ['台番', '機種', '平均差枚', '勝率', '回数'];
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
const base = (v) => (v == null ? '該当なし' : colored(v));
// 見出しの「過去n回」。回数が欠けても「過去undefined回」にしない
const pastTimes = (n) => (!fin(n) ? '該当なし' : `過去${Number(n)}回`); // 空白・true は「過去0回/1回」にしない
// 勝率は「n%(n勝/n日)」。日数は既存の回数列(times)、勝ち日数は勝率×日数
const rateCell = (rate, times) => (!(fin(rate) && Number.isFinite(Number(rate))) ? '該当なし'
  : `${Math.round(Number(rate))}%${fin(times) && Number(times) > 0 ? `<small style="white-space:normal">(${Math.round(Number(rate) * Number(times) / 100)}勝/${Number(times)}日)</small>` : ''}`); // 他の表と同じ <small> 書き

// 末尾の勝率は台数が分母。「n%(n勝/n台)」(仕様書 A-2)。値が無ければ「該当なし」
const tailRate = (t) => (!fin(t.rate) ? '該当なし'
  : `${Math.round(Number(t.rate))}%${fin(t.n) && Number(t.n) > 0 ? `<small style="white-space:normal">(${Math.round(Number(t.rate) * Number(t.n) / 100)}勝/${Number(t.n)}台)</small>` : ''}`); // 他の表と同じ <small> 書き

// 仕様書 A-6: 平均差枚の下に棒を付ける(.unit-bar は台番の表と同じ。長さは表の中の最大絶対値が100%)
const wrapName = (v) => `<span style="overflow-wrap:anywhere">${nameText(v)}</span>`; // 長い機種名が375pxで表からはみ出さないよう折り返す
const barCell = (v, list) => {
  const n = Number(v);
  if (!fin(v)) return colored(v);
  const max = Math.max(1, ...list.map((x) => (x && fin(x.avg) ? Math.abs(Number(x.avg)) : 0)));
  return `${colored(v)}<i class="unit-bar${n < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(n)) / max}%"></b></i>`;
};

function section(item, next) {
  const parts = [];
  item = { ...item, machines: (Array.isArray(item.machines) ? item.machines : []).filter(Boolean), tails: (Array.isArray(item.tails) ? item.tails : []).filter(Boolean), units: (Array.isArray(item.units) ? item.units : []).filter(Boolean) }; // 欠けた配列で落ちない
  if (item.machines.length) {
    parts.push(`<h4 class="data-sub">機種(${pastTimes(item.md)})</h4>${table(MACHINE_HEAD, item.machines.map((m) => [
      wrapName(m.name), barCell(m.avg, item.machines), base(m.base), rateCell(m.rate, m.times), countText(m.times, '回')]))}`);
  }
  if (item.tails.length) {
    parts.push(`<h4 class="data-sub">台番号の末尾(${pastTimes(item.ud)})</h4>${table(TAIL_HEAD, item.tails.map((t) => [
      t.t === 'z' ? 'ゾロ目' : nameText(t.t), barCell(t.avg, item.tails), base(t.base), tailRate(t), countText(t.n, '台')]))}`);
  }
  if (item.units.length) {
    parts.push(`<h4 class="data-sub">台番(${pastTimes(item.ud)})</h4>${table(UNIT_HEAD, item.units.map((u) => [
      nameText(u.unit), wrapName(u.machine), barCell(u.avg, item.units), rateCell(u.rate, u.times), countText(u.times, '回')]))}`);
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
