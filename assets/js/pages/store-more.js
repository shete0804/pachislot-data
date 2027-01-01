// 店ページ: 直近1年の数字・G数×平均差枚の分布・直近5週間・日別レポート・他の店との比較・近くの店
// 集計と有料の範囲は classic.html の店舗詳細(会員でない人の表示)と同じ。
import { fetchDays, fetchRanking } from '../api.js';
import { fullAverage, maiHtml, sortBtnCount } from '../components.js';
import { member } from '../auth.js';
import { escapeHtml, NO_DATA, signedMai, slashDate, toISODate, toMMDD } from '../format.js';
import { kmText } from '../geo.js';
import { paywallBox } from '../paywall.js';
import { tier } from '../tier.js';
import { withoutGap } from '../rank.js';
import { MARK_SPLIT, markTables } from './store-summary.js';
import { dayName, isDay, isNth, nthName } from './date-cond.js';
import { renderKishuReverse } from './store-kishu-reverse.js';
import { fetchKishuRate } from './store-kishu.js';
import {
  average, card, colored, daysAgo, dayValue, DEFAULT_SPAN, diffLine, rateLine, round1, statBars, eventPatterns, locked, lockedMai, avgHtml, sinceOf, spanLabel, spanLabelActual, spanTabs, table, toDate, toSpan, value,
} from './store-parts.js';

const DOW = ['日', '月', '火', '水', '木', '金', '土'];
const WEEK_FROM_MONDAY = [1, 2, 3, 4, 5, 6, 0];

// ---- 直近1年の数字 ----
const SUMMARY_MIN_DAYS = 30;
const GROUP_MIN_DAYS = 8;
const EDGE_POINTS = 5;

function stats(recs) {
  const pos = recs.map(value).filter((v) => v > 0);
  const valued = recs.filter((r) => value(r) !== null).length; // 差枚が取れていない日は負けに数えない(傾向タブ・要点タイルと同じ数え方)
  return {
    total_days: valued,
    win_days: pos.length,
    rate: valued ? pos.length / valued : 0,
    plusAvg: pos.length ? average(pos) : null,
    recs,
  };
}

// 勝率の高い順→同率は平均差枚の高い順(平均差枚なしは同率内で最後)
const numOrNull = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
function byWinThenAvg(a, b) {
  const ra = a.total_days ? a.win_days / a.total_days : -1;
  const rb = b.total_days ? b.win_days / b.total_days : -1;
  if (ra !== rb) return rb - ra;
  const x = numOrNull(a.avg);
  const y = numOrNull(b.avg);
  if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
  return y - x;
}
const stAvg = (st) => { const v = st.recs.map(value).filter((n) => n !== null); return v.length ? average(v) : null; };
const byWinSt = (a, b) => byWinThenAvg({ ...a.st, avg: stAvg(a.st) }, { ...b.st, avg: stAvg(b.st) });

// 日数が足りない区分は外し、全体より勝率が高い区分だけを出す
function pickBest(groups, count, overall) {
  const max = Math.max(0, ...groups.map((g) => g.st.total_days));
  return groups
    .filter((g) => g.st.total_days >= GROUP_MIN_DAYS && g.st.total_days >= max / 2)
    .filter((g) => g.st.rate * 100 >= overall * 100 + EDGE_POINTS)
    .sort(byWinSt)
    .slice(0, count);
}

function statTiles(st, enough = true) {
  enough = enough && st.total_days > 0; // 差枚のある日が0日なら「0%(0勝/0日)」でなく該当なし
  const tile = (label, num, sub = '') => `<div class="tile"><small>${label}</small><b>${num}</b>${sub && `<small>${sub}</small>`}</div>`;
  return `<div class="stat-tiles">
    ${tile('勝率', enough ? `${Math.round(st.rate * 100)}%` : '該当なし', enough ? `(${st.win_days}勝/${st.total_days}日)` : '')}
    ${tile('平均差枚', enough ? avgHtml(st.recs) : '該当なし')}
    ${tile('プラス日の平均', enough && st.plusAvg != null && Number.isFinite(Number(st.plusAvg)) ? signedMai(st.plusAvg) : '該当なし')}
  </div>`;
}

const period = (recs) => {
  const dates = recs.map((r) => r.date).filter(Boolean).sort();
  if (!dates.length) return `${recs.length}日分`; // 日付が無くても落ちない・「undefined」を出さない
  return `${slashDate(dates[0])}〜${slashDate(dates[dates.length - 1])}・${recs.length}日分`; // 月日は他の表と同じ「2026/6/5」(0埋めなし)にそろえる
};

const weekdayGroups = (rows) => DOW.map((name, dow) => ({
  label: `${name}曜日`, st: stats(rows.filter((r) => toDate(r.date).getDay() === dow)),
}));

// 要約タイル用。直近1年の数字の「狙い目の曜日」と同じ選び方
export function bestWeekday(days, span = DEFAULT_SPAN) {
  const rows = days.filter((r) => r.date >= sinceOf(span));
  if (rows.length < SUMMARY_MIN_DAYS) return null;
  return pickBest(weekdayGroups(rows), 1, stats(rows).rate)[0] || null;
}

