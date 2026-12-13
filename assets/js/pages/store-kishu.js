// 店ページの機種タブ: 日付の末尾・ゾロ目ごとの強い機種など。集計は build_report.py が上位3機種だけ作る
// 全機種は有料(site_structure_plan.md 22章)。期間では区切らない。
// 会員は置き場の中身(full。upload_member_report.py)があれば全機種を出す。
import { escapeHtml } from '../format.js';
import { byKana, fold, tokensOf } from '../search.js';
import { paywallBox } from '../paywall.js';
import { tier } from '../tier.js';
import { card, colored, daysAgo, table } from './store-parts.js';

const FREE_DAYS = 30;
const PERIODS = [FREE_DAYS, 90, 180, 365, 'all'];
const periodName = (n) => (n === 'all' ? '全期間' : `${n}日`);
const spanName = (n) => (n === 'all' ? '全期間' : `直近${n}日`);
const CONDS = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [String(n), String(n)]), ['z', 'ゾロ目']];
const HEAD = ['平均差枚', '平均G', '延べ台数', '機種'];
const FIRST_ROWS = 10;

// 全機種の表は長いので、10件より後は開いて見る
const longTable = (head, rows) => table(head, rows.slice(0, FIRST_ROWS)) + (rows.length > FIRST_ROWS
  ? `<details class="more-rows"><summary class="more-button">残り${rows.length - FIRST_ROWS}件を見る</summary>${
    table(head, rows.slice(FIRST_ROWS))}</details>` : '');
const periodChips = (name, period) => PERIODS.map((n) => `<button type="button" data-${name}="${n}" aria-pressed="${
  n === period}">${periodName(n)}</button>`).join('');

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
  const rows = (data?.rows || []).map(([machine, total, per, g, rate, units, count, wins]) => [
    colored(total), colored(per), g == null ? '該当なし' : `${g.toLocaleString('ja-JP')}G`,
    rate == null || !count ? '該当なし' : `${rate}%(${wins}勝/${count}日)`,
    `${escapeHtml(machine)}（${units}台）`,
  ]);
  let content = '<p class="state">今月の台ごとのデータがありません</p>';
  if (data) {
    content = `<h3 class="data-sub">${Number(data.month.slice(5))}月の総差枚が多い順${full ? '' : '・上位3機種は無料'}（${data.days}日分）</h3>${
      rows.length ? longTable(MONTH_HEAD, rows) : '<p class="state">総差枚がプラスの機種はありません</p>'}`;
  }
  return card('data', 'kishu-month', '📅 機種別の月間累計', content + (full ? '' : paywallBox('4機種目以降の月間累計を見る')));
}

export const fetchKishuRate = (number) => fetchJson('kishu_rate', number);

const RATE_HEAD = ['日付', '出率', '平均G', '台数'];
const rateText = (rate) => `<span class="${rate >= 100 ? 'plus' : 'minus'}">${rate.toFixed(1)}%</span>`;
const gText = (g) => `${g.toLocaleString('ja-JP')}G`;

function rateBody(machine, rank) {
  const [rate, g] = machine.total;
  const rows = machine.days.map(([date, r, games, units]) => [
    `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`, rateText(r), gText(games), `${units}台`,
  ]);
  return `<h3 class="data-sub">${rank}位 ${escapeHtml(machine.name)}（日付の新しい順）</h3><p class="rate-total">${
    machine.days.length}日分の出率 ${rateText(rate)} / 平均 ${gText(g)}</p>${table(RATE_HEAD, rows)}`;
}

// 会員の1機種分。置き場の日ごとの [日付, 差枚の合計, Gの合計, 台数] から、期間内の分を出率にする
function memberMachine([name, days], period) {
  const hit = period === 'all' ? days : days.filter(([date]) => date >= daysAgo(period));
  if (!hit.length) return null;
  const rate = (diff, g) => Math.round(((g * 3 + diff) / (g * 3)) * 1000) / 10;
  const sum = (i) => hit.reduce((s, d) => s + d[i], 0);
  return {
    name,
    units: sum(3),
    total: [rate(sum(1), sum(2)), Math.round(sum(2) / sum(3))],
    days: hit.map(([date, diff, g, units]) => [date, rate(diff, g), Math.round(g / units), units]),
  };
}

