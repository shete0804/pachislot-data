// 店×日の台番ごとの表(会員向け)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days[日付].units を受け取って描くだけで、ここではデータを読まない。会員確認の後ろで呼ぶ。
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

export function unitCard(units) {
  const list = byUnit(units);
  const rows = list.map((u) => [
    escapeHtml(String(u.unit)),
    u.diff == null ? '-' : colored(u.diff),
    u.g == null ? '-' : `${u.g.toLocaleString('ja-JP')}G`,
    escapeHtml(u.machine),
  ]);
  const order = list.some((u) => u.diff != null) ? '差枚が高い順' : '台番順';
  return card('data', 'units', `🔢 台番ごとの表(${order})`,
    rows.length ? table(UNIT_HEAD, rows) : '<p class="state">この日の台番データはありません</p>');
}