// 要約タイル用の「狙い目」。曜日別とNのつく日別から、それぞれ勝率の最も高い1つを出し、勝率の高い順に並べる
export function bestAims(days, span = DEFAULT_SPAN) {
  const rows = days.filter((r) => r.date >= sinceOf(span));
  if (rows.length < SUMMARY_MIN_DAYS) return [];
  const overall = stats(rows).rate;
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => ({
    label: `${n}のつく日`, st: stats(rows.filter((r) => toDate(r.date).getDate() % 10 === n)),
  }));
  // 日数が少ない店でも出るよう、日数の下限は3日。少ない日数は勝率に(n勝/n日)で併記される
  const top = (groups) => groups.filter((g) => g.st.total_days >= 3 && g.st.rate > overall)
    .sort(byWinSt)[0];
  return [top(weekdayGroups(rows)), top(digits)].filter(Boolean)
    .sort(byWinSt);
}

// 平均差枚の棒。1日でも値が欠けた区分は、avgHtml と同じく「該当なし」
export const avgLine = (recs) => { const v = recs.map(value); return diffLine(!v.length || v.includes(null) ? null : round1(average(v))); };

// 期間は span(基本180日)。履歴が全体で30日に満たない店は枠ごと出さない
export function yearCard(days, span = DEFAULT_SPAN) {
  if (days.length < SUMMARY_MIN_DAYS) return '';
  const rows = days.filter((r) => r.date >= sinceOf(span));
  const title = `🗓️ この店の数字（${spanLabelActual(span, rows.length)}）`;
  // 期間内の欠けた日で枠が空にならないようにする(30日は29日分しか無いことがある)
  if (!rows.length) {
    return card('data', 'year', title, `${spanTabs(span)}<p class="state">該当なし</p>`);
  }
  const all = stats(rows);
  const group = (label, test) => ({ label, st: stats(rows.filter((r) => test(toDate(r.date)))) });
  const weekdays = weekdayGroups(rows);
  const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => group(`${n}のつく日`, (d) => d.getDate() % 10 === n));
  // 仕様書 2026-12-15(狙い目タブ): 絞り込まず全部を、勝率の高い順に出す。日数が少ないものも「(n勝/n日)」で日数を併記。差枚のある日が0日の区分は末尾に「該当なし」
  const ranked = (groups) => [...groups].sort((a, b) => (b.st.total_days > 0) - (a.st.total_days > 0)
    || byWinSt(a, b));
  // T576 仕様 D: まとめ=店全体の成績(勝率・平均・合計)、狙い目=どの曜日・どの日を狙うか。店全体の成績タイルは出さない(まとめと重複)。
  // 曜日とNのつく日の間は区切り線(.aim__sec + .aim__sec)。表の左上の見出し(空欄だった所)は「曜日」「日」
  const aim = (title, groups) => `<section class="aim__sec"><h3 class="data-sub">${title}</h3>${groups.length ? statBars(
    ranked(groups).map((g) => ({ name: g.label, lines: [rateLine(g.st.win_days, g.st.total_days), avgLine(g.st.recs)] })))
    : '<p class="state">該当なし</p>'}</section>`;
  const bestDow = ranked(weekdays).find((g) => g.st.total_days >= 3 && g.st.rate > all.rate);
  const note = ''; // 仕様書 2026-12-15「注釈・言い訳の文は入れない」: 高い曜日が無いときの説明文は出さない(表は勝率順に全部出ている)
  void bestDow;
  return card('data', 'year', `🎯 狙い目の曜日・Nのつく日（${spanLabelActual(span, rows.length)}）`, `${spanTabs(span)}<p class="data-note">${period(rows)}</p>${note}
    <div class="aim">${aim('曜日別(勝率が高い順)', weekdays)}${aim('Nのつく日別(勝率が高い順)', digits)}</div>`);
}

// ---- G数×平均差枚の分布(直近90日) ----
export function scatterCard(days) {
  // 仕様書 A-7: 見出しの日数は実際の日数。90日に満たないときは「直近90日」ではなく「N日分」と書く
  const inWindow = days.filter((r) => r.date >= daysAgo(90)).length;
  const title = `📈 G数×平均差枚（${inWindow < 90 ? `${inWindow}日分` : '直近90日'}）`;
  const points = days.filter((r) => r.date >= daysAgo(90) && r.avg_g != null && r.avg_g !== '' && Number.isFinite(Number(r.avg_g)))
    .map((r) => { const v = value(r); return { g: Number(r.avg_g), diff: v != null && Number.isFinite(Number(v)) ? Number(v) : null }; }); // 文字・NaN の G数は点に出さない
  if (points.length < 3) return card('data', 'scatter', title, '<p class="state">G数と平均差枚のデータがありません</p>');

  const W = 320;
  const H = 220;
  const PAD = 36;
  const gMax = Math.max(...points.map((p) => p.g)) * 1.05 || 1; // 全部 0G や非数でも x が NaN にならない
  const known = points.filter((p) => p.diff != null).map((p) => Math.abs(p.diff));
  const diffMax = (known.length ? Math.max(...known) : 100) * 1.1 || 1;
  const x = (g) => (PAD + (g / gMax) * (W - PAD * 1.5)).toFixed(1);
  const y = (diff) => (H / 2 - (diff / diffMax) * (H / 2 - PAD / 2)).toFixed(1);
  const shown = points.filter((p) => p.diff != null);
  const dots = shown.map((p) => `<circle cx="${x(p.g)}" cy="${y(p.diff)}" r="4" fill="${p.diff > 0 ? '#2e7d32' : '#c62828'}" fill-opacity="0.6"/>`).join('');
  return card('data', 'scatter', title, `
    <svg class="scatter" viewBox="0 0 ${W} ${H}" role="img" aria-label="横がG数、縦が平均差枚の散布図">
      <line x1="${PAD}" y1="${H / 2}" x2="${W - PAD / 2}" y2="${H / 2}" stroke="#111827" stroke-width="2"/>
      <line x1="${PAD}" y1="${PAD / 2}" x2="${PAD}" y2="${H - PAD / 2}" stroke="#ccc"/>
      <text x="${PAD}" y="${H - 6}">0G</text>
      <text x="${W - PAD}" y="${H - 6}" text-anchor="end">${Math.round(gMax)}G</text>
      <text x="4" y="${PAD / 2 + 4}">+${Math.round(diffMax)}枚</text>
      <text x="4" y="${H - PAD / 2}">-${Math.round(diffMax)}枚</text>
      ${dots}
    </svg>
    <p class="data-note">緑=プラス・赤=マイナス（${shown.length}日分）</p>`);
}

