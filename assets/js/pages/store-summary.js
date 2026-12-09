// 店ページの上部: 要約4タイルと小タブ。機種・末尾タブの中身(直近30日の優秀機種・末尾の回数)
import { isAnniversary, matchingPatterns } from '../events.js';
import { dayLabel, escapeHtml } from '../format.js';
import { paywallBox } from '../paywall.js';
import { avgHtml, card, dayValue, daysAgo, table, toDate, value } from './store-parts.js';

const TABS = [
  ['top', 'まとめ'], ['daily', '日別<span>データ</span>'], ['aim', '狙い目'], ['kishu', '機種'], ['daiban', '台番・<span>末尾</span>'], ['trend', '傾向'],
];

// 今日から先で最初の周年日か特定日
function nextTarget(store) {
  const today = new Date();
  for (let ahead = 0; ahead <= 400; ahead++) {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead);
    const label = isAnniversary(store, date) ? '周年' : matchingPatterns(store.event_days, date)[0];
    if (label) return { date, label, ahead };
  }
  return null;
}

// build_report.py の "☆機種名 ◯末尾4" を直近30日分数える。[[名前, 回数], …] の多い順
export function bestCounts(report, period = 30) {
  const since = period === Infinity ? '' : daysAgo(period);
  const machines = new Map();
  const tails = new Map();
  for (const [date, row] of Object.entries(report || {})) {
    if (date < since) continue;
    for (const item of (row[2] || '').split(/\s+(?=[☆◎◯○▲△])/).filter(Boolean)) {
      const name = item.slice(1);
      const counts = name.startsWith('末尾') ? tails : machines;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  const sorted = (counts) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  return { machines: sorted(machines), tails: sorted(tails) };
}

export function summaryTiles({ store, winRate, wins, total, weekday, tails }) {
  const tile = (key, tab, label, num, sub) => `<button type="button" class="tile" data-tile="${key}" data-tab="${tab}">
    <small>${label}</small><b>${num}</b><small>${sub || '&nbsp;'}</small></button>`;
  const next = nextTarget(store);
  const tail = tails[0];
  return `<div class="summary-tiles">
    ${next
    ? tile('next', 'aim', '次の狙い目', `${next.date.getMonth() + 1}/${next.date.getDate()}`,
      `${escapeHtml(next.label)}・${next.ahead ? `あと${next.ahead}日` : '今日'}`)
    : tile('next', 'aim', '次の狙い目', '-')}
    ${tile('rate', 'trend', '勝率（30日）', winRate == null ? '-' : `${winRate}%`, total ? `${wins}/${total}日` : '')}
    ${tile('weekday', 'aim', '狙い目の曜日', weekday ? weekday.label : '-',
    weekday ? `勝率${Math.round(weekday.st.rate * 100)}%（1年）` : '')}
    ${tile('tail', 'daiban', '強い末尾', tail ? escapeHtml(tail[0].replace('末尾', '')) : '-', tail ? `30日で${tail[1]}回` : '')}
  </div>`;
}

export const tabBar = () => `<div class="sub-tabs store-tabs" role="tablist">${TABS.map(([key, label], i) => `
  <button type="button" role="tab" data-tab="${key}" aria-selected="${i === 0}">${label}</button>`).join('')}</div>`;

export const panels = (contents) => TABS.map(([key], i) => `
  <div data-panel="${key}"${i ? ' hidden' : ''}>${contents[key]}</div>`).join('');

export function selectTab(box, key) {
  for (const button of box.querySelectorAll('[role="tab"]')) {
    button.setAttribute('aria-selected', String(button.dataset.tab === key));
  }
  for (const panel of box.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== key;
}

// タブの中の切り口。contents は [キー, 名前, 中身] で、中身がある先頭を最初に出す
export function cutTabs(contents, name = '') {
  const cuts = contents.filter(([, , html]) => html);
  return `<div class="sub-tabs store-tabs cuts${name && ` ${name}`}">${cuts.map(([key, label], i) => `
  <button type="button" data-cut="${key}" aria-selected="${i === 0}">${label}</button>`).join('')}</div>${cuts.map(([key, , html], i) => `
  <div data-cut-panel="${key}"${i ? ' hidden' : ''}>${html}</div>`).join('')}`;
}

// 切り替えは、押したボタンがあるタブの中だけ
export function selectCut(button) {
  const panel = button.closest('[data-panel]');
  const key = button.dataset.cut;
  for (const other of panel.querySelectorAll('[data-cut]')) {
    other.setAttribute('aria-selected', String(other.dataset.cut === key));
  }
  for (const body of panel.querySelectorAll('[data-cut-panel]')) body.hidden = body.dataset.cutPanel !== key;
}

// 全部の名前を期間ごとの回数で出す(30日の多い順、同じなら全期間の多い順)。どの期間も無料
const PERIODS = [30, 90, 180, 365, Infinity];

function periodTable(head, report, key) {
  const maps = PERIODS.map((n) => new Map(bestCounts(report, n)[key]));
  const last = PERIODS.length - 1;
  const at = (name, i) => maps[i].get(name) || 0;
  const names = [...maps[last].keys()].sort((a, b) => at(b, 0) - at(a, 0)
    || at(b, last) - at(a, last) || a.localeCompare(b, 'ja'));
  if (!names.length) return '<p class="state">データがありません</p>';
  const rows = names.map((name) => [...PERIODS.map((n, i) => `${at(name, i)}回`), escapeHtml(name)]);
  const heads = [...PERIODS.map((n) => (n === Infinity ? '全期間' : `${n}日`)), head];
  return table(heads, rows.slice(0, 10)) + (rows.length > 10
    ? `<details><summary class="more-button">残り${rows.length - 10}件を見る</summary>${table(heads, rows.slice(10))}</details>` : '');
}

export const machineCard = (report) => card('data', 'best-machines', '🎰 優秀機種に入った回数',
  periodTable('機種', report, 'machines'));
export const tailCard = (report) => card('data', 'best-tails', '🔢 強い末尾に入った回数',
  periodTable('末尾', report, 'tails') + paywallBox('台番ごとの成績を見る'));

// まとめタブ: その店の要点だけ。日ごとの表は「日別データ」、他店との横断は傾向タブの比較へ
export function summaryCard({ days, entries, report }) {
  const rows = days.filter((r) => r.date >= daysAgo(30));
  const rate = (recs) => `${Math.round((100 * recs.filter((r) => value(r) > 0).length) / recs.length)}%<small>（${recs.filter((r) => value(r) > 0).length}/${recs.length}）</small>`;
  const week = days.filter((r) => r.date >= daysAgo(7));
  const recent = rows.length
    ? `<h3 class="data-sub">直近30日</h3>${table(['平均差枚', '勝率', '直近7日'],
      [[avgHtml(rows), rate(rows), week.length ? avgHtml(week) : '-']])}` : '';
  // 周年日・特定日は無料の範囲(周年1年、特定日3回)だけ
  const events = entries.filter((e) => e.recs.length).slice(0, 4).map((e) => {
    const free = e.recs.slice(0, e.anniv ? 1 : 3);
    return [`<b>${escapeHtml(e.label)}</b>`, rate(free), avgHtml(free)];
  });
  const eventTable = events.length
    ? `<h3 class="data-sub">周年日・特定日</h3>${table(['', '勝率', '平均差枚'], events)}` : '';
  const latest = days.slice(0, 5).map((r) => [dayLabel(toDate(r.date)), dayValue(r), escapeHtml((report?.[r.date]?.[2] || '').replace(/\s+/g, ' '))]);
  const latestTable = `<h3 class="data-sub">最近の日</h3>${table(['日付', '平均差枚', '優秀機種・末尾'], latest)}`;
  const best = bestCounts(report);
  const top = (list) => (list.slice(0, 3).map(([name, n]) => `${escapeHtml(name)}（${n}）`).join('、') || '-');
  const bestTable = table(['', '直近30日の優秀回数'], [['強い機種', top(best.machines)], ['強い末尾', top(best.tails)]]);
  const links = `<div class="chips chips--two"><button type="button" data-tab="daily">日別データ</button>
    <button type="button" data-tab="trend">傾向・比較</button></div>`;
  return card('data', 'summary', '📌 この店のまとめ', recent + eventTable + latestTable + bestTable + links);
}
