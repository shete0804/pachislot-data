// 店ページの出玉データ。数字はページに埋め込まず、開くたびに Supabase から読む。
// 集計と有料の範囲は classic.html の店舗詳細(会員でない人の表示)と同じ。
// 会員には日別データから出せる有料の数字を出し、それ以外の有料の所はダミー値をぼかして出す。
import {
  fetchMemberKishu, fetchMemberReport, fetchStores, fetchStoreNumbers, fetchStore, fetchStoreDays, fetchAnniversaryValues, fetchLocatedStores, fetchRanking,
} from '../api.js';
import { member } from '../auth.js';
import { favoriteButton } from '../favorites.js';
import { fullAverage, maiHtml } from '../components.js';
import { matchingPatterns } from '../events.js';
import { escapeHtml, signedMai, dayLabel } from '../format.js';
import {
  average, card, colored, daysAgo, dayValue, eventPatterns, hiddenValue, locked, lockedMai, memberAvg, round1, table, toDate, upsell, value,
} from './store-parts.js';
import {
  bestWeekday, bindHistory, calendarCard, compareCard, fetchReport, historyCard, nearbyCard, patternCompareHtml, recentCompareHtml, scatterCard, withMemberReport, yearCard,
} from './store-more.js';
import {
  bestCounts, machineCard, panels, selectTab, selectCut, summaryTiles, tabBar, tailCard, trendCuts,
} from './store-summary.js';
import { trendCard } from './store-trend.js';
import { distCard, fetchDist } from './store-dist.js';
import {
  fetchAnnivCount, fetchKishuMonth, fetchKishuRate, fetchKishuTop, kishuDayCard, kishuMonthCard, kishuRateCard,
} from './store-kishu.js';
import { lockedUnitTotalCard } from './store-units-total.js';
import { lockedTailMatrixCard } from './store-tail-matrix.js';
import { lockedAnnivCard } from './store-anniv.js';

const RECENT_DAYS = 30;
const TREND_DAYS = 7;
const COUNT_OPTIONS = [3, 6, 12, 24, 50];

function plusAvg(recs) {
  const pos = recs.map(value).filter((v) => v > 0);
  return pos.length ? signedMai(round1(average(pos))) : '-';
}

// 勝率: プラスの日 ÷ 日数(非公開の日はマイナスなので、会員でなくても同じ値になる)
function winRate(recs, unit) {
  if (!recs.length) return '-';
  const wins = recs.filter((r) => r.avg_diff > 0).length;
  return `${Math.round((100 * wins) / recs.length)}%<small>（${recs.length}${unit}）</small>`;
}

function recentCard(days) {
  const rows = days.filter((r) => r.date >= daysAgo(RECENT_DAYS));
  if (!rows.length) return card('data', 'recent', '📊 直近30日', '<p class="state">直近30日のデータがありません</p>');
  const wins = rows.filter((r) => value(r) > 0).length;
  const short = rows.filter((r) => r.date >= daysAgo(TREND_DAYS));
  const known = short.filter((r) => value(r) != null).length;
  const summary = table(['平均差枚', 'プラス日の平均', '勝率'], [
    [memberAvg(rows), member ? plusAvg(rows) : lockedMai(), `${Math.round((wins / rows.length) * 100)}%<small>（${wins}/${rows.length}日）</small>`],
  ]);
  const trend = short.length ? `<p class="data-note">直近7日平均 ${memberAvg(short)}（${known}日分）</p>` : '';
  const daily = `<h3 class="data-sub">日別（新しい順）</h3>${table(['日付', '平均差枚'],
    rows.map((r) => [dayLabel(toDate(r.date)), dayValue(r)]))}`;
  return card('data', 'recent', '📊 直近30日', summary + trend + upsell('平均差枚を見る') + daily);
}