// ---- 直近5週間のカレンダー ----
export function calendarCard(days, offset) {
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() - offset * 35);
  const from = new Date(end);
  from.setDate(from.getDate() - 34);
  from.setDate(from.getDate() - from.getDay());
  const md = (d) => `${d.getMonth() + 1}/${d.getDate()}`;
  const [first, last] = [toISODate(from), toISODate(end)];
  const byDate = new Map(days.filter((r) => r.date >= first && r.date <= last).map((r) => [r.date, value(r)]));
  const max = Math.max(0, ...[...byDate.values()].filter((v) => v > 0));
  const level = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? 'none' : v <= 0 ? 0 : 1 + Math.min(3, Math.floor((v / max) * 4)));
  // マスの数字は整数の枚数(小数のまま出すと 375px の1マスに入らない。signedMai と同じ丸め)
  const cellNum = (v) => { if (!Number.isFinite(Number(v))) return 'データなし'; const n = Math.round(v) + 0; if (n === 0) return '±0'; return `${n >= 0 ? '+' : ''}${n}`; };
  const cells = [];
  for (const d = new Date(from); d <= end; d.setDate(d.getDate() + 1)) {
    const v = byDate.get(toISODate(d));
    // 「データなし」は5文字。375pxの1マス(約43px)に収めるため、マスの中だけ9pxにする
    cells.push(`<div class="heat heat--${level(v)}"><b>${d.getDate()}</b>${v != null && v !== '' && Number.isFinite(Number(v)) // 非数も「データなし」の小さい字にして 375px で溢れさせない
      ?`<span>${cellNum(v)}</span>` : '<span style="font-size:9px;letter-spacing:-.02em">データなし</span>'}</div>`);
  }
  return card('data', 'five-weeks', '📅 直近5週間のカレンダー(日ごとの平均差枚)', `
    <div class="date-nav date-nav--two">
      <button type="button" data-weeks="1">← 前の5週間</button>
      <button type="button" data-weeks="-1"${offset ? '' : ' disabled'}>次の5週間 →</button>
    </div>
    <p class="heat-label">${md(from)}〜${md(end)}</p>
    <div class="heat-grid">${DOW.map((n) => `<div class="cal__dow">${n}</div>`).join('')}${cells.join('')}</div>`);
}

// ---- 日別レポート(全期間)。行を押すと店×日のページへ ----
const PAGE = 30;
const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const ZORO = '月と日がゾロ目の日';
// その店の特定日に当たる絞り込みか(曜日は「金曜日」、Nのつく日は「5のつく日」・「ゾロ目」)
const ownDow = (own) => own.map((p) => p.match(/^(日|月|火|水|木|金|土)曜日$/)).filter(Boolean).map((m) => DOW.indexOf(m[1]));
const ownDigit = (own) => own.map((p) => (p === ZORO ? 'z' : (p.match(/^(\d)のつく日$/) || [])[1])).filter((v) => v !== undefined);

// 第N曜日(例: 第1土曜日)。店が登録した特定日から読む
const ownNth = (own) => own.map((p) => p.match(/^(?:第([1-5])|(最終))(日|月|火|水|木|金|土)曜日?$/)).filter(Boolean).map((m) => [m[2] ? 'L' : m[1], DOW.indexOf(m[3])]);
// 毎月N日(例: 7日)。店が登録した特定日から読む
const ownDay = (own) => own.map((p) => (p.match(/^(\d{1,2})日$/) || [])[1]).filter(Boolean).map((n) => `m${Number(n)}`);
const HISTORY_SPANS = [30, 90, 180, 365, 'all'];
const spanChips = (current) => tier('period', '期間', `<div class="chips chips--period chips--hspan" role="group" aria-label="日別の期間">${HISTORY_SPANS
  .map((n) => `<button type="button" data-hspan="${n}" aria-pressed="${n === current}">${n === 'all' ? '全期間' : `${n}日`}</button>`).join('')}</div>`);