// rows は [[機種, 日ごと]]。無料の分は build_report.py が台数の多い3機種だけ作る
function rateList(rows, index, period) {
  // 順位は、出している期間の延べ台数が多い順
  const machines = rows.map((m) => memberMachine(m, period)).filter(Boolean).sort((a, b) => b.units - a.units);
  if (!machines.length) return `<p class="state">${spanName(period)}の台ごとのデータがありません</p>`;
  const at = index < machines.length ? index : 0;
  // 並びはあいうえお順(順位は名前の前に出す)。入力した語で絞り込める
  const choices = machines.map((m, i) => [i, `${i + 1}位 ${m.name}`, m.name]).sort((a, b) => byKana(a[2], b[2]));
  return `<input type="search" class="filter rate-filter" aria-label="機種名で絞り込む" placeholder="機種名で絞り込む(あいうえお順)" autocomplete="off" enterkeyhint="done">
  <label class="ward-pick"><span>機種</span><select class="rate-select" data-all="${escapeHtml(JSON.stringify(choices))}" data-now="${at}">${rateOptions(choices, at, '')}</select></label>${rateBody(machines[at], at + 1)}`;
}

// 機種の選択肢。入力した語がすべて含まれるものだけ(選択中は残す)
export const rateOptions = (choices, now, text) => {
  const tokens = tokensOf(text);
  return choices.filter(([i, , name]) => i === Number(now) || tokens.every((t) => fold(name).includes(t)))
    .map(([i, label]) => `<option value="${i}"${i === Number(now) ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
};

// 会員の置き場には全期間の分が無いので、全期間は公開の集計を出す
export function kishuRateCard(data, index = 0, period = FREE_DAYS, full = null) {
  const rows = (full && period !== 'all' ? full.rate : data) || [];
  return card('data', 'kishu-rate', '📈 出率・G数の推移', `<h3 class="data-sub rate-rule">順位は台数が多い順${full ? '' : '（1〜3位は無料）'}</h3>${tier('period', '期間', `<div class="chips chips--period">${periodChips('rate-period', period)}</div>`)}${
    rateList(rows, index, period)}${full ? '' : paywallBox('4機種目以降の出率の推移を見る')}`);
}

function body(top, cond, period, all) {
  const name = cond === 'z' ? 'ゾロ目(11・22日)' : `${cond}のつく日`;
  const hit = top && top[cond];
  if (!hit) return `<p class="state">${spanName(period)}の${name}の台ごとのデータがありません</p>`;
  const rows = hit.rows.map(([machine, diff, g, units]) => [
    colored(diff), g == null ? '該当なし' : `${g.toLocaleString('ja-JP')}G`, `${units}台`, escapeHtml(machine),
  ]);
  return `<h3 class="data-sub">${name}の${all ? '機種（平均差枚が高い順・' : '上位3機種・無料（'}${hit.days}日分）</h3>${
    rows.length ? longTable(HEAD, rows) : '<p class="state">平均差枚がプラスの機種はありません</p>'}`;
}

// 日付パターンの既定は180日(2026-12-09 ユーザー指示: 基本は180日)
export function kishuDayCard(top, cond = String(new Date().getDate() % 10), period = 180, full = null) {
  const conds = CONDS.map(([key, label]) => `<button type="button" data-kishu-cond="${key}" aria-pressed="${
    key === cond}">${label}</button>`).join('');
  const all = Boolean(full) && period !== 'all';
  const cta = full ? '' : paywallBox('<span class="paywall__head">全機種の強い日を見る</span><span class="paywall__sub">4機種目以降・全期間の数字が会員で見られます</span>');
  const content = cta + body(all ? full.top[period] : top?.[period], cond, period, all);
  return card('data', 'kishu-days', '🎯 日付の末尾ごとの強い機種',
    `${tier('period', '期間', `<div class="chips chips--period">${periodChips('kishu-period', period)}</div>`)}${tier('cond', '日付の末尾', `<div class="chips chips--conds">${conds}</div>`)}${content}`);
}
