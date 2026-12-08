// 店ページの傾向タブ: 曜日・日付末尾・日付ごとの勝率(プラスの日 ÷ 日数)
// 無料は30日だけ(site_structure_plan.md 22章)。長い期間は会員だけ集計し、ほかの人にはダミーを出す。
import { member } from '../auth.js';
import { paywallBox } from '../paywall.js';
import { card, daysAgo, locked, toDate, value } from './store-parts.js';

const FREE_DAYS = 30;
const PERIODS = [FREE_DAYS, 90, 180, 365];
const DOW = ['日', '月', '火', '水', '木', '金', '土'];

const isMonthEnd = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getDate() === 1;

const SECTIONS = [
  ['曜日', [1, 2, 3, 4, 5, 6, 0].map((n) => [`${DOW[n]}曜日`, (d) => d.getDay() === n])],
  ['日付の末尾', [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [`${n}のつく日`, (d) => d.getDate() % 10 === n]),
    ['11・22日', (d) => d.getDate() === 11 || d.getDate() === 22],
  ]],
  ['日付', [
    ...Array.from({ length: 31 }, (_, i) => [`${i + 1}日`, (d) => d.getDate() === i + 1]),
    ['月末', isMonthEnd],
  ]],
];

const row = (label, width, text) => `<li><span>${label}</span><i><b style="width:${width}%"></b></i><em>${text}</em></li>`;

function bars(recs) {
  return SECTIONS.map(([title, groups]) => `<h3 class="data-sub">${title}ごとの勝率</h3><ul class="trend-bars">${
    groups.map(([label, test]) => {
      const hit = recs.filter((r) => test(r.day));
      if (!hit.length) return row(label, 0, '-');
      const wins = hit.filter((r) => r.win).length;
      const rate = Math.round((100 * wins) / hit.length);
      return row(label, rate, `${rate}%<small>${wins}/${hit.length}日</small>`);
    }).join('')}</ul>`).join('');
}

// 有料の期間。実際の数字は使わない
const dummy = () => `<ul class="trend-bars trend-bars--dummy">${SECTIONS[0][1]
  .map(([label], i) => row(label, 30 + ((i * 17) % 50), locked('██', '%', ''))).join('')}</ul>
  ${paywallBox('90日・180日・365日の傾向を見る')}`;

export function trendCard(days, period = FREE_DAYS) {
  const chips = PERIODS.map((n) => `<button type="button" data-period="${n}" aria-pressed="${n === period}">${
    n === FREE_DAYS || member ? '' : '🔒'}${n}日</button>`).join('');
  let body;
  if (period === FREE_DAYS || member) {
    const since = daysAgo(period);
    const recs = days.filter((r) => r.date >= since).map((r) => ({ day: toDate(r.date), win: value(r) > 0 }));
    body = recs.length ? bars(recs) : `<p class="state">直近${period}日のデータがありません</p>`;
  } else {
    body = dummy();
  }
  return card('data', 'trend-dates', '📆 日付・曜日の傾向', `<div class="chips chips--period">${chips}</div>${body}`);
}
