// 店ページの上部: 要約4タイルと小タブ。機種・末尾タブの中身(直近30日の優秀機種・末尾の回数)
import { isAnniversary, matchingPatterns } from '../events.js';
import { escapeHtml } from '../format.js';
import { paywallBox } from '../paywall.js';
import { card, daysAgo, table } from './store-parts.js';

const TABS = [
  ['top', 'まとめ'], ['aim', '狙い目'], ['kishu', '機種'], ['daiban', '台番・<span>末尾</span>'], ['trend', '傾向'],
];
const TOP_COUNT = 3;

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
  const since = daysAgo(period);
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

// 傾向タブの切り口。contents は [キー, 名前, 中身] で、先頭を最初に出す
export const trendCuts = (contents) => `<div class="sub-tabs store-tabs trend-cuts">${contents.map(([key, label], i) => `
  <button type="button" data-cut="${key}" aria-selected="${i === 0}">${label}</button>`).join('')}</div>${contents.map(([key, , html], i) => `
  <div data-cut-panel="${key}"${i ? ' hidden' : ''}>${html}</div>`).join('')}`;

export function selectCut(box, key) {
  for (const button of box.querySelectorAll('[data-cut]')) {
    button.setAttribute('aria-selected', String(button.dataset.cut === key));
  }
  for (const panel of box.querySelectorAll('[data-cut-panel]')) panel.hidden = panel.dataset.cutPanel !== key;
}

// 会員は全部の名前を、期間ごとの回数で出す(30日の多い順、同じなら長い期間の多い順)
const PERIODS = [30, 90, 180, 365];

function periodTable(head, report, key) {
  const maps = PERIODS.map((n) => new Map(bestCounts(report, n)[key]));
  const at = (name, i) => maps[i].get(name) || 0;
  const names = [...maps[PERIODS.length - 1].keys()].sort((a, b) => at(b, 0) - at(a, 0)
    || at(b, PERIODS.length - 1) - at(a, PERIODS.length - 1) || a.localeCompare(b, 'ja'));
  if (!names.length) return '<p class="state">データがありません</p>';
  const rows = names.map((name) => [...PERIODS.map((n, i) => `${at(name, i)}回`), escapeHtml(name)]);
  const heads = [...PERIODS.map((n) => `${n}日`), head];
  return table(heads, rows.slice(0, 10)) + (rows.length > 10
    ? `<details><summary class="more-button">残り${rows.length - 10}件を見る</summary>${table(heads, rows.slice(10))}</details>` : '');
}

// full は会員向けの全期間の文を足した日別レポート(会員で置き場が読めたときだけ)
function countCard(id, title, head, counts, more, full, key) {
  if (full) return card('data', id, title, periodTable(head, full, key));
  const body = counts.length
    ? table([head, '回数'], counts.slice(0, TOP_COUNT).map(([name, n]) => [escapeHtml(name), `${n}回`]))
    : '<p class="state">直近30日のデータがありません</p>';
  return card('data', id, title, body + paywallBox(more));
}

export const machineCard = (counts, full) => countCard('best-machines', `🎰 優秀機種に入った回数${full ? '' : '（30日）'}`, '機種', counts,
  'すべての機種と長い期間を見る', full, 'machines');
export const tailCard = (counts) => countCard('best-tails', '🔢 強い末尾に入った回数（30日）', '末尾', counts,
  '台番ごとの成績を見る');
