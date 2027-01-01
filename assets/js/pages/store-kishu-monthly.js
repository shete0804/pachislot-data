// 店の分析: 機種別の月間累計(差枚の月ごと合計)。描くだけで、ここではデータを読まない(配線は別作業)。
// rows = [{machine: 機種名, month: 'YYYY-MM', diff: 差枚}] を受け取り、機種×月の差枚合計の表HTMLを返す。
import { escapeHtml, signedMai, NO_DATA } from '../format.js';
import { canonName } from './store-kishu.js';

const monthLabel = (m) => {
  const hit = /^(\d{4})-(\d{1,2})/.exec(String(m ?? ''));
  return hit ? `${hit[1]}/${Number(hit[2])}` : NO_DATA;
};
const num = (v) => (v === null || v === undefined || v === '' || typeof v === 'boolean' || (typeof v === 'string' && v.trim() === '') || !Number.isFinite(Number(v)) ? null : Number(v)); // 空白だけの文字・true/false は 0/1 になるので欠けとして除く(rank と同じ)

// 機種ごと・月ごとに差枚を足す。数でない差枚は足さない(NaN を出さない)。
export function kishuMonthlyTotals(rows) {
  const byMachine = new Map();
  const months = new Set();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || !r.machine || String(r.machine).trim() === '' || !/^\d{4}-\d{1,2}/.test(String(r.month ?? ''))) continue;
    const mh = /^(\d{4})-(\d{1,2})/.exec(String(r.month));
    if (Number(mh[2]) < 1 || Number(mh[2]) > 12) continue; // 2026-13 のような不正な月は列にしない
    const month = `${mh[1]}-${mh[2].padStart(2, '0')}`; // 2026-1-5 のような形でも月を2桁にそろえる
    const v = num(r.diff);
    months.add(month);
    const key = String(canonName(String(r.machine).trim())).trim(); // 前後の空白・数の機種名でも別行に割れない(rank と同じ)。 同じ機種の別表記は1つにまとめる(機種の総合と同じ)
    if (!byMachine.has(key)) byMachine.set(key, new Map());
    const m = byMachine.get(key);
    if (v !== null) m.set(month, (m.get(month) ?? 0) + v);
    else if (!m.has(month)) m.set(month, null);
  }
  return { months: [...months].sort(), byMachine };
}

export function renderKishuMonthly(rows) {
  const { months, byMachine } = kishuMonthlyTotals(rows);
  if (!byMachine.size) return `<p class="state">${NO_DATA}</p>`;
  const list = [...byMachine].map(([machine, m]) => ({
    machine, m, total: [...m.values()].some((v) => v !== null && v !== undefined) // 全部の月が数なしの機種は合計を「±0枚」にせず「該当なし」にする
      ? [...m.values()].reduce((a, v) => a + (v ?? 0), 0) : null,
  })).sort((a, b) => ((a.total === null) - (b.total === null)) || (a.total !== null && b.total !== null && b.total - a.total) || String(a.machine).localeCompare(String(b.machine), 'ja')); // 合計なしは最後(-Infinity 同士の引き算 NaN も避ける)
  const cell = (v) => {
    if (v === null || v === undefined) return `<td class="num">${NO_DATA}</td>`;
    const r = Math.round(v); // 画面は丸めた枚数。「±0枚」になる値(-0.4など)は赤にしない
    const cls = r > 0 ? ' plus' : r < 0 ? ' minus' : '';
    return `<td class="num${cls}">${escapeHtml(signedMai(v))}</td>`;
  };
  const head = months.map((mo) => `<th scope="col">${escapeHtml(monthLabel(mo))}</th>`).join('');
  const body = list.map(({ machine, m, total }) => (
    `<tr><th scope="row" style="max-width:9em;min-width:6em;white-space:normal;overflow-wrap:break-word;word-break:keep-all;text-align:left">${escapeHtml(machine)}</th>${months.map((mo) => cell(m.get(mo))).join('')}${cell(total)}</tr>`
  )).join('');
  return `<div class="table-scroll" style="font-size:12px;overflow-x:auto;max-width:100%;min-width:0;width:100%"><table class="kishu-monthly">`
    + `<thead><tr><th scope="col">機種</th>${head}<th scope="col">合計</th></tr></thead><tbody>${body}</tbody></table></div>`;
}
