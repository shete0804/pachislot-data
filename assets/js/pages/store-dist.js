// 店ページの傾向タブ: 台ごとの差枚の分布。集計は build_report.py が期間ごとに作る
// どの期間も無料(site_structure_plan.md 22章)
import { tier } from '../tier.js';
import { card } from './store-parts.js';

const FREE_DAYS = 30;
const PERIODS = [FREE_DAYS, 90, 180, 365, 'all'];
const periodName = (n) => (n === 'all' ? '全期間' : `${n}日`);
// build_report.py の bins と同じ順(1000枚刻み、両端はまとめる)
const BINS = [
  '〜-5000', '-5000〜', '-4000〜', '-3000〜', '-2000〜', '-1000〜',
  '0〜', '+1000〜', '+2000〜', '+3000〜', '+4000〜', '+5000〜',
];
const RATES = [['チョイ勝ち<small>+2000枚まで</small>', 'small'], ['万枚突破', 'man']];

export async function fetchDist(number) {
  try {
    const response = await fetch(new URL(`../../dist/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

const percent = (count, total) => (total && Number.isFinite(Number(count)) ?`${((100 * count) / total).toFixed(1)}%` : '該当なし');
const row = (label, minus, width, text) => `<li${minus ? ' class="is-minus"' : ''}><span>${label}</span><i><b style="width:${width}%"></b></i><em>${text}</em></li>`;
const tiles = (values) => `<dl class="dist-rates">${RATES
  .map(([label], i) => `<div><dt>${label}</dt><dd>${values[i]}</dd></div>`).join('')}</dl>`;
const list = (rows, extra = '') => `<ul class="trend-bars${extra}">${rows}</ul>`;

function body(dist, period) {
  const max = Math.max(1, ...dist.bins); // 全部0台でも幅が NaN% にならない
  return `${tiles(RATES.map(([, key]) => percent(dist[key], dist.units)))}
    ${list(dist.bins.map((n, i) => row(BINS[i], i < 6, (100 * n) / max, `${percent(n, dist.units)}<small>${n}台</small>`)).join(''))}
    <p class="data-note">${period === 'all' ? '全期間' : `直近${period}日`}の${Number.isFinite(Number(dist.days)) ? Number(dist.days) : 0}日分・延べ${(Number(dist.units) || 0).toLocaleString('ja-JP')}台</p>`;
}

export function distCard(dist, period = FREE_DAYS) {
  const chips = PERIODS.map((n) => `<button type="button" data-dist="${n}" aria-pressed="${n === period}">${periodName(n)}</button>`).join('');
  const shown = dist?.[period];
  const content = shown ? body(shown, period)
    : `<p class="state">${period === 'all' ? '' : `直近${period}日の`}台ごとのデータがありません</p>`;
  return card('data', 'diff-dist', '📈 差枚の分布', `${tier('period', '期間', `<div class="chips chips--period">${chips}</div>`)}${content}`);
}
