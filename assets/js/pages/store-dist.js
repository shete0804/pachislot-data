// 店ページの傾向タブ: 台ごとの差枚の分布。集計は build_report.py が期間ごとに作る
// どの期間も無料(site_structure_plan.md 22章)
import { tier } from '../tier.js';
import { card } from './store-parts.js';

const FREE_DAYS = 180; // 初期の期間は他の傾向カード(日付・曜日ごとの勝率)と同じ180日。どの期間も無料
const PERIODS = [30, 90, 180, 365, 'all'];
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

// 台数・件数が欠けた(null・空)とき、Number(null)=0 で「0.0%」と出さず「該当なし」。分母が非数でも NaN% にしない
const percent = (count, total) => (Number(total) > 0 && count !== null && count !== undefined && count !== '' && Number.isFinite(Number(count))
  ? `${((100 * Number(count)) / Number(total)).toFixed(1)}%` : '該当なし');
const row = (label, minus, width, text) => `<li${minus ? ' class="is-minus"' : ''}><span>${label}</span><i><b style="width:${width}%"></b></i><em>${text}</em></li>`;
const tiles = (values) => `<dl class="dist-rates">${RATES
  .map(([label], i) => `<div><dt>${label}</dt><dd>${values[i]}</dd></div>`).join('')}</dl>`;
const list = (rows, extra = '') => `<ul class="trend-bars${extra}">${rows}</ul>`;

function body(dist, period) {
  const bins = Array.isArray(dist.bins) ? dist.bins.map((n) => (Number.isFinite(Number(n)) ? Number(n) : 0)) : BINS.map(() => 0); // bins が欠けても落ちない・NaN にしない
  if (!(Number(dist.units) > 0)) return '<p class="state">該当なし</p>'; // 台数が0・欠けのとき「0日分・延べ0台」と全部「該当なし」の棒を並べない
  const max = Math.max(1, ...bins); // 全部0台でも幅が NaN% にならない
  return `${tiles(RATES.map(([, key]) => percent(dist[key], dist.units)))}
    ${list(bins.slice(0, BINS.length).map((n, i) => row(BINS[i], i < 6, (100 * n) / max, `${percent(n, dist.units)}<small>${n.toLocaleString('ja-JP')}台</small>`)).join(''))}
    <p class="data-note">${(() => { const d = Number(dist.days); if (!(d > 0)) return period === 'all' ? '全期間' : `直近${period}日`; return period === 'all' ? `全期間の${d}日分` : (d < period ? `${d}日分` : `直近${period}日`); })()}・延べ${(Number(dist.units) || 0).toLocaleString('ja-JP')}台</p>`;
}

// 日別の差枚の配列から、1000枚刻み(両端はまとめる)の件数を数え、横棒のHTMLを返す。数でない値は数えない
export function renderDiffDist(diffs) {
  const values = (Array.isArray(diffs) ? diffs : [])
    .filter((v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))).map(Number);
  if (!values.length) return '<p class="state">差枚のデータがありません</p>';
  const counts = BINS.map(() => 0);
  values.forEach((v) => { counts[Math.min(BINS.length - 1, Math.max(0, Math.floor(v / 1000) + 6))] += 1; });
  const max = Math.max(1, ...counts);
  return list(counts.map((n, i) => row(BINS[i], i < 6, (100 * n) / max,
    `${percent(n, values.length)}<small>${n.toLocaleString('ja-JP')}日</small>`)).join(''));
}

export function distCard(dist, period = FREE_DAYS) {
  const chips = PERIODS.map((n) => `<button type="button" data-dist="${n}" aria-pressed="${n === period}">${periodName(n)}</button>`).join('');
  const shown = dist?.[period];
  const content = shown ? body(shown, period)
    : `<p class="state">${period === 'all' ? '全期間' : `直近${period}日`}の台ごとのデータがありません</p>`; // 「全期間の」を落とさない(他の画面と文をそろえる)
  return card('data', 'diff-dist', '📈 差枚の分布', `${tier('period', '期間', `<div class="chips chips--period">${chips}</div>`)}${content}`);
}
