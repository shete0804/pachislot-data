// 店×日の台番別の表(無料)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days[日付].units を受け取って描くだけで、ここではデータを読まない。
import { escapeHtml } from '../format.js';
import { hasNoDiff, TABLE_WRAP_STYLE } from './store-day-machines.js';
import { card, colored, diffLine, rateLine, statBars, table } from './store-parts.js';

// 仕様書 A-6: 表だけでなく棒グラフでも見られるよう、差枚の下に棒を付ける(.unit-bar は store-units-total.js と同じ)
const barHtml = (v, max) => (v == null || v === '' || !Number.isFinite(Number(v)) ? ''
  : `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / max}%"></b></i>`);

export const UNIT_HEAD = ['台番', '機種', '差枚', 'G数', '出率'];

// 値が無い判定: 無い・空白だけ・真偽・NaN/Infinity は「無い」とみなす(画面に NaN や空欄を出さない)
const isBlank = (v) => v == null || typeof v === 'boolean' || (typeof v === 'string' && v.trim() === '') || (typeof v === 'number' && !Number.isFinite(v));
// 数として使える値なら数、無ければ null(空白の差枚を 0 として数えない)
const num = (v) => (isBlank(v) || !Number.isFinite(Number(v)) ? null : Number(v));
// 文字で出す値。無ければ「該当なし」(台番・機種が NaN や空欄で出ないように)
const txt = (v) => (isBlank(v) ? '該当なし' : escapeHtml(String(v)));
// 台番の数。欠けている・数でない台は末尾へ(並べ替えの比較を NaN にしない)
const unitNo = (u) => { const n = num(u.unit); return Number.isFinite(n) ? n : Infinity; };
// 台番の小さい順。欠けた台(Infinity)は後ろ。両方欠けたときは 0 を返す(引き算で NaN にしない)
const byNo = (a, b) => {
  const x = unitNo(a);
  const y = unitNo(b);
  const fx = Number.isFinite(x);
  const fy = Number.isFinite(y);
  if (!fx && !fy) return 0;
  if (!fx) return 1;
  if (!fy) return -1;
  return x - y;
};
// 配列でない・空の入力は 0 台として扱う(表を NaN や空の枠で崩さず「データがありません」を出す)
const asUnits = (units) => (Array.isArray(units) ? units.filter((u) => u && typeof u === 'object') : []);
// 大きい順の比較。片方が無い(null)ときは無い方を後ろへ(-Infinity 同士の引き算で NaN を返さない)
const cmpDesc = (x, y) => {
  const fx = Number.isFinite(x);
  const fy = Number.isFinite(y);
  if (!fx && !fy) return 0;
  if (!fx) return 1;
  if (!fy) return -1;
  return y - x;
};

// 差枚が高い順(同じなら台番順)。差枚が無い台は後ろに台番順で並べる
export function byUnit(units) {
  const list = asUnits(units);
  const noDiff = hasNoDiff(list);
  return list
    .map((u) => ({ unit: u.unit, machine: u.machine, diff: noDiff ? null : num(u.diff), g: num(u.g) })) // 数でない差枚・G数は null(並べ替えが NaN で崩れない)
    .sort((a, b) => cmpDesc(a.diff, b.diff) || byNo(a, b)); // 台番が欠けた台で比較が NaN にならない(unitNo)
}

// 台番の末尾(1の位)ごとの平均差枚。平均差枚が高い順
export function tailCard(units) {
  const list0 = asUnits(units);
  const noDiff = hasNoDiff(list0);
  const groups = new Map();
  for (const u of list0) {
    const tail = String(u.unit ?? '').slice(-1);
    if (!/^\d$/.test(tail)) continue; // 台番が欠けた台で「末尾l」「末尾d」の行を作らない
    if (!groups.has(tail)) groups.set(tail, []);
    groups.get(tail).push(u);
  }
  const rows = [...groups].map(([tail, list]) => {
    const diffs = noDiff ? [] : list.map((u) => num(u.diff)).filter((v) => v != null);
    return { tail, count: list.length, avg: diffs.length ? Math.round(diffs.reduce((s, v) => s + v, 0) / diffs.length) : null, wins: diffs.filter((v) => v > 0).length, n: diffs.length };
  }).sort((a, b) => cmpDesc(a.avg, b.avg) || Number(a.tail) - Number(b.tail));
  return card('data', 'tails', '🔢 台番号の末尾(平均差枚が高い順)', rows.length
    ? statBars(rows.map((r) => ({ name: `末尾${r.tail}`, lines: [diffLine(r.avg), rateLine(r.wins, r.n, '台')] })))
    : '<p class="state">この日の台番別のデータがありません</p>');
}

