// 店×日の機種別の表(無料)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days[日付].units を受け取って描くだけで、ここではデータを読まない。
import { escapeHtml } from '../format.js';
import { average, card, colored, table } from './store-parts.js';

// 日別ページの表の共通の見た目(375px で横にはみ出さない)。機種別・台番別・末尾別で同じにする
export const TABLE_WRAP_STYLE = 'font-size:12px;overflow-x:auto';
// 機種名の欄だけ最小幅を付け、1文字ずつの縦書きにならないようにする。札(ページを開く)は機種名の下に置き、台数に重ならない
const LINK_STYLE = 'flex-direction:column;align-items:flex-start;justify-content:center;gap:4px;min-width:7em;overflow-wrap:normal;word-break:normal';
export const MACHINE_HEAD =['機種', '台数', '平均差枚', '勝率', '平均G'];

// 全台の差枚が 0 か ±1 の日は元データに枚数が無いので、差枚は無いものとして扱う
export const hasNoDiff = (units) => units.every((u) => Math.abs(Number.isFinite(Number(u.diff)) ? Number(u.diff) : 0) <= 1); // NaN・空文字の台があっても「差枚なし」の判定が崩れない

// 平均差枚が高い順。差枚が無い台は平均差枚と勝率に入れない
export function byMachine(units) {
  const noDiff = hasNoDiff(units);
  const groups = new Map();
  for (const u of units) {
    const key = u.machine == null || u.machine === '' ? '' : u.machine; // 機種名が null と空文字で別の行にならない(「該当なし」の行が2つ並ばない)
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(u);
  }
  const mean = (values) => (values.length ? Math.round(average(values)) || 0 : null);
  return [...groups].map(([machine, list]) => {
    const ok = (v) => v != null && v !== '' && Number.isFinite(Number(v)); // 空文字(Number('')=0)・NaN・文字を平均に混ぜない
    const diffs = noDiff ? [] : list.map((u) => u.diff).filter(ok);
    return {
      machine,
      count: list.length,
      avgDiff: mean(diffs),
      avgG: mean(list.map((u) => u.g).filter(ok)),
      wins: diffs.filter((v) => v > 0).length,
      units: diffs.length,
    };
  }).sort((a, b) => (b.avgDiff ?? -Infinity) - (a.avgDiff ?? -Infinity) || b.units - a.units || b.count - a.count || String(a.machine).localeCompare(String(b.machine), 'ja')); // 差枚が全部無い日も台数の多い順・機種名順で固定する(順が日ごとに揺れない)
}

// number があれば、機種名は店ページの「台番の詳細」(その機種に絞った状態)へのリンクにする(仕様書の手順2)
export function machineCard(units, number = '') {
  const list = byMachine(units);
  // 仕様書 A-6: 表だけでなく棒でも見られるよう、平均差枚の下に棒を付ける(.unit-bar は台番の表と同じ。長さは最大絶対値との割合)
  const finiteAbs = (v) => (v == null || !Number.isFinite(Number(v)) ? 0 : Math.abs(Number(v))); // 非数が混じっても最大値を NaN にしない
  const maxAbs = Math.max(1, ...list.map((m) => finiteAbs(m.avgDiff)));
  const bar = (v) => (v == null || !Number.isFinite(Number(v)) ? '' : `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / maxAbs}%"></b></i>`);
  const rows = list.map((m) => [
    m.machine == null || m.machine === '' // 機種名が欠けた行は、空欄・「?m=undefined」のリンクにせず「該当なし」の文字だけ(他の表と同じ)
      ? '該当なし'
      : number
        ? `<a class="tap-link" style="${LINK_STYLE}" href="../s/${number}/?m=${encodeURIComponent(m.machine)}">${escapeHtml(m.machine)}</a>`
        : `<button type="button" class="tap-link" style="${LINK_STYLE}" data-unit-machine="${escapeHtml(m.machine)}">${escapeHtml(m.machine)}</button>`,
    `${m.count}台`,
    m.avgDiff == null ? '該当なし' : `${colored(m.avgDiff)}${bar(m.avgDiff)}`,
    m.units && Number.isFinite(Number(m.wins)) ? `${Math.round((100 * m.wins) / m.units)}%<small>(${m.wins}勝/${m.units}台)</small>` : '該当なし',
    m.avgG == null || m.avgG === '' || !Number.isFinite(Number(m.avgG)) ? '該当なし' : `${Number(m.avgG).toLocaleString('ja-JP')}G`,
  ]);
  // 375px で横にはみ出さないよう、小さい文字・折り返しにする
  const wrap = (html) => `<div style="${TABLE_WRAP_STYLE}">${html}</div>`;
  return card('data', 'machines', '🎰 機種別の表(平均差枚が高い順)',
    rows.length ? wrap(table(MACHINE_HEAD, rows)) : '<p class="state">この日の機種別データがありません</p>');
}
