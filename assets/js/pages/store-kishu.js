// 店ページの機種タブ: 日付の末尾・ゾロ目ごとの強い機種。集計は build_report.py が直近30日の上位3機種だけ作る
// 全機種と長い期間は有料(site_structure_plan.md 22章)。有料の分はダミーを出し、
// 会員は置き場の中身(full。upload_member_report.py)があれば実数を出す。
import { escapeHtml } from '../format.js';
import { paywallBox } from '../paywall.js';
import { card, colored, daysAgo, locked, table } from './store-parts.js';

const FREE_DAYS = 30;
const PERIODS = [FREE_DAYS, 90, 180, 365];
const CONDS = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [String(n), String(n)]), ['z', 'ゾロ目']];
const HEAD = ['平均差枚', '平均G', '延べ台数', '機種'];
const FIRST_ROWS = 10;

// 全機種の表は長いので、10件より後は開いて見る
const longTable = (head, rows) => table(head, rows.slice(0, FIRST_ROWS)) + (rows.length > FIRST_ROWS
  ? `<details class="more-rows"><summary class="more-button">残り${rows.length - FIRST_ROWS}件を見る</summary>${
    table(head, rows.slice(FIRST_ROWS))}</details>` : '');
const periodChips = (name, period, full) => PERIODS.map((n) => `<button type="button" data-${name}="${n}" aria-pressed="${
  n === period}">${n === FREE_DAYS || full ? '' : '🔒'}${n}日</button>`).join('');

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
export const fetchAnnivCount = (number) => fetchJson('anniv_count', number);

const MONTH_HEAD = ['総差枚', '1台1日', '平均G', '勝率', '機種'];

// 集計は build_report.py が上位3機種だけ作る。全機種は有料
export function kishuMonthCard(free, full = null) {
  const data = full ? full.month : free;
  const rows = (data?.rows || []).map(([machine, total, per, g, rate, units]) => [
    colored(total), colored(per), g == null ? '-' : `${g.toLocaleString('ja-JP')}G`, `${rate}%`,
    `${escapeHtml(machine)}（${units}台）`,
  ]);
  let content = '<p class="state">今月の台ごとのデータがありません</p>';
  if (data) {
    content = `<h3 class="data-sub">${Number(data.month.slice(5))}月の総差枚が多い順（${data.days}日分）</h3>${
      rows.length ? longTable(MONTH_HEAD, rows) : '<p class="state">総差枚がプラスの機種はありません</p>'}`;
  }
  return card('data', 'kishu-month', '📅 機種別の月間累計', content + (full ? '' : paywallBox('すべての機種の月間累計を見る')));
}

export const fetchKishuRate = (number) => fetchJson('kishu_rate', number);

const RATE_HEAD = ['日付', '出率', '平均G', '台数'];
const rateText = (rate) => `<span class="${rate >= 100 ? 'plus' : 'minus'}">${rate.toFixed(1)}%</span>`;
const gText = (g) => `${g.toLocaleString('ja-JP')}G`;

function rateBody(machine) {
  const [rate, g] = machine.total;
  const rows = machine.days.map(([date, r, games, units]) => [
    `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`, rateText(r), gText(games), `${units}台`,
  ]);
  return `<h3 class="data-sub">${escapeHtml(machine.name)}（日付の新しい順）</h3><p class="rate-total">${
    machine.days.length}日分の出率 ${rateText(rate)} / 平均 ${gText(g)}</p>${table(RATE_HEAD, rows)}`;
}

// 会員の1機種分。置き場の日ごとの [日付, 差枚の合計, Gの合計, 台数] から、期間内の分を出率にする
function memberMachine([name, days], period) {
  const hit = days.filter(([date]) => date >= daysAgo(period));
  if (!hit.length) return null;
  const rate = (diff, g) => Math.round(((g * 3 + diff) / (g * 3)) * 1000) / 10;
  const sum = (i) => hit.reduce((s, d) => s + d[i], 0);
  return {
    name,
    total: [rate(sum(1), sum(2)), Math.round(sum(2) / sum(3))],
    days: hit.map(([date, diff, g, units]) => [date, rate(diff, g), Math.round(g / units), units]),
  };
}

function memberRate(full, index, period) {
  const machines = full.rate.map((m) => memberMachine(m, period)).filter(Boolean);
  if (!machines.length) return `<p class="state">直近${period}日の台ごとのデータがありません</p>`;
  const at = index < machines.length ? index : 0;
  const options = machines.map((m, i) => `<option value="${i}"${i === at ? ' selected' : ''}>${escapeHtml(m.name)}</option>`).join('');
  return `<label class="ward-pick"><span>機種</span><select class="rate-select">${options}</select></label>${rateBody(machines[at])}`;
}

// 無料の集計は build_report.py が台数の多い3機種だけ作る
export function kishuRateCard(data, index = 0, period = FREE_DAYS, full = null) {
  let content;
  if (full) {
    content = memberRate(full, index, period);
  } else if (period !== FREE_DAYS) {
    content = table(RATE_HEAD, [0, 1, 2].map(() => ['██/██', locked('███', '%'), '███G', '██台']))
      + paywallBox('90日・180日・365日の出率の推移を見る');
  } else {
    const machines = (data || []).map((m, i) => `<button type="button" data-rate-machine="${i}" aria-pressed="${
      i === index}">${escapeHtml(m.name)}</button>`).join('');
    content = (data?.length
      ? `<div class="chips chips--rate">${machines}</div>${rateBody(data[index])}`
      : '<p class="state">直近30日の台ごとのデータがありません</p>') + paywallBox('すべての機種の出率の推移を見る');
  }
  return card('data', 'kishu-rate', '📈 出率・G数の推移',
    `<div class="chips chips--period">${periodChips('rate-period', period, full)}</div>${content}`);
}

const dummy = () => table(HEAD,[0, 1, 2].map(() => [locked('+███', '枚'), '███G', '██台', '████████']));

function body(top, cond, period, all) {
  const name = cond === 'z' ? 'ゾロ目(11・22日)' : `${cond}のつく日`;
  const hit = top && top[cond];
  if (!hit) return `<p class="state">直近${period}日の${name}の台ごとのデータがありません</p>`;
  const rows = hit.rows.map(([machine, diff, g, units]) => [
    colored(diff), g == null ? '-' : `${g.toLocaleString('ja-JP')}G`, `${units}台`, escapeHtml(machine),
  ]);
  return `<h3 class="data-sub">${name}の${all ? '機種（平均差枚が高い順・' : '上位機種（'}${hit.days}日分）</h3>${
    rows.length ? longTable(HEAD, rows) : '<p class="state">平均差枚がプラスの機種はありません</p>'}`;
}

export function kishuDayCard(top, cond = String(new Date().getDate() % 10), period = FREE_DAYS, full = null) {
  const conds = CONDS.map(([key, label]) => `<button type="button" data-kishu-cond="${key}" aria-pressed="${
    key === cond}">${label}</button>`).join('');
  let content;
  if (full) content = body(full.top[period], cond, period, true);
  else if (period === FREE_DAYS) content = body(top, cond, period) + paywallBox('すべての機種を見る');
  else content = dummy() + paywallBox('90日・180日・365日の機種の成績を見る');
  return card('data', 'kishu-days', '🎯 日付の末尾ごとの強い機種',
    `<div class="chips chips--period">${periodChips('kishu-period', period, full)}</div><div class="chips chips--conds">${conds}</div>${content}`);
}