// 日付の探し方の並び(2026-12-09 指摘10): この店の特定日 → 曜日別 → 第N曜日 → 1〜9・0のつく日 → ゾロ目
export function historyCard(store, latest, span = DEFAULT_SPAN) {
  const own = eventPatterns(store);
  const od = ownDow(own);
  const og = ownDigit(own);
  const on = ownNth(own);
  const ownChips = [
    ...od.map((d) => `<button type="button" data-wd="${d}">${DOW[d]}曜日<small>★</small></button>`),
    ...on.map(([n, d]) => `<button type="button" data-own-nth="${n}:${d}">${nthName(n)}${DOW[d]}曜日<small>★</small></button>`),
    ...og.filter((d) => d === 'z').map((d) => `<button type="button" data-dg="${d}">ゾロ目<small>★</small></button>`), // Nのつく日はプルダウン先頭に★で入れる(二重にしない)
  ].join('');
  const wdTabs = WEEK_FROM_MONDAY.map((d) => `<button type="button" data-wd="${d}">${DOW[d]}</button>`).join('');
  const nthTabs = [1, 2, 3, 4, 5, 'L'].map((n) => `<button type="button" data-nth="${n}">${nthName(n)}</button>`).join('');
  // Nのつく日はプルダウン1つ。この店の特定日(★)を先頭に置く。「ゾロ目」は選択に出さない(ユーザー決定)
  const ownDigits = og.filter((d) => d !== 'z');
  // 特定日は「★」の組に、同じ値を二重に出さない
  const starred = [...ownDigits, ...ownDay(own)];
  const opts = (values, mark = '') => values.map((d) => `<option value="${d}">${mark}${dayName(d)}</option>`).join('');
  const rest = (values) => values.filter((d) => !starred.includes(d));
  const dgOptions = `${opts(starred, '★ ')}<optgroup label="毎月N日">${opts(rest(Array.from({ length: 31 }, (_, i) => `m${i + 1}`)))}</optgroup><optgroup label="Nのつく日">${opts(rest(DIGITS.map(String)))}</optgroup>`;
  const dgTabs = `<select class="history-dg-select" aria-label="毎月N日・Nのつく日" style="width:100%;max-width:100%;min-height:44px;font-size:16px"><option value="">指定なし</option>${dgOptions}</select>`;
  return card('data', 'history', `📋 日別データ${slashDate(latest) === NO_DATA ? '' : `<small>${slashDate(latest)}まで</small>`}`, `
    ${spanChips(span)}
    ${ownChips ? tier('kind', 'この店の特定日', `<div class="chips chips--own">${ownChips}</div>`) : ''}
    ${tier('cond', '曜日別', `<div class="chips chips--wd">${wdTabs}</div>`)}
    ${tier('cond', '第N曜日(曜日と組み合わせ)', `<div class="chips chips--nth">${nthTabs}</div>`)}
    ${tier('cond', '毎月N日・Nのつく日', dgTabs)}
    <p class="data-note history-span-note"></p>
    <div class="history-rows"></div>
    <button type="button" class="more-button history-more">もっと見る</button>
    <div class="history-stats"></div>`);
}

