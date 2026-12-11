// 店ページの上部: 要約4タイルと小タブ。まとめの数字は基本直近180日(タブで切り替え)。
// 強い機種・末尾の回数も期間(span)に合わせ「◯回中◯回」と分母つきで出す
import { isAnniversary, matchingPatterns } from '../events.js';
import { escapeHtml, gradeBadge } from '../format.js';
import { paywallBox } from '../paywall.js';
import { tier } from '../tier.js';
import {
  avgHtml, card, daysAgo, plusOf, sinceOf, spanLabel, spanName, spanTabs, table, value,
} from './store-parts.js';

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

// build_report.py の "☆機種名 ◯末尾4" を期間(日数。'all'・Infinity は全期間)ぶん数える。[[名前, 回数], …] の多い順。days は期間内の記録日数(分母)
export function bestCounts(report, period = 30) {
  const since = period === Infinity || period === 'all' ? '' : daysAgo(period);
  const machines = new Map();
  const tails = new Map();
  let days = 0;
  for (const [date, row] of Object.entries(report || {})) {
    if (date < since) continue;
    days++;
    for (const item of (row[2] || '').split(/\s+(?=[☆◎◯○▲△])/).filter(Boolean)) {
      const name = item.slice(1);
      const counts = name.startsWith('末尾') ? tails : machines;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  const sorted = (counts) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  return { machines: sorted(machines), tails: sorted(tails), days };
}

// 強い末尾のランク: 日数に対して出た割合で決める(S 10%以上・A 6%以上・B 4%以上)。2026-12-10
const tailGrade = (n, days) => { const p = n / days * 100; return p >= 10 ? 'S' : p >= 6 ? 'A' : p >= 4 ? 'B' : ''; };

export function summaryTiles({ store, winRate, wins, total, weekday, tails, tailDays, span, grades = {} }) {
  const tile = (key, tab, label, num, sub) => `<button type="button" class="tile" data-tile="${key}" data-tab="${tab}">
    <small>${label}</small><b>${num}</b><small>${sub || '&nbsp;'}</small></button>`;
  const next = nextTarget(store);
  // 強い末尾は、偶然では起きにくい日数(偶然の確率1%未満)に入った時だけ出す。末尾が偶然に入る割合は約1.1%(全店の実測)。
  // 30日→3日、90日→5日、180日→7日(約4%)。それ以外は日数の4%(切り上げ)。
  const TAIL_MIN = { 30: 3, 90: 5, 180: 7 };
  const minTail = TAIL_MIN[span] ?? Math.ceil(0.04 * (tailDays || 0));
const tail = tails[0] && tailDays && tails[0][1] >= minTail ? tails[0] : null;
  return `<div class="summary-tiles">
    ${next
    ? tile('next', 'aim', '次の狙い目', `${next.date.getMonth() + 1}/${next.date.getDate()}(${'日月火水木金土'[next.date.getDay()]})`,
      `${escapeHtml(next.label)}${gradeBadge(grades[next.label])}`)
    : tile('next', 'aim', '次の狙い目', '-')}
    ${tile('rate', 'trend', `勝率（${spanName(span)}）`, winRate == null ? '-' : `${winRate}%`, total ? `<small>（${total}回中${wins}回プラス）</small>` : '')}
    ${tile('weekday', 'aim', `狙い目の曜日（${spanName(span)}）`, weekday ? weekday.label : '-',
    weekday ? `勝率${Math.round(weekday.st.rate * 100)}%<small>（${weekday.st.total_days}回中${weekday.st.win_days}回プラス）</small>` : '')}
    ${tile('tail', 'daiban', `強い末尾（${spanName(span)}）`, tail ? escapeHtml(tail[0].replace('末尾', '')) : '-', tail && tailDays ? `${gradeBadge(tailGrade(tail[1], tailDays))}<small>${Math.round(tail[1] / tailDays * 100)}%（${tailDays}回中${tail[1]}回）</small>` : '<small>台番・末尾を見る →</small>')}
  </div>`;
}

export const tabBar = () => tier('kind', '種類', `<div class="sub-tabs store-tabs" role="tablist">${TABS.map(([key, label], i) => `
  <button type="button" role="tab" data-tab="${key}" aria-selected="${i === 0}">${label}</button>`).join('')}</div>`);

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
  return `${tier('cond', '切り口', `<div class="sub-tabs store-tabs cuts${name && ` ${name}`}">${cuts.map(([key, label], i) => `
  <button type="button" data-cut="${key}" aria-selected="${i === 0}">${label}</button>`).join('')}</div>`)}${cuts.map(([key, , html], i) => `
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

function periodTable(head, report, key, rankOf) {
  const maps = PERIODS.map((n) => new Map(bestCounts(report, n)[key]));
  const last = PERIODS.length - 1;
  const at = (name, i) => maps[i].get(name) || 0;
  const names = [...maps[last].keys()].sort((a, b) => at(b, 0) - at(a, 0)
    || at(b, last) - at(a, last) || a.localeCompare(b, 'ja'));
  if (!names.length) return '<p class="state">データがありません</p>';
  const rows = names.map((name) => [...PERIODS.map((n, i) => `${at(name, i)}回`), escapeHtml(name)]);
  const heads = [...PERIODS.map((n) => (n === Infinity ? '全期間' : `${n}日`)), head];
  if (rankOf) {
    // 180日の割合で、ランク(S〜B)・基準未満・データなし を出す
    const base = bestCounts(report, 180);
    rows.forEach((row, i) => row.splice(row.length - 1, 0, rankOf(maps[2].get(names[i]) || 0, base.days)));
    heads.splice(heads.length - 1, 0, 'ランク(180日)');
  }
  return table(heads, rows.slice(0, 10)) + (rows.length > 10
    ? `<details><summary class="more-button">残り${rows.length - 10}件を見る</summary>${table(heads, rows.slice(10))}</details>` : '');
}

export const machineCard = (report) => card('data', 'best-machines', '🎰 優秀機種に入った回数',
  periodTable('機種', report, 'machines'));
// 末尾のランク(180日の割合)。S 10%以上・A 6%以上・B 4%以上。4%未満は『基準未満』、3日未満は『データなし』(2026-12-10)
const tailRankCell = (n, days) => (days < 3 ? 'データなし' : (() => { const p = n / days * 100; return p >= 10 ? 'S' : p >= 6 ? 'A' : p >= 4 ? 'B' : '基準未満'; })());
export const tailCard = (report) => card('data', 'best-tails', '🔢 強い末尾に入った回数',
  periodTable('末尾', report, 'tails', tailRankCell)
  + '<div class="chips chips--two"><button type="button" data-tab="aim">周年日・特定日の狙い目を見る →</button></div>'
  + paywallBox('台番ごとの成績を見る'));

// まとめタブ: その店の要点だけ。成績は「勝率・平均・合計」の同じ書き方でそろえる(具体的な日付は狙い目タブ)
// 期間は span(基本180日)。勝ち負けの回数は欠けた日(マイナスで実数が取れていない日)も数えるが、平均・合計は全日そろった時だけ出す
export function summaryCard({ days, entries, report, span }) {
  const stat = (recs) => {
    const values = recs.map(value);
    const wins = values.filter((v) => v > 0).length;
    const sum = values.reduce((x, y) => x + y, 0);
    const man = Math.round(sum / 1000) / 10;
    const known = !values.includes(null);
    return `${plusOf(wins, recs.length)}<br>平均${known ? avgHtml(recs) : 'データなし'}　合計${known
      ? `<span class="${sum >= 0 ? 'plus' : 'minus'}">${Math.abs(sum) < 10000 ? `${sum > 0 ? '+' : ''}${Math.round(sum)}枚` : `${man > 0 ? '+' : ''}${man}万枚`}</span>` : 'データなし'}`;
  };
  const since = sinceOf(span);
  const rows = days.filter((r) => r.date >= since);
  const list = [];
  if (rows.length) list.push([`📅 ${spanLabel(span)}`, stat(rows)]);
  // 特定日は期間内の全回。周年日は無料の範囲(直近1回)だけ
  const events = entries
    .map((e) => ({ e, recs: e.anniv ? e.recs.slice(0, 1) : e.recs.filter((r) => r.date >= since) }))
    .filter((x) => x.recs.length).slice(0, 4);
  for (const { e, recs } of events) list.push([e.anniv ? '🎉 周年日' : `📌 ${escapeHtml(e.label)}`, stat(recs)]);
  const best = bestCounts(report, span);
  const top = (items) => (items.slice(0, 3).map(([name, n]) => `${escapeHtml(name)}<small>${Math.round(n / best.days * 100)}%（${best.days}回中${n}回）</small>`).join('<br>') || '-');
  // 末尾はランク表記(S〜B・基準未満・データなし)で出す(2026-12-10 ユーザー指摘)
  const tailTop = (items) => (items.slice(0, 3).map(([name, n]) => `${escapeHtml(name)} ${tailGrade(n, best.days) ? gradeBadge(tailGrade(n, best.days), '') : `<small>${tailRankCell(n, best.days)}</small>`}<small>${Math.round(n / best.days * 100)}%（${best.days}回中${n}回）</small>`).join('<br>') || '-');
  list.push(['🎰 強い機種', top(best.machines)], ['🔢 強い末尾', tailTop(best.tails)]);
  const body = `<table class="info-table sum-list"><tbody>${list.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
  const links = `<div class="chips chips--two"><button type="button" data-tab="daily">日ごとの表を見る</button>
    <button type="button" data-tab="trend">傾向・比較</button></div>`;
  return card('data', 'summary', `📌 この店のまとめ（${spanLabel(span)}）`, spanTabs(span) + body + links);
}