// 県の店の直近30日を日数で重みをつけて合算する。金額の列は読まない
// storeRate は直近30日の表と同じ、自店の日別から出した勝率
function prefCard(pref, slug, stores, ranking, storeRate, recent) {
  const inPref = new Set(stores.map((s) => s.slug));
  const rows = ranking.filter((r) => inPref.has(r.slug));
  const sum = (key) => rows.reduce((s, r) => s + (r[key] || 0), 0);
  const total = sum('total_days');
  const self = rows.find((r) => r.slug === slug);
  // classic.html と同じく、直近30日の日が無い店には比較を出さない
  if (!total || storeRate == null) return '';
  const prefRate = Math.round((sum('win_days') / total) * 100);
  const name = pref.replace(/[都府県]$/, '');
  const d = storeRate - prefRate;
  const cls = d >= 0 ? 'plus' : 'minus';
  const rate = ['勝率', `<b class="${cls}">${storeRate}%</b>`, `${prefRate}%`, `<span class="${cls}">${d >= 0 ? '+' : ''}${d}pt</span>`];
  const hidden = () => locked('+██', '枚', '');
  let avg = self && self.sample_count > 0
    ? ['平均差枚', hidden(), hidden(), hidden()]
    : ['平均差枚', '-', sum('sample_count') ? hidden() : '-', '-'];
  if (member) {
    // 県平均は値のある日の数で重みをつける。自店は値がそろっているときだけ
    const samples = sum('sample_count');
    const prefAvg = samples ? round1(rows.reduce((s, r) => s + (r.avg_diff || 0) * (r.sample_count || 0), 0) / samples) : null;
    const selfAvg = fullAverage(recent);
    avg = ['平均差枚', maiHtml(selfAvg), maiHtml(prefAvg),
      maiHtml(selfAvg == null || prefAvg == null ? null : round1(selfAvg - prefAvg))];
  }
  return card('data', 'pref-compare',`⚖️ ${escapeHtml(name)}平均との比較`,
    `${table(['', 'この店', `${escapeHtml(name)}平均`, '差'], [rate, avg])}
     <p class="data-note">直近30日・${rows.length}店${total}日分の平均</p>`);
}

// 周年日・特定日1つ分。recs は新しい順
function patternCard(entry, count) {
  const { label, recs, anniv, id } = entry;
  const unit = anniv ? '年' : '回';
  const free = anniv ? 1 : 3;
  const shown = recs.slice(0, count);
  const freeRecs = recs.slice(0, free);
  const summary = table(['', 'プラス日の平均', '平均差枚', '勝率'], [
    [`直近${freeRecs.length}${unit}`, plusAvg(freeRecs), memberAvg(freeRecs), winRate(freeRecs, unit)],
    [`直近${shown.length}${unit}`, anniv && !member ? lockedMai() : plusAvg(shown), memberAvg(shown), winRate(shown, unit)],
  ]);
  const thisYear = new Date().getFullYear();
  const list = shown.map((r, i) => {
    const date = toDate(r.date);
    const ago = thisYear - date.getFullYear();
    const when = !anniv ? `${date.getMonth() + 1}/${date.getDate()}` : ago <= 0 ? '今年' : ago === 1 ? '前年' : `${ago}年前`;
    const negative = r.avg_diff == null || r.avg_diff < 0;
    const text = member || i < free ? dayValue(r)
      : negative ? hiddenValue() : locked('+██', '枚');
    return `<li><span>${when}</span> ${text}</li>`;
  }).join('');
  const select = `<select class="count-select" data-id="${id}" aria-label="${escapeHtml(label)}の回数">${COUNT_OPTIONS
    .map((n) => `<option value="${n}"${n === count ? ' selected' : ''}>直近${n}回分</option>`).join('')}</select>`;
  const compare = `<button type="button" class="more-button" data-compare="${id}">${anniv
    ? '周年日が近い(前後7日)ホールと比較する' : `他の同じ${escapeHtml(label)}の店と比較する`}</button><div class="compare-panel"></div>`;
  return card(anniv ? 'anniv' : 'event', `pattern-${id}`,
    `${anniv ? '🎉' : '📌'} ${escapeHtml(label)} ${select}`,
    `${summary}<ul class="day-chips">${list}</ul>${recs.length > free ? upsell('過去の差枚と平均差枚を見る') : ''}${compare}`);
}

// 周年日を先頭に、特定日は差枚の平均が高い順(classic.html と同じ並び)
function patternEntries(store, days, annivValues) {
  const byDate = new Map(annivValues.map((r) => [r.date, r]));
  const all = days.map((r) => byDate.get(r.date) || r);
  const score = (e) => {
    const values = e.recs.map(value).filter((v) => v != null);
    return values.length ? average(values) : -Infinity;
  };
  const entries = eventPatterns(store)
    .map((p) => ({ label: p, recs: all.filter((r) => matchingPatterns(p, toDate(r.date)).length) }))
    .filter((e) => e.recs.length)
    .sort((a, b) => score(b) - score(a));
  if (store.anniversary_date) {
    const [m, d] = store.anniversary_date.split('-').map(Number);
    const recs = all.filter((r) => r.date.slice(5) === store.anniversary_date);
    if (recs.length) entries.unshift({ label: `周年日(${m}/${d})の履歴`, recs, anniv: true });
  }
  return entries.map((e, id) => ({ ...e, id }));
}