// 差枚のぼかしは classic.html の実績一覧と同じ(非公開の日だけ)
// 勝率と優秀機種・末尾は build_report.py が全期間分を書き出したファイルから読む
export async function fetchReport(number) {
  try {
    const response = await fetch(new URL(`../../report/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 日付は 月/日(曜)。年は日が変わる所の見出し行(2025年)に出す。土は青、日は赤
function shortDate(iso) {
  const date = toDate(iso);
  if (Number.isNaN(date.getTime())) return '該当なし'; // 日付が読めないとき「NaN/NaN(undefined)」にしない
  const dow = date.getDay();
  const cls = dow === 6 ? ' class="dow-sat"' : dow === 0 ? ' class="dow-sun"' : '';
  return `${date.getMonth() + 1}/${date.getDate()}<span${cls}>(${DOW[dow]})</span>`;
}

function reportTable(rows, number, report) {
  const cols = 4;
  const head = ['日付', '平均差枚', '平均G', '勝率'];
  let year = '';
  const body = rows.map((r) => {
    const parts = [];
    const yearOf = String(r.date ?? '').slice(0, 4); // 日付の欠けた行で落ちない
    if (/^\d{4}$/.test(yearOf) && yearOf !== year) {
      year = yearOf;
      parts.push(`<tr class="year-row"><th colspan="${cols}">${year}年</th></tr>`);
    }
    if (r.missing) { // 取得できなかった日。行は残し「データなし」。集計の分母には入れない(draw 側で除く)
      parts.push(`<tr class="row-missing"><td>${shortDate(r.date)}</td><td colspan="${cols - 1}">データなし</td></tr>`);
      return parts.join('');
    }
    const cells = [
      `<a href="../../day/?s=${number}&d=${r.date}">${shortDate(r.date)}</a>`,
      value(r) == null ? 'データなし' : dayValue(r),
      r.avg_g == null || r.avg_g === '' || !Number.isFinite(Number(r.avg_g)) ? 'データなし' : `${Number(r.avg_g).toLocaleString('ja-JP')}G`,
    ];
    const [wins, units] = (report && report[r.date]) || [];
    // 勝数・台数が欠けた(数でない)日は「NaN%」「undefined勝」にせず「該当なし」(仕様書 A-3)
    cells.push(Number(units) > 0 && wins != null && wins !== '' && Number.isFinite(Number(wins)) ? `${Math.round((100 * wins) / units)}%<small>(${wins}勝/${units}台)</small>` : 'データなし');
    parts.push(`<tr${value(r) > 0 ? ' class="row-plus"' : ''}>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`);
    if (report) {
      // 「☆機種 ▲機種 ▲末尾7」の1本の文字列を分けて、末尾の表・機種の表にする。印(☆◎◯▲)は色つきの札で残す(T1033)
      const items = String(report[r.date]?.[2] ?? '').split(MARK_SPLIT).map((t) => t.trim()).filter(Boolean);
      parts.push(`<tr class="report-sub${value(r) > 0 ? ' row-plus' : ''}"><td colspan="${cols}">${markTables(items)}</td></tr>`);
    }
    return parts.join('');
  }).join('');
  return `<table class="data-table data-table--rate${report ? ' data-table--report' : ''}">
    <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${report ? `<tr class="report-sub"><th colspan="${cols}">優秀機種・末尾(各日の下の行)</th></tr>` : ''}</thead>
    <tbody>${body}</tbody>
  </table>`;
}

export function bindHistory(root, allDays, number, report, startSpan = DEFAULT_SPAN) {
  const more = root.querySelector('.history-more');
  let shown = PAGE;
  let span = startSpan;
  let wd = null; // 0〜6
  let dg = null; // '0'〜'9'(Nのつく日)・'m1'〜'm31'(毎月N日)・'z'(ゾロ目)
  let nth = null; // 第N週('1'〜'5')か 'L'(最終)。曜日と組み合わせると第N曜日
  const fits = (r) => {
    const date = toDate(r.date);
    if (wd !== null && date.getDay() !== wd) return false;
    if (nth !== null && !isNth(date, nth)) return false;
    if (dg === 'z') return date.getMonth() + 1 === date.getDate();
    return dg === null || isDay(date, dg);
  };
  const draw = () => {
    const have = allDays.filter((r) => r.date >= sinceOf(span));
    // 期間内の全日を行にする(新しい日が上)。データの無い日は missing の行にする
    const byDate = new Map(have.map((r) => [r.date, r]));
    const newest = have.reduce((m, r) => (r.date > m ? r.date : m), '');
    const oldest = have.reduce((m, r) => (m === '' || r.date < m ? r.date : m), '');
    const start = span === 'all' ? oldest : sinceOf(span);
    const days = [];
    if (newest && oldest) {
      for (const d = toDate(newest); toISODate(d) >= start; d.setDate(d.getDate() - 1)) {
        const iso = toISODate(d);
        days.push(byDate.get(iso) || { date: iso, missing: true });
      }
    }
    const spanText = span === 'all' ? '全期間' : `直近${span}日`;
    for (const button of root.querySelectorAll('[data-hspan]')) button.setAttribute('aria-pressed', String(String(span) === button.dataset.hspan));
    for (const button of root.querySelectorAll('[data-wd]')) button.setAttribute('aria-pressed', String(String(wd) === button.dataset.wd));
    for (const button of root.querySelectorAll('[data-dg]')) button.setAttribute('aria-pressed', String(dg === button.dataset.dg));
    const dgSelect = root.querySelector('.history-dg-select');
    if (dgSelect) dgSelect.value = dg !== null && dg !== 'z' ? dg : '';
    for (const button of root.querySelectorAll('[data-nth]')) button.setAttribute('aria-pressed', String(String(nth) === button.dataset.nth));
    for (const button of root.querySelectorAll('[data-own-nth]')) button.setAttribute('aria-pressed', String(`${nth}:${wd}` === button.dataset.ownNth));
    const filtered = wd !== null || dg !== null || nth !== null;
    const rows = filtered ? days.filter(fits) : days;
    const realOf = (list) => list.filter((r) => !r.missing); // 集計の分母はデータのある日だけ
    root.querySelector('.history-span-note').textContent = `${spanText}の${realOf(days).length}日分の数字です`; // 注釈は足さない(データなしの日は行にだけ出す)
    let summary = '';
    if (filtered && realOf(rows).length) {
      const label = [nth !== null ? (wd !== null ? `${nthName(nth)}${DOW[wd]}曜日` : `${nthName(nth)}週`) : (wd !== null ? `${DOW[wd]}曜日` : ''), dg === 'z' ? 'ゾロ目' : dg !== null ? dayName(dg) : ''].filter(Boolean).join(' × ');
      summary = `<p class="data-note">${spanText}の${label}: ${period(realOf(rows))}</p>${statTiles(stats(realOf(rows)))}`; // 日数が少なくても勝率は「n%(n勝/n日)」で日数つきで出す(「該当なし」にしない)
    }
    root.querySelector('.history-stats').innerHTML = summary;
    const showAll = filtered || rows.length - shown <= 1; // 残りが1件以下なら開くボタンを出さず最初から全部出す
    const list = showAll ? rows : rows.slice(0, shown);
    root.querySelector('.history-rows').innerHTML = list.length
      ? reportTable(list, number, report)
      : `<p class="state">${spanText}に、この条件の日はありません</p>`;
    more.hidden = showAll;
  };
  root.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button || !root.contains(button)) return;
    const { wd: w, dg: d, nth: n, ownNth, hspan } = button.dataset;
    if (hspan) span = toSpan(hspan);
    else if (w !== undefined) wd = String(wd) === w ? null : Number(w);
    else if (d !== undefined) dg = dg === d ? null : d;
    else if (n !== undefined) nth = nth === n ? null : n;
    else if (ownNth) {
      const [on, owText] = ownNth.split(':');
      const ow = Number(owText);
      if (nth === on && wd === ow) { nth = null; wd = null; } else { nth = on; wd = ow; }
    } else return;
    shown = PAGE;
    draw();
  });
  root.addEventListener('change', (event) => {
    if (!event.target.matches?.('.history-dg-select')) return;
    dg = event.target.value === '' ? null : event.target.value;
    shown = PAGE;
    draw();
  });
  // 日付の文字だけでなく、行のどこを押しても移る
  root.querySelector('.history-rows').addEventListener('click', (event) => {
    if (event.target.closest('a')) return;
    let row = event.target.closest('tr.report-sub') || event.target.closest('tbody tr'); // 下の行の中の小さい表を押しても、その日へ移る
    if (row?.classList.contains('report-sub')) row = row.previousElementSibling;
    row?.querySelector('a')?.click();
  });
  more.addEventListener('click', () => {
    shown += PAGE;
    draw();
  });
  draw();
  mountKishuReverse(root, number);
}

// ---- 機種から過去の日を引く表(曜日別・末尾別)。日別データの下に足す。機種ごとの日別は kishu_rate(無料は上位3機種) ----
async function mountKishuReverse(root, number) {
  if (!root || root.querySelector('.kishu-reverse-wrap')) return;
  let data = null;
  try { data = await fetchKishuRate(number); } catch (error) { console.error(error); }
  const machines = (Array.isArray(data) ? data : []).filter((m) => Array.isArray(m) && Array.isArray(m[1]) && m[1].length);
  if (!machines.length) return;
  const rowsOf = (m) => m[1].filter(Array.isArray).map(([date, diff, , units]) => {
    const d = Number(diff); const u = Number(units);
    return { date, diff: Number.isFinite(d) && u > 0 ? d / u : null, units: u }; // 1台1日あたりの平均差枚
  });
  const wrap = document.createElement('div');
  wrap.className = 'kishu-reverse-wrap';
  wrap.innerHTML = `<h3 class="data-sub">機種から過去の日を引く</h3>
    <label class="ward-pick"><span>機種</span><select class="kishu-reverse-select" aria-label="機種" style="max-width:100%;min-height:44px;font-size:16px">${
  machines.map((m, i) => `<option value="${i}">${escapeHtml(String(m[0] ?? NO_DATA))}</option>`).join('')}</select></label>
    <div class="kishu-reverse-body"></div>`;
  root.appendChild(wrap);
  const body = wrap.querySelector('.kishu-reverse-body');
  const select = wrap.querySelector('.kishu-reverse-select');
  const draw = () => renderKishuReverse(body, rowsOf(machines[Number(select.value)] || machines[0]));
  select.addEventListener('change', draw);
  draw();
}

// ---- 店へのリンク。店番号が無い店はリンクにしない ----
const storeLink = (store, numbers) => {
  if (!store) return '該当なし';
  const name = store.name == null || store.name === '' ? '該当なし' : escapeHtml(store.name); // 店名が欠けても空のリンク・空欄にしない
  return numbers[store.slug] ? `<a href="../${numbers[store.slug]}/">${name}</a>` : name;
};

// ---- 他の店との比較(直近180日。集計は store.js の loadRanking と同じ期間) ----
const COMPARE_DAYS = DEFAULT_SPAN;
export const compareCard = () => card('data', 'compare', '🏬 他の店との比較',
  '<button type="button" class="more-button" data-compare="recent">他の店と比較する</button><div class="compare-panel"></div>');

// 仕様書 A-7: 「180日」と書かず、表に出す店の実際の日数(最少〜最多)を書く
const actualDaysNote = (rows) => {
  const ds = rows.map((r) => Number(r.total_days)).filter((n) => Number.isFinite(n) && n > 0);
  if (!ds.length) return '日数は該当なし'; // 日数が取れないとき「直近180日」と書かない(仕様書 A-7・2026-12-15: 実際の日数だけ書く)
  const lo = Math.min(...ds); const hi = Math.max(...ds);
  return `${lo === hi ? `${lo}日分` : `${lo}〜${hi}日分`}`;
};

// ranking は平均差枚の高い順に並んでいる
// 勝率の欄。勝数と日数があれば、そこから出す(括弧の「n勝/n日」と必ず合う。win_rate の単位に左右されない)。
// 無ければ win_rate(%の数)を使い、それも無ければ「該当なし」。「undefined勝」「NaN%」は出さない
function winRateCell(r, prefix) {
  const wins = Number(r.win_days);
  const days = Number(r.total_days);
  const hasCount = r.win_days != null && r.win_days !== '' && r.total_days != null && r.total_days !== '' && Number.isFinite(wins) && Number.isFinite(days) && days > 0;
  if (hasCount) return `${prefix}${Math.round((100 * wins) / days)}%<small>(${wins}勝/${days}日)</small>`;
  if (r.win_rate == null || r.win_rate === '' || !Number.isFinite(Number(r.win_rate))) return '該当なし';
  return `${prefix}${Math.round(Number(r.win_rate))}%`;
}

// gaps: 店(slug)→gap.js の findGap の結果の Map(省略可。行に r.gap があればそれも使う)
export function recentCompareHtml(ranking, stores, numbers, selfSlug, sort, gaps = new Map()) {
  const bySlug = new Map(stores.map((s) => [s.slug, s]));
  const rows = withoutGap(ranking.filter((r) => r.slug !== selfSlug && bySlug.has(r.slug)), (r) => gaps.get(r.slug) || r.gap);
  if (sort === 'win') rows.sort((a, b) => byWinThenAvg({ ...a, avg: a.avg_diff }, { ...b, avg: b.avg_diff }));
  const sorts = [['win', '勝率順'], ['avg', '平均差枚順']]
    .map(([key, label]) => `<button type="button" data-sort="${key}" aria-pressed="${key === sort}">${label}<small class="sort-count"></small></button>`).join('');
  const items = rows.slice(0, 10).map((r, i) => {
    const store = bySlug.get(r.slug);
    const cells = [r.avg_diff_positive != null ? signedMai(r.avg_diff_positive) : '該当なし',
      // 値が欠けた日がある店の平均は偏るので出さない
      Number(r.sample_count) === Number(r.total_days) ? colored(r.avg_diff) : '該当なし', // 数と文字("5")の違いで平均が消えない
      winRateCell(r, '')]; // 見出しが「勝率」なので、セルに「勝率」を重ねない(会員向けの同じ特定日の表と同じ書き方)
    return `<li><div class="rank-row__name">${i + 1}. ${storeLink(store, numbers)}${store.ward ? ` <small>${escapeHtml(store.ward)}</small>` : ''}</div>
      ${table(['プラス日の平均', '平均差枚', '勝率'], [cells])}</li>`;
  }).join('');
  // 並び替えボタンの下に「(直近N日)」(表に出す店の日数のうち最多)。共通部品 sortBtnCount で入れる
  const chips = document.createElement('div');
  chips.innerHTML = sorts;
  const topDays = Math.max(0, ...rows.slice(0, 10).map((r) => Number(r.total_days)).filter(Number.isFinite));
  sortBtnCount(chips, { win: topDays, avg: topDays }, '日');
  return `<div class="chips chips--two">${chips.innerHTML}</div>
    ${items ? `<ul class="rank-rows">${items}</ul>` : '<p class="state">比較できる店はありません</p>'}
    <p class="data-note">${actualDaysNote(rows.slice(0, 10))}（各店の日数は勝率の「n日」）・${sort === 'win' ? '勝率が高い順' : '平均差枚が高い順'}（この店は除く）</p>`;
}

const NEAR_DAYS = 7;

// 周年日が前後7日の同じ県の店の、周年日の記録
async function nearAnniversaryRecords(store, stores) {
  if (!store.anniversary_date) return []; // 周年日が無い店は比較しない(落ちない)
  const [m, d] = store.anniversary_date.split('-').map(Number);
  if (!Number.isFinite(m) || !Number.isFinite(d)) return []; // 形が崩れた日付で Invalid Date・「NaN-NaN」を作らない
  const near = new Set(Array.from({ length: NEAR_DAYS * 2 + 1 }, (_, i) => toMMDD(new Date(2024, m - 1, d + i - NEAR_DAYS))));
  const groups = new Map();
  for (const s of stores) {
    if (s.slug === store.slug || !near.has(s.anniversary_date)) continue;
    groups.set(s.anniversary_date, [...(groups.get(s.anniversary_date) || []), s.slug]);
  }
  const year = new Date().getFullYear();
  const found = await Promise.all([...groups].map(([mmdd, slugs]) => {
    const dates = [];
    for (let y = year; y >= 2019; y--) {
      if (toMMDD(toDate(`${y}-${mmdd}`)) === mmdd) dates.push(`${y}-${mmdd}`);
    }
    return fetchDays(slugs, dates);
  }));
  return found.flat();
}

async function countSamePattern(store, pattern) {
  const rows = await fetchRanking('get_pattern_top3', {
    patterns: `{"${pattern}"}`, period_days: 365, top_n: 3, target_pref: store.pref,
  }, 'slug');
  return rows.length;
}

const MEMBER_ROWS = 10;
const compareList = (head, rows, numbers) => (rows.length
  ? `<ul class="rank-rows">${rows.map(({ store, cells }, i) => `<li><div class="rank-row__name">${i + 1}. ${storeLink(store, numbers)}</div>${
    table(head, [cells])}</li>`).join('')}</ul>`
  : '<p class="state">比較できるデータがありません</p>');

// 会員向け: 周年日が近い店を、直近6年の平均が高い順
async function memberAnniversaryHtml(store, stores, numbers) {
  const records = await nearAnniversaryRecords(store, stores);
  const bySlug = new Map(stores.map((s) => [s.slug, s]));
  const rows = [...new Set(records.map((r) => r.slug))].filter((slug) => bySlug.has(slug)).map((slug) => { // 店一覧に無い店は出さない(店名で落ちない)
    const recs = records.filter((r) => r.slug === slug).sort((a, b) => b.date.localeCompare(a.date));
    const avg = fullAverage(recs.slice(0, 6));
    return { store: bySlug.get(slug), avg, cells: [maiHtml(recs[0].avg_diff), maiHtml(avg)] };
  }).sort((a, b) => ((b.avg ?? -Infinity) === (a.avg ?? -Infinity) ? 0 : (b.avg ?? -Infinity) - (a.avg ?? -Infinity))); // 平均なし同士(-Infinity - -Infinity)が NaN にならない
  return `${compareList(['前回周年', '直近6年'], rows.slice(0, MEMBER_ROWS), numbers)}
    <p class="data-note">直近6年の平均差枚が高い順</p>`;
}

// 会員向け: 同じ特定日の店(過去365日)。RPC が返す順が平均差枚の高い順
async function memberSamePatternHtml(store, stores, label, numbers) {
  const bySlug = new Map(stores.map((s) => [s.slug, s]));
  const found = await fetchRanking('get_pattern_top3', {
    patterns: `{"${label}"}`, period_days: 365, top_n: MEMBER_ROWS + 1, target_pref: store.pref,
  }, 'slug,avg_diff,win_rate,total_days,win_days');
  const rows = found.filter((r) => r.slug !== store.slug && bySlug.has(r.slug)).slice(0, MEMBER_ROWS).map((r) => ({
    store: bySlug.get(r.slug),
    cells: [maiHtml(r.avg_diff), winRateCell(r, '')],
  }));
  return `${compareList(['平均差枚', '勝率'], rows, numbers)}<p class="data-note">過去365日・平均差枚が高い順</p>`;
}

// 会員でない人には店名も数字もダミー。何店あるかだけ実際の件数にする
export async function patternCompareHtml(store, stores, entry, numbers) {
  if (member) {
    return entry.anniv
      ? memberAnniversaryHtml(store, stores, numbers)
      : memberSamePatternHtml(store, stores, entry.label, numbers);
  }
  const count = Math.min(3, entry.anniv
    ? new Set((await nearAnniversaryRecords(store, stores)).map((r) => r.slug)).size
    : await countSamePattern(store, entry.label));
  if (!count) return '<p class="state">比較できるデータがありません</p>';
  const head = entry.anniv ? ['前回周年', '直近6年'] : ['平均差枚', '勝率'];
  // 伏せ字と単位(枚・%)を1かたまりにして、単位だけが次の行へ残らないようにする
  const nowrap = (html) => `<span style="white-space:nowrap">${html}</span>`;
  const cells = (entry.anniv ? [lockedMai(), lockedMai()] : [lockedMai(), locked('██', '%')]).map(nowrap);
  const item = `<li><div class="rank-row__name">${locked('●●●●店', '', '')}</div>${table(head, [cells])}</li>`;
  return `<ul class="rank-rows">${item.repeat(count)}</ul>${paywallBox('他店の名前と数字を見る', '有料限定')}`;
}

// ---- 近くの店 ----
const STATION_PREFIXES = /^(?:JR|東京メトロ|メトロ|地下鉄|都営|東急|京王|小田急|京浜急行|京急|京成|相鉄|つくばエクスプレス|ゆりかもめ)+/;

// アクセス欄(自由記述)から最寄り駅名を取り出す。取れなければ null
function extractStation(access) {
  if (!access) return null;
  const text = String(access).normalize('NFKC').replace(/[「」『』]/g, '');
  if (/駅から\d+駅/.test(text)) return null;
  const re = /([^\s、,。・「」『』【】()（）\[\]<>＜＞→➡/／]{1,16}?)駅/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    let name = m[1];
    const line = name.lastIndexOf('線');
    if (line >= 0) name = name.slice(line + 1);
    name = name.replace(STATION_PREFIXES, '')
      .replace(/^[^区]{1,4}区(?=.{2,})(?!役所)/, '')
      .replace(/^(?:の|は|を|から|より|で|に)+/, '');
    if (name.length >= 1 && name.length <= 8) return `${name}駅`;
  }
  return null;
}

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// located は座標がある全店。自店に座標が無ければ枠ごと出さない
export function nearbyCard(slug, located, numbers) {
  const self = located.find((s) => s.slug === slug);
  if (!self) return '';
  const rows = located.filter((s) => s.slug !== slug)
    .map((s) => ({ s, km: distanceKm(self, s) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, 5);
  if (!rows.length) return '';
  const items = rows.map(({ s, km }) => {
    const station = extractStation(s.access);
    return `<li><div>${storeLink(s, numbers)}${station ? `<small>最寄り: ${escapeHtml(station)}</small>` : ''}</div>
      <span>${kmText(km)}</span></li>`;
  }).join('');
  return card('data', 'nearby', '📍 近くの店', `<ul class="near-list">${items}</ul>`);
}
