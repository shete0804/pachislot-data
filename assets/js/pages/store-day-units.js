// 店×日の台番ごとの表(無料)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days[日付].units を受け取って描くだけで、ここではデータを読まない。
import { escapeHtml } from '../format.js';
import { hasNoDiff } from './store-day-machines.js';
import { card, colored, table } from './store-parts.js';

export const UNIT_HEAD = ['台番', '差枚', 'G数', '機種'];

// 差枚が高い順(同じなら台番順)。差枚が無い台は後ろに台番順で並べる
export function byUnit(units) {
  const noDiff = hasNoDiff(units);
  return units
    .map((u) => ({ unit: u.unit, machine: u.machine, diff: noDiff ? null : u.diff ?? null, g: u.g ?? null }))
    .sort((a, b) => (b.diff ?? -Infinity) - (a.diff ?? -Infinity) || Number(a.unit) - Number(b.unit));
}

// 台番の末尾(1の位)ごとの平均差枚。平均差枚が高い順
export function tailCard(units) {
  const noDiff = hasNoDiff(units);
  const groups = new Map();
  for (const u of units) {
    const tail = String(u.unit).slice(-1);
    if (!groups.has(tail)) groups.set(tail, []);
    groups.get(tail).push(u);
  }
  const rows = [...groups].map(([tail, list]) => {
    const diffs = noDiff ? [] : list.map((u) => u.diff).filter((v) => v != null);
    return { tail, count: list.length, avg: diffs.length ? Math.round(diffs.reduce((s, v) => s + v, 0) / diffs.length) : null, wins: diffs.filter((v) => v > 0).length, n: diffs.length };
  }).sort((a, b) => (b.avg ?? -Infinity) - (a.avg ?? -Infinity) || Number(a.tail) - Number(b.tail));
  const body = rows.map((r) => [
    r.avg == null ? '該当なし' : colored(r.avg),
    r.n ? `${Math.round((100 * r.wins) / r.n)}%<br><small>${r.wins}/${r.n}台</small>` : '該当なし',
    `${r.count}台`,
    `末尾${r.tail}`,
  ]);
  return card('data', 'tails', '🔢 台番末尾の表(平均差枚が高い順)',
    body.length ? table(['平均差枚', '勝率', '台数', '台番末尾'], body) : '<p class="state">この日の台番データはありません</p>');
}

export function unitCard(units) {
  const list = byUnit(units);
  const rows = list.map((u) => [
    escapeHtml(String(u.unit)),
    u.diff == null ? '該当なし' : colored(u.diff),
    u.g == null ? '該当なし' : `${u.g.toLocaleString('ja-JP')}G`,
    escapeHtml(u.machine),
  ]);
  const order = list.some((u) => u.diff != null) ? '差枚が高い順' : '台番順';
  return card('data', 'units', `🔢 台番ごとの表(${order})`,
    rows.length ? table(UNIT_HEAD, rows) : '<p class="state">この日の台番データはありません</p>');
}