// 近くの店は読めなくてもほかの表に影響しないので、失敗したら枠を出さない
async function showNearby(box, slug, numbers) {
  try {
    box.insertAdjacentHTML('beforeend', nearbyCard(slug, await fetchLocatedStores(), numbers));
  } catch (error) {
    console.error(error);
  }
}

// ボタンの下の枠に中身を出す。もう一度押すと閉じる
async function togglePanel(button, build) {
  const panel = button.nextElementSibling;
  if (panel.dataset.open === '1') {
    panel.dataset.open = '0';
    panel.innerHTML = '';
    return;
  }
  panel.dataset.open = '1';
  panel.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    const html = await build();
    if (panel.dataset.open === '1') panel.innerHTML = html;
  } catch (error) {
    console.error(error);
    panel.dataset.open = '0';
    panel.innerHTML = '<p class="state">読み込みに失敗しました。もう一度押してください</p>';
  }
}

async function load(box) {
  box.innerHTML = '<p class="state">出玉データを読み込み中…</p>';
  const number = Number(location.pathname.match(/\/s\/(\d+)\//)?.[1]);
  const numbers = await fetchStoreNumbers();
  const slug = Object.keys(numbers).find((s) => numbers[s] === number);
  const store = slug && (await fetchStore(slug));
  if (!store) {
    box.innerHTML = '';
    return;
  }
  // 再読み込みで2つ付かないようにする
  if (!app.querySelector('.fav-button')) app.querySelector('.page-title').after(favoriteButton(slug, '../../my/'));
  // 県の直近30日の集計。県平均と他店との比較で使う。失敗したら次に読み直す
  let rankingRequest;
  const loadRanking = () => {
    // avg_diff は差枚順の並べ替えにだけ使い、画面には出さない。同じ値の店は classic.html と同じ順(店の順)
    rankingRequest ||= fetchRanking('get_overall_ranking', { period_days: RECENT_DAYS, target_pref: store.pref, order: 'slug' },
      'slug,sample_count,total_days,win_days,win_rate,avg_diff,avg_diff_positive')
      .then((rows) => rows.sort((a, b) => b.avg_diff - a.avg_diff))
      .catch((error) => {
      rankingRequest = null;
      throw error;
    });
    return rankingRequest;
  };
  let hasOlder = false;
  const [days, annivValues, stores, ranking, report, dist, kishuTop, kishuMonth, kishuRate, annivCount, full] = await Promise.all([
    fetchStoreDays(slug),
    store.anniversary_date ? fetchAnniversaryValues(slug) : [],
    store.pref ? fetchStores(store.pref) : [],
    // 県平均が読めなくても、ほかの表は出す
    loadRanking().catch(() => []),
    Promise.all([fetchReport(number), fetchMemberReport(number)]).then(([free, older]) => {
      hasOlder = Boolean(older);
      return withMemberReport(free, older);
    }),
    fetchDist(number),
    fetchKishuTop(number),
    fetchKishuMonth(number),
    fetchKishuRate(number),
    fetchAnnivCount(number),
    fetchMemberKishu(number),
  ]);
  if (!days.length) {
    // データが無い店は、店舗情報を上のままにする
    app.insertBefore(box, bottom());
    box.innerHTML = '<p class="state">この店の出玉データはまだありません</p>';
    await showNearby(box, slug, numbers);
    return;
  }
  const recent = days.filter((r) => r.date >= daysAgo(RECENT_DAYS));
  const wins = recent.filter((r) => value(r) > 0).length;
  const storeRate = recent.length ? Math.round((wins / recent.length) * 100) : null;
  const best = bestCounts(report);
  const entries = patternEntries(store, days, annivValues);
  let weeksBack = 0;
  let kishuCond;
  let kishuPeriod;
  let rateMachine = 0;
  let ratePeriod;

  // 店舗情報と周年日のカード(ページに書いてある分)は、まとめタブの表の下へ移す
  const infoCards = [...app.querySelectorAll(':scope > .card[data-card]')];
  box.innerHTML = summaryTiles({
    store, winRate: storeRate, wins, total: recent.length, weekday: bestWeekday(days), tails: best.tails,
  }) + tabBar() + panels({
    top: `${historyCard(store, days[0].date)}<div class="info-grid"></div>`,
    // 周年×機種・末尾の枠は、周年日の履歴のすぐ下(履歴が無い店は先頭の次)
    aim: yearCard(days) + [
      ...entries.filter((e) => e.anniv).map((e) => patternCard(e, 6)),
      lockedAnnivCard(annivCount),
      ...entries.filter((e) => !e.anniv).map((e) => patternCard(e, 12)),
    ].join(''),
    kishu: kishuDayCard(kishuTop, undefined, undefined, full) + kishuMonthCard(kishuMonth, full)
      + kishuRateCard(kishuRate, undefined, undefined, full) + machineCard(best.machines, hasOlder ? report : null),
    daiban: tailCard(best.tails) + lockedTailMatrixCard() + lockedUnitTotalCard(),
    trend: trendCuts([
      ['calendar', 'カレンダー', calendarCard(days, weeksBack)],
      ['daily', '日別', recentCard(days)],
      ['dates', '日付・<span>曜日</span>', trendCard(days)],
      ['dist', '分布', distCard(dist, undefined, full) + scatterCard(days)],
      ['compare', '比較', prefCard(store.pref || '', slug, stores, ranking, storeRate, recent)
        + (recent.length ? compareCard() : '')],
    ]),
  });
  box.querySelector('.info-grid').append(...infoCards);
  bindHistory(box.querySelector('#history'), days, number, report);

  const compareRecent = async (sort) => recentCompareHtml(await loadRanking(), stores, numbers, slug, sort);
  box.onclick = async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { tab, weeks, compare, sort, period, dist: distPeriod, kishuCond: cond, kishuPeriod: span } = button.dataset;
    const { rateMachine: machine, ratePeriod: rateSpan, cut } = button.dataset;
    if (tab) {
      selectTab(box, tab);
    } else if (cut) {
      selectCut(box, cut);
    } else if (machine || rateSpan) {
      rateMachine = machine ? Number(machine) : rateMachine;
      ratePeriod = rateSpan ? Number(rateSpan) : ratePeriod;
      box.querySelector('#kishu-rate').outerHTML = kishuRateCard(kishuRate, rateMachine, ratePeriod, full);
    } else if (cond || span) {
      kishuCond = cond || kishuCond;
      kishuPeriod = span ? Number(span) : kishuPeriod;
      box.querySelector('#kishu-days').outerHTML = kishuDayCard(kishuTop, kishuCond, kishuPeriod, full);
    } else if (period) {
      box.querySelector('#trend-dates').outerHTML = trendCard(days, Number(period));
    } else if (distPeriod) {
      box.querySelector('#diff-dist').outerHTML = distCard(dist, Number(distPeriod), full);
    } else if (weeks) {
      weeksBack = Math.max(0, weeksBack + Number(weeks));
      box.querySelector('#five-weeks').outerHTML = calendarCard(days, weeksBack);
    } else if (compare === 'recent') {
      await togglePanel(button, () => compareRecent('win'));
    } else if (compare) {
      await togglePanel(button, () => patternCompareHtml(store, stores, entries[Number(compare)], numbers));
    } else if (sort) {
      // 並べ替えが出ている時点で集計は読み込み済み
      button.closest('.compare-panel').innerHTML = await compareRecent(sort);
    }
  };
  box.onchange = (event) => {
    if (event.target.matches('.rate-select')) {
      rateMachine = Number(event.target.value);
      box.querySelector('#kishu-rate').outerHTML = kishuRateCard(kishuRate, rateMachine, ratePeriod, full);
      return;
    }
    const select = event.target.closest('.count-select');
    if (!select) return;
    const entry = entries[Number(select.dataset.id)];
    box.querySelector(`#pattern-${entry.id}`).outerHTML = patternCard(entry, Number(select.value));
  };
  await showNearby(box.querySelector('[data-panel="top"]'), slug, numbers);
}

const box = document.createElement('div');
box.id = 'store-data';
// 店名のすぐ下に入れる
const app = document.getElementById('app');
// 公開版には「これまでの画面」へのリンクが足されるので、末尾に置くときはその上
const bottom = () => app.querySelector('.classic-link')?.parentElement ?? null;
app.querySelector('.page-title').after(box);

async function start() {
  try {
    await load(box);
  } catch (error) {
    console.error(error);
    box.innerHTML = '<p class="state">出玉データを読み込めませんでした</p><button type="button" class="more-button" id="retry">再読み込み</button>';
    box.querySelector('#retry').addEventListener('click', start);
  }
}
start();