// 空データ時の表示は既存の「該当なし」のまま(画面の文字は変えない指示。「－」には置き換えない)
// 出率(機械割)。3枚掛け: (G数*3+差枚)/(G数*3)。G数か差枚が無ければ該当なし
export function payout(u) {
  const diff = num(u?.diff); // 台が null でも落ちない
  const g = num(u?.g);
  if (diff == null || g == null || !(g > 0)) return '該当なし'; // diff が NaN でも「NaN%」にしない
  const rate = ((g * 3 + diff) / (g * 3)) * 100; // 文字の数でも足し算が文字つなぎにならない
  return `<span class="${rate >= 100 ? 'plus' : 'minus'}">${rate.toFixed(1)}%</span>`;
}

// 台番順(差枚の有無に関わらず台番の小さい順)
export function byUnitNo(units) {
  return byUnit(units).sort(byNo);
}

const SORTS = { diff: '差枚順', no: '台番順' };
let current = { units: [], sort: 'diff', machine: '' };

function unitRows(list, withMachine) {
  const max = Math.max(1, ...list.map((u) => Math.abs(num(u.diff) ?? 0))); // 非数が1台あっても棒の長さを NaN にしない
  return list.map((u) => {
    const diff = num(u.diff);
    const g = num(u.g);
    return [
      txt(u.unit), // 台番・機種名が欠けても空欄・「undefined」「NaN」にしない
      ...(withMachine ? [`<span class="unit-name" style="overflow-wrap:break-word;word-break:keep-all">${txt(u.machine)}</span>`] : []), // 列の中で折り返す(最小幅を持たせると隣の差枚に重なる)
      diff == null ? '該当なし' : `${colored(diff)}${barHtml(diff, max)}`,
      g == null || !(g > 0) ? '該当なし' : `${g.toLocaleString('ja-JP')}G`, // G数0・無しは「0G」「NaNG」を出さず該当なし
      payout(u),
    ];
  });
}

function unitBody(units, sort, machine = '') {
  const all = sort === 'no' ? byUnitNo(units) : byUnit(units);
  // 機種別の表で機種名をタップすると、その機種の台だけに絞る(「全機種に戻す」で解除)
  const list = machine ? all.filter((u) => u.machine === machine) : all;
  const rows = unitRows(list, !machine); // 1機種に絞った時は機種名の列を出さない(見出しに機種名がある)
  const head = machine ? UNIT_HEAD.filter((h) => h !== '機種') : UNIT_HEAD;
  const resetBtn = '<button type="button" class="tap-link" data-unit-reset="1">全機種に戻す</button>';
  if (!rows.length && machine) return `<p class="chart-note" data-unit-filter="1"><b>絞り込み中: ${escapeHtml(machine)}(0台)</b> ${resetBtn}</p><p class="state">この日のこの機種の台データはありません</p>`;
  if (!rows.length) return '<p class="state">この日の台番別のデータがありません</p>';
  const hasDiff = list.some((u) => u.diff != null);
  const buttons = hasDiff
    ? `<div class="chips" role="group" aria-label="並び替え">${Object.entries(SORTS)
      .map(([k, name]) => `<button type="button" data-unit-sort="${k}" aria-pressed="${k === sort}">${name}</button>`).join('')}</div>`
    : '';
  const filter = machine
    ? `<p class="chart-note" data-unit-filter="1"><b>絞り込み中: ${escapeHtml(machine)}(${list.length}台)</b> ${resetBtn}</p>` : '';
  // 375px: 列幅が等分の固定レイアウトなので、長い機種名が隣の列へはみ出さないよう小さい文字・折り返しにする(機種別の表と同じ)
  return `${buttons}${filter}<div class="unit-table${machine ? ' unit-table--one' : ''}" style="${TABLE_WRAP_STYLE}">${table(head, rows)}</div>`;
}

// 切り替えボタンは、描き直す度に消えるので、文書全体で1回だけ受ける
let bound = false;
function bindSort() {
  if (bound || typeof document === 'undefined') return;
  bound = true;
  document.addEventListener('click', (e) => {
    const pick = e.target.closest?.('button[data-unit-machine], button[data-unit-reset]');
    if (pick) {
      const target = document.getElementById('units');
      if (!target) return;
      current.machine = pick.dataset.unitMachine || '';
      target.querySelector('.card__body').innerHTML = unitBody(current.units, current.sort, current.machine);
      target.scrollIntoView({ block: 'start' });
      return;
    }
    const btn = e.target.closest?.('button[data-unit-sort]');
    if (!btn) return;
    const box = btn.closest('#units');
    if (!box) return;
    current.sort = btn.dataset.unitSort;
    box.querySelector('.card__body').innerHTML = unitBody(current.units, current.sort, current.machine);
    const title = box.querySelector('.card__band');
    if (title) title.textContent = `🔢 台番別の表(${SORTS[current.sort]})`;
  });
}

export function unitCard(units) {
  const list = asUnits(units);
  const hasDiff = byUnit(list).some((u) => u.diff != null);
  current = { units: list, sort: hasDiff ? 'diff' : 'no', machine: '' };
  bindSort();
  return card('data', 'units', `🔢 台番別の表(${SORTS[current.sort]})`, unitBody(list, current.sort));
}
