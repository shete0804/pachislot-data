// 店×日の機種別の表(会員向け)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days[日付].units を受け取って描くだけで、ここではデータを読まない。会員確認の後ろで呼ぶ。
import { escapeHtml } from '../format.js';
import { average, card, colored, table } from './store-parts.js';

export const MACHINE_HEAD = ['平均差枚', '平均G', '勝率', '機種'];

// 全台の差枚が 0 か ±1 の日は元データに枚数が無いので、差枚は無いものとして扱う
export const hasNoDiff = (units) => units.every((u) => Math.abs(u.diff ?? 0) <= 1);

// 平均差枚が高い順。差枚が無い台は平均差枚と勝率に入れない
export function byMachine(units) {
  const noDiff = hasNoDiff(units);
  const groups = new Map();
  for (const u of units) {
    if (!groups.has(u.machine)) groups.set(u.machine, []);
    groups.get(u.machine).push(u);
  }
  const mean = (values) => (values.length ? Math.round(average(values)) || 0 : null);
  return [...groups].map(([machine, list]) => {
    const diffs = noDiff ? [] : list.map((u) => u.diff).filter((v) => v != null);
    return {
      machine,
      avgDiff: mean(diffs),
      avgG: mean(list.map((u) => u.g).filter((v) => v != null)),
      wins: diffs.filter((v) => v > 0).length,
      units: diffs.length,
    };
  }).sort((a, b) => (b.avgDiff ?? -Infinity) - (a.avgDiff ?? -Infinity) || b.units - a.units);
}

export function machineCard(units) {
  const rows = byMachine(units).map((m) => [
    m.avgDiff == null ? '-' : colored(m.avgDiff),
    m.avgG == null ? '-' : `${m.avgG.toLocaleString('ja-JP')}G`,
    m.units ? `${Math.round((100 * m.wins) / m.units)}%<br><small>${m.wins}/${m.units}台</small>` : '-',
    escapeHtml(m.machine),
  ]);
  return card('data', 'machines', '🎰 機種別の表(平均差枚が高い順)',
    rows.length ? table(MACHINE_HEAD, rows) : '<p class="state">この日の機種別データはありません</p>');
}
