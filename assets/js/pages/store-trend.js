// 店ページの傾向タブ: 曜日・日付末尾・日付ごとの勝率(プラスの日 ÷ 日数)
// どの期間も無料(site_structure_plan.md 22章)
import { tier } from '../tier.js';
import { countsAsDay, isWin, noDiffRows } from '../winrate.js';
import { card, sinceOf, toDate, value } from './store-parts.js';

const FREE_DAYS = 180; // 初期の期間(2026-12-09 ユーザー指示: 基本は180日)
const PERIODS = [30, 90, 180, 365, 'all'];
const periodName = (n) => (n === 'all' ? '全期間' : `${n}日`);
const DOW = ['日', '月', '火', '水', '木', '金', '土'];

const isMonthEnd = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getDate() === 1;

const SECTIONS = [
  ['曜日', [1, 2, 3, 4, 5, 6, 0].map((n) => [`${DOW[n]}曜日`, (d) => d.getDay() === n])],
  ['Nのつく日', [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [`${n}のつく日`, (d) => d.getDate() % 10 === n]), // 「ゾロ目」はNのつく日の欄に出さない(ユーザー決定)
  ]],
  ['日付', [
    ...Array.from({ length: 31 }, (_, i) => [`毎月${i + 1}日`, (d) => d.getDate() === i + 1]), // 「毎月何日」(ユーザー決定: 5日なら5日だけ)
    ['毎月末', isMonthEnd],
  ]],
];

const row = (label, width, text) => `<li><span>${label}</span><i><b style="width:${width}%"></b></i><em>${text}</em></li>`;

function bars(recs) {
  return SECTIONS.map(([title, groups]) => `<h3 class="data-sub">${title}ごとの勝率<small>(平均差枚がプラスの日 ÷ 日数。差枚が取れていない日は数えない)</small></h3><ul class="trend-bars">${
    groups.map(([label, test]) => {
      const hit = recs.filter((r) => test(r.day));
      if (!hit.length) return row(label, 0, 'データなし');
      const wins = hit.filter((r) => r.win).length;
      const rate = Math.round((100 * wins) / hit.length);
      return row(label, rate, `${rate}%<small>(${wins}勝/${hit.length}日)</small>`);
    }).join('')}</ul>`).join('');
}

export function trendCard(days, period = FREE_DAYS) {
  const chips = PERIODS.map((n) => `<button type="button" data-period="${n}" aria-pressed="${n === period}">${periodName(n)}</button>`).join('');
  const since = period === 'all' ? '' : sinceOf(period);
  // 差枚が取れていない日は負けに数えない(日数にも入れない。店ページ・2店比較と同じ数え方)
  const inPeriod = days.filter((r) => r.date >= since);
  // 共通の数え方(winrate.js): 差枚空でも平均Gがあれば日数に入れ(勝ちにしない)、差枚を出さない店は勝率なし
  const recs = noDiffRows(inPeriod) ? [] : inPeriod.filter(countsAsDay).map((r) => ({ day: toDate(r.date), win: isWin(r) }));
  const body = recs.length ? bars(recs) : `<p class="state">${period === 'all' ? '全期間' : `直近${period}日`}のデータがありません</p>`;
  // 仕様書 A-7: 見出しの日数は実際に集計した日数。選んだ期間より少ないときは「N日分」と書く(例: 180日 → 4日分)
  // 0日のときは「0日分」と書かず、下の「〜のデータがありません」と同じ期間名にする(store.js の recentCard と同じ扱い)
  const span = period === 'all' ? (recs.length ? `全期間・${recs.length}日分` : '全期間') : (recs.length >= period || !recs.length) ? `直近${period}日` : `${recs.length}日分`;
  return card('data', 'trend-dates', `📆 日付・曜日ごとの勝率(${span})`,`${tier('period', '期間', `<div class="chips chips--period">${chips}</div>`)}${body}`);
}
