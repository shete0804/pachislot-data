// 店ページの傾向タブ: 台ごとの差枚の分布。集計は build_report.py が直近30日分だけ作る
// 無料は30日だけ(site_structure_plan.md 22章)。長い期間はダミーを出す。
import { paywallBox } from '../paywall.js';
import { card, locked } from './store-parts.js';

const FREE_DAYS = 30;
const PERIODS = [FREE_DAYS, 90, 180, 365];
// build_report.py の bins と同じ順(1000枚刻み、両端はまとめる)
const BINS = [
  '〜-5000', '-5000〜', '-4000〜', '-3000〜', '-2000〜', '-1000〜',
  '0〜', '+1000〜', '+2000〜', '+3000〜', '+4000〜', '+5000〜',
];
const RATES = [['プラス台', 'plus'], ['チョイ勝ち<small>+2000枚まで</small>', 'small'], ['万枚突破', 'man']];

export async function fetchDist(number) {
  try {
    const response = await fetch(new URL(`../../dist/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

const percent = (count, total) => `${((100 * count) / total).toFixed(1)}%`;
const row = (label, minus, width, text) => `<li${minus ? ' class="is-minus"' : ''}><span>${label}</span><i><b style="width:${width}%"></b></i><em>${text}</em></li>`;
const tiles = (values) => `<dl class="dist-rates">${RATES
  .map(([label], i) => `<div><dt>${label}</dt><dd>${values[i]}</dd></div>`).join('')}</dl>`;
const list = (rows, extra = '') => `<ul class="trend-bars${extra}">${rows}</ul>`;

function body(dist, period) {
  const max = Math.max(...dist.bins);
  return `${tiles(RATES.map(([, key]) => percent(dist[key], dist.units)))}
    ${list(dist.bins.map((n, i) => row(BINS[i], i < 6, (100 * n) / max, `${percent(n, dist.units)}<small>${n}台</small>`)).join(''))}
    <p class="data-note">直近${period}日の${dist.days}日分・延べ${dist.units.toLocaleString('ja-JP')}台</p>`;
}

// 有料の期間。実際の数字は使わない
const dummy = () => `${tiles(RATES.map(() => locked('██', '%', '')))}
  ${list(BINS.map((label, i) => row(label, i < 6, 20 + ((i * 29) % 70), locked('██', '%', ''))).join(''), ' trend-bars--dummy')}
  ${paywallBox('90日・180日・365日の分布を見る')}`;

// full は会員向けの置き場の中身(会員だけ)。あれば全期間を出す
export function distCard(dist, period = FREE_DAYS, full = null) {
  const chips = PERIODS.map((n) => `<button type="button" data-dist="${n}" aria-pressed="${n === period}">${
    n === FREE_DAYS || full ? '' : '🔒'}${n}日</button>`).join('');
  const shown = full ? full.dist[period] : dist;
  const content = period !== FREE_DAYS && !full ? dummy()
    : shown ? body(shown, period) : `<p class="state">直近${period}日の台ごとのデータがありません</p>`;
  return card('data', 'diff-dist', '📈 差枚の分布', `<div class="chips chips--period">${chips}</div>${content}`);
}
