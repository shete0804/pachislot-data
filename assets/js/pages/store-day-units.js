// 店×日の台番別の表(無料)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days[日付].units を受け取って描くだけで、ここではデータを読まない。
import { escapeHtml } from '../format.js';
import { hasNoDiff, TABLE_WRAP_STYLE } from './store-day-machines.js';
import { card, colored, table } from './store-parts.js';

// 仕様書 A-6: 表だけでなく棒グラフでも見られるよう、差枚の下に棒を付ける(.unit-bar は store-units-total.js と同じ)
const barHtml = (v, max) => (v == null || v === '' || !Number.isFinite(Number(v)) ? ''
  : `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / max}%"></b></i>`);

export const UNIT_HEAD = ['台番', '機種', '差枚', 'G数', '出率'];

// 台番の数。欠けている・数でない台は末尾へ(並べ替えの比較を NaN にしない)
const unitNo = (u) => (u.unit == null || u.unit === '' || !Number.isFinite(Number(u.unit)) ? Infinity : Number(u.unit));
const byNo = (a, b) => (unitNo(a) === unitNo(b) ? 0 : unitNo(a) < unitNo(b) ? -1 : 1); // Infinity 同士の引き算(NaN)を避ける

// 差枚が高い順(同じなら台番順)。差枚が無い台は後ろに台番順で並べる
export function byUnit(units) {
  const noDiff = hasNoDiff(units);
  return units
    .map((u) => ({ unit: u.unit, machine: u.machine, diff: noDiff || u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff)) ? null : Number(u.diff), g: u.g ?? null })) // 数でない差枚は null(並べ替えが NaN で崩れない)
    .sort((a, b) => (b.diff ?? -Infinity) - (a.diff ?? -Infinity) || byNo(a, b)); // 台番が欠けた台で比較が NaN にならない(unitNo)
}

// 台番の末尾(1の位)ごとの平均差枚。平均差枚が高い順
export function tailCard(units) {
  const noDiff = hasNoDiff(units);
  const groups = new Map();
  for (const u of units) {
    const tail = String(u.unit ?? '').slice(-1);
    if (!/^\d$/.test(tail)) continue; // 台番が欠けた台で「末尾l」「末尾d」の行を作らない
    if (!groups.has(tail)) groups.set(tail, []);
    groups.get(tail).push(u);
  }
  const rows = [...groups].map(([tail, list]) => {
    const diffs = noDiff ? [] : list.map((u) => u.diff).filter((v) => v != null && v !== '' && Number.isFinite(Number(v)));
    return { tail, count: list.length, avg: diffs.length ? Math.round(diffs.reduce((s, v) => s + Number(v), 0) / diffs.length) : null, wins: diffs.filter((v) => v > 0).length, n: diffs.length };
  }).sort((a, b) => (b.avg ?? -Infinity) - (a.avg ?? -Infinity) || Number(a.tail) - Number(b.tail));
  const maxAvg = Math.max(1, ...rows.map((r) => Number.isFinite(Number(r.avg)) ? Math.abs(Number(r.avg)) : 0));
  const body = rows.map((r) => [
    `末尾${r.tail}`,
    `${r.count}台`,
    r.avg == null ? '該当なし' : `${colored(r.avg)}${barHtml(r.avg, maxAvg)}`,
    r.n && Number.isFinite(Number(r.wins)) ? `${Math.round((100 * r.wins) / r.n)}%<small>(${r.wins}勝/${r.n}台)</small>` : '該当なし',
  ]);
  return card('data', 'tails', '🔢 台番号の末尾の表(平均差枚が高い順)',
    body.length ? `<div style="${TABLE_WRAP_STYLE}">${table(['台番号の末尾', '台数', '平均差枚', '勝率'], body)}</div>` : '<p class="state">この日の台番別のデータがありません</p>');
}

// 出率(機械割)。3枚掛け: (G数*3+差枚)/(G数*3)。G数か差枚が無ければ該当なし
export function payout(u) {
  if (u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff)) || !(u.g > 0)) return '該当なし'; // diff が NaN でも「NaN%」にしない
  const rate = ((Number(u.g) * 3 + Number(u.diff)) / (Number(u.g) * 3)) * 100; // 文字の数でも足し算が文字つなぎにならない
  return `<span class="${rate >= 100 ? 'plus' : 'minus'}">${rate.toFixed(1)}%</span>`;
}

// 台番順(差枚の有無に関わらず台番の小さい順)
export function byUnitNo(units) {
  return byUnit(units).sort(byNo);
}

const SORTS = { diff: '差枚順', no: '台番順' };
let current = { units: [], sort: 'diff', machine: '' };

function unitRows(list) {
  const max = Math.max(1, ...list.map((u) => (Number.isFinite(Number(u.diff)) ? Math.abs(Number(u.diff)) : 0))); // 非数が1台あっても棒の長さを NaN にしない
  return list.map((u) => [
    u.unit == null || u.unit === '' ? '該当なし' : escapeHtml(String(u.unit)), // 台番・機種名が欠けても空欄・「undefined」にしない
    u.machine == null || u.machine === '' ? '該当なし' : escapeHtml(String(u.machine)),
    u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff)) ? '該当なし' : `${colored(u.diff)}${barHtml(u.diff, max)}`,
    u.g === null || u.g === undefined || u.g === '' || !Number.isFinite(Number(u.g)) ? '該当なし' : `${Number(u.g).toLocaleString('ja-JP')}G`,
    payout(u),
  ]);
}

function unitBody(units, sort, machine = '') {
  const all = sort === 'no' ? byUnitNo(units) : byUnit(units);
  // 機種別の表で機種名をタップすると、その機種の台だけに絞る(「全機種に戻す」で解除)
  const list = machine ? all.filter((u) => u.machine === machine) : all;
  const rows = unitRows(list);
  if (!rows.length) return '<p class="state">この日の台番別のデータがありません</p>';
  const hasDiff = list.some((u) => u.diff != null);
  const buttons = hasDiff
    ? `<div class="chips" role="group" aria-label="並び替え">${Object.entries(SORTS)
      .map(([k, name]) => `<button type="button" data-unit-sort="${k}" aria-pressed="${k === sort}">${name}</button>`).join('')}</div>`
    : '';
  const filter = machine
    ? `<p class="chart-note">${escapeHtml(machine)}の台だけ表示中(${list.length}台) <button type="button" class="tap-link" data-unit-reset="1">全機種に戻す</button></p>` : '';
  // 375px: 列幅が等分の固定レイアウトなので、長い機種名が隣の列へはみ出さないよう小さい文字・折り返しにする(機種別の表と同じ)
  return `${buttons}${filter}<div class="unit-table" style="${TABLE_WRAP_STYLE}">${table(UNIT_HEAD, rows)}</div>`;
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
  const hasDiff = byUnit(units).some((u) => u.diff != null);
  current = { units, sort: hasDiff ? 'diff' : 'no', machine: '' };
  bindSort();
  return card('data', 'units', `🔢 台番別の表(${SORTS[current.sort]})`, unitBody(units, current.sort));
}
