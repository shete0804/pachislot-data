// 店ページの機種タブ: 日付の末尾・ゾロ目ごとの強い機種。集計は build_report.py が直近30日の上位3機種だけ作る
// 全機種と長い期間は有料(site_structure_plan.md 22章)。有料の分はダミーを出す。
import { escapeHtml } from '../format.js';
import { paywallBox } from '../paywall.js';
import { card, colored, locked, table } from './store-parts.js';

const FREE_DAYS = 30;
const PERIODS = [FREE_DAYS, 90, 180, 365];
const CONDS = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [String(n), String(n)]), ['z', 'ゾロ目']];
const HEAD = ['平均差枚', '平均G', '延べ台数', '機種'];

async function fetchJson(dir, number) {
  try {
    const response = await fetch(new URL(`../../${dir}/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

export const fetchKishuTop = (number) => fetchJson('kishu_top', number);
export const fetchKishuMonth = (number) => fetchJson('kishu_month', number);

const MONTH_HEAD = ['総差枚', '1台1日', '平均G', '勝率', '機種'];

// 集計は build_report.py が上位3機種だけ作る。全機種は有料
export function kishuMonthCard(data) {
  const rows = (data?.rows || []).map(([machine, total, per, g, rate, units]) => [
    colored(total), colored(per), g == null ? '-' : `${g.toLocaleString('ja-JP')}G`, `${rate}%`,
    `${escapeHtml(machine)}（${units}台）`,
  ]);
  let content = '<p class="state">今月の台ごとのデータがありません</p>';
  if (data) {
    content = `<h3 class="data-sub">${Number(data.month.slice(5))}月の総差枚が多い順（${data.days}日分）</h3>${
      rows.length ? table(MONTH_HEAD, rows) : '<p class="state">総差枚がプラスの機種はありません</p>'}`;
  }
  return card('data', 'kishu-month', '📅 機種別の月間累計', content + paywallBox('すべての機種の月間累計を見る'));
}

const dummy = () => table(HEAD, [0, 1, 2].map(() => [locked('+███', '枚'), '███G', '██台', '████████']));

function body(top, cond) {
  const name = cond === 'z' ? 'ゾロ目(11・22日)' : `${cond}のつく日`;
  const hit = top && top[cond];
  if (!hit) return `<p class="state">直近30日の${name}の台ごとのデータがありません</p>`;
  const rows = hit.rows.map(([machine, diff, g, units]) => [
    colored(diff), g == null ? '-' : `${g.toLocaleString('ja-JP')}G`, `${units}台`, escapeHtml(machine),
  ]);
  return `<h3 class="data-sub">${name}の上位機種（${hit.days}日分）</h3>${
    rows.length ? table(HEAD, rows) : '<p class="state">平均差枚がプラスの機種はありません</p>'}`;
}

export function kishuDayCard(top, cond = String(new Date().getDate() % 10), period = FREE_DAYS) {
  const periods = PERIODS.map((n) => `<button type="button" data-kishu-period="${n}" aria-pressed="${n === period}">${
    n === FREE_DAYS ? '' : '🔒'}${n}日</button>`).join('');
  const conds = CONDS.map(([key, label]) => `<button type="button" data-kishu-cond="${key}" aria-pressed="${
    key === cond}">${label}</button>`).join('');
  const content = period === FREE_DAYS
    ? body(top, cond) + paywallBox('すべての機種を見る')
    : dummy() + paywallBox('90日・180日・365日の機種の成績を見る');
  return card('data', 'kishu-days', '🎯 日付の末尾ごとの強い機種',
    `<div class="chips chips--period">${periods}</div><div class="chips chips--conds">${conds}</div>${content}`);
}
