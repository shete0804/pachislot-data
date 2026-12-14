// 店ページの上部: 要約4タイルと小タブ。まとめの数字は基本直近180日(タブで切り替え)。
// 強い機種・末尾の回数も期間(span)に合わせ「n%(n勝/n日)」の形で分母つきで出す
import { isAnniversary, matchingPatterns } from '../events.js';
import { escapeHtml, gradeBadge } from '../format.js';
import { member } from '../auth.js';
import { mask, paywallBox } from '../paywall.js';
import { tier } from '../tier.js';
import {
  avgHtml, card, daysAgo, spanName, table, value,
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
export function bestCounts(report, period = 180) {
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

// 次の狙い目の書き方(タイルとまとめで共通)。0日後は『今日』、未会員の鍵のダミーは同じ形の『あと██日』
const aheadText = (ahead) => (ahead === 0 ? '今日' : `あと${ahead}日`);
const LOCKED_AHEAD = `あと${mask('██')}日`;

export function summaryTiles({ store, winRate, wins, total, weekday, tails, tailDays, span, grades = {} }) {
  const tile = (key, tab, label, num, sub) => `<button type="button" class="tile" data-tile="${key}" data-tab="${tab}">
    <small>${label}</small><b>${num}</b><small>${sub || '&nbsp;'}</small></button>`;
  const next = nextTarget(store);
  // 仕様書 A-7: 見出しの期間は実際の日数。選んだ期間より少なければ「N日分」と書く(例: 180日 → 4日分)
  const spanText = (actual) => (Number.isFinite(span) && actual > 0 && actual < span
    ? `${actual}日分` : spanName(span));
  // 強い末尾は、偶然では起きにくい日数(偶然の確率1%未満)に入った時だけ出す。末尾が偶然に入る割合は約1.1%(全店の実測)。
  // 30日→3日、90日→5日、180日→7日(約4%)。それ以外は日数の4%(切り上げ)。
  const TAIL_MIN = { 30: 3, 90: 5, 180: 7 };
  const minTail = TAIL_MIN[span] ?? Math.ceil(0.04 * (tailDays || 0));
  const tail = tails[0] && tailDays && tails[0][1] >= minTail ? tails[0] : null;
  // 次の狙い目の日付は有料(T123)。未会員は既存の鍵(黄色枠・ダミー値)。鍵は <a> なのでボタンの tile は使わない
  const lockedNext = `<div class="tile" data-tile="next"><small>次の狙い目</small><b>${paywallBox(LOCKED_AHEAD)}</b><small>&nbsp;</small></div>`;
  return `<div class="summary-tiles">
    ${next && !member ? lockedNext : next
    ? tile('next', 'aim', '次の狙い目', aheadText(next.ahead),
      // 表示はまとめの表と同じ「周年日」(grades を引くキーは「周年」のまま)
      `${escapeHtml(next.label === '周年' ? '周年日' : next.label)}${gradeBadge(grades[next.label])}`)
    : tile('next', 'aim', '次の狙い目', '該当なし')}
    ${tile('rate', 'trend', `勝率（${spanText(total)}）`, winRate == null ? '該当なし' : `${winRate}%`, total ? `<small>(${wins}勝/${total}日)</small>` : '')}
    ${tile('weekday', 'aim', `狙い目の曜日（${spanText(total)}）`, weekday ? weekday.label : '該当なし',
    weekday ? `勝率${Math.round(weekday.st.rate * 100)}%<small>(${weekday.st.win_days}勝/${weekday.st.total_days}日)</small>` : '')}
    ${tile('tail', 'daiban', `強い末尾（${spanText(tailDays)}）`, tail ? escapeHtml(tail[0].replace('末尾', '')) : '該当なし', tail && tailDays ? `${gradeBadge(tailGrade(tail[1], tailDays))}<small>${Math.round(tail[1] / tailDays * 100)}%(${tail[1]}勝/${tailDays}日)</small>` : '<small>台番・末尾を見る →</small>')}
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

// 全部の名前を期間ごとの回数で出す(30日の多い順、同じなら全期間の多い順)。30日は無料。90日以上とランクは有料(12-11 の決定4)
const PERIODS = [30, 90, 180, 365, Infinity];

function periodTable(head, report, key, rankOf) {
  const maps = PERIODS.map((n) => new Map(bestCounts(report, n)[key]));
  const last = PERIODS.length - 1;
  const at = (name, i) => maps[i].get(name) || 0;
  const names = [...maps[last].keys()].sort((a, b) => at(b, 0) - at(a, 0)
    || at(b, last) - at(a, last) || a.localeCompare(b, 'ja'));
  if (!names.length) return '<p class="state">データがありません</p>';
  // 未課金は30日の列と名前だけ(90日以上の数字は HTML に書かない)
  const shown = member ? PERIODS.map((n, i) => i) : [0];
  const rows = names.map((name) => [...shown.map((i) => `${at(name, i)}回`), escapeHtml(name)]);
  const heads = [...shown.map((i) => (PERIODS[i] === Infinity ? '全期間' : `${PERIODS[i]}日`)), head];
  if (rankOf && member) {
    // 180日の割合で、ランク(S〜B)・基準未満・データなし を出す
    const base = bestCounts(report, 180);
    rows.forEach((row, i) => row.splice(row.length - 1, 0, rankOf(maps[2].get(names[i]) || 0, base.days)));
    // 仕様書 A-7(T288): 見出しは実際の日数を書く(180日に満たない店は「N日分」)
    heads.splice(heads.length - 1, 0, base.days >= 180 ? 'ランク(180日)' : `ランク(${base.days}日分)`);
  }
  // 仕様書 A-6(T297): 表と同じ30日の回数(無料の列)を棒グラフでも見られるようにする(上位10件)
  const top = names.slice(0, 10).map((name) => [name, at(name, 0)]);
  const max = Math.max(1, ...top.map(([, n]) => n));
  const chart = `<h3 class="data-sub">30日の回数(グラフ)</h3><ul class="tail-chart tail-chart--count">${top.map(([name, n]) => `<li class="tail-row"><span class="tail-row__name">${escapeHtml(name)}</span>
    <span class="tail-row__track"><i class="tail-row__bar tail-row__bar--plus" style="width:${n ? Math.max(1, Math.round((n / max) * 100)) : 0}%"></i></span>
    <span class="tail-row__num">${n}回</span></li>`).join('')}</ul>`;
  return chart + table(heads, rows.slice(0, 10)) + (rows.length > 10
    ? `<details><summary class="more-button">残り${rows.length - 10}件を見る</summary>${table(heads, rows.slice(10))}</details>` : '')
    + (member ? '' : paywallBox('90日以上の回数とランクを見る'));
}

// 仕様書 B(T300): 日付をプルダウンで選ぶと、その日の優秀機種を出す(実際にある日付だけ。新しい順)
const bestOfDay = (report, date, kind = 'machine') => {
  const isTail = (s) => s.slice(1).startsWith('末尾');
  const items = ((report || {})[date]?.[2] || '').split(/\s+(?=[☆◎◯○▲△])/).filter(Boolean).filter((s) => (kind === 'tail' ? isTail(s) : !isTail(s)));
  return items.length ? `<ul class="best-day-list">${items.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>` : '<p class="state">該当なし</p>';
};
const dayPicker = (report, kind = 'machine') => {
  const dates = Object.keys(report || {}).sort().reverse();
  if (!dates.length) return '';
  return `<h3 class="data-sub">日付で見る(実際の${dates.length}日分)</h3>
  <label class="ward-pick"><span>日付</span><select class="best-day-select" data-kind="${kind}" aria-label="日付で見る">${dates.map((d) => `<option value="${d}">${d}</option>`).join('')}</select></label>
  <div class="best-day-body">${bestOfDay(report, dates[0], kind)}</div>`;
};
let dayReport = null;
if (typeof document !== 'undefined') {
  document.addEventListener('change', (event) => {
    const select = event.target.closest?.('.best-day-select');
    if (!select) return;
    const body = select.closest('.card, [data-panel]')?.querySelector('.best-day-body');
    if (body) body.innerHTML = bestOfDay(dayReport, select.value, select.dataset.kind);
  });
}

export const machineCard = (report) => { dayReport = report; return card('data', 'best-machines', '🎰 優秀機種に入った回数',
  dayPicker(report) + periodTable('機種', report, 'machines')); };
// 末尾のランク(180日の割合)。S 10%以上・A 6%以上・B 4%以上。4%未満は『基準未満』、3日未満は『該当なし』(2026-12-10)
const tailRankCell = (n, days) => (days < 3 ? '該当なし' : (() => { const p = n / days * 100; return p >= 10 ? 'S' : p >= 6 ? 'A' : p >= 4 ? 'B' : '基準未満'; })());
export const tailCard = (report) => card('data', 'best-tails', '🔢 強い末尾に入った回数',
  dayPicker(report, 'tail') + periodTable('末尾', report, 'tails', tailRankCell)
  + '<div class="chips chips--two" style="grid-template-columns:minmax(0,1fr);margin:8px 0"><button type="button" data-tab="aim">周年日・特定日の狙い目を見る</button></div>'
  + paywallBox('台番ごとの成績を見る'));

// まとめタブ: その店の要点だけ。成績は「勝率・平均・合計」の同じ書き方でそろえる(具体的な日付は狙い目タブ)
// 期間は SUMMARY_SPAN(直近30日。これより長い期間は有料)。勝ち負けの回数は欠けた日(マイナスで実数が取れていない日)も数えるが、平均・合計は全日そろった時だけ出す
const SUMMARY_SPAN = 30;
const pct = (w, n) => Math.round((100 * w) / n);
// 回数の行は全部この書き方: 勝率n%(n勝/n日)
const plusText = (n, w) => (n > 0 ? `勝率${pct(w, n)}%(${w}勝/${n}日)` : '該当なし');
const winsOf = (recs) => recs.map(value).filter((v) => v > 0).length;

// 周年日・特定日のうち、今日から先で一番近いもの。周年は label の月日、特定日は matchingPatterns で判定(store は渡されないため entries から読む)
function nextAhead(entries) {
  const today = new Date();
  let best = null;
  for (const e of entries) {
    const md = e.anniv ? /(\d+)\/(\d+)/.exec(e.label) : null;
    for (let ahead = 0; ahead <= 400; ahead++) {
      if (best && ahead >= best.ahead) break;
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead);
      const hit = e.anniv
        ? md && date.getMonth() + 1 === Number(md[1]) && date.getDate() === Number(md[2])
        : matchingPatterns(e.label, date).length > 0;
      if (hit) { best = { ahead, label: e.anniv ? '周年日' : e.label }; break; }
    }
  }
  return best;
}

export function summaryCard({ days, entries, report }) {
  const list = [];

  // ① 直近30日(無料)
  const recent = days.filter((r) => r.date >= daysAgo(SUMMARY_SPAN));
  if (recent.length) {
    const wins = winsOf(recent);
    const known = !recent.map(value).includes(null);
    list.push(['📅 直近30日', `平均${known ? avgHtml(recent) : '該当なし'}`, plusText(recent.length, wins)]);
  } else {
    list.push(['📅 直近30日', '該当なし', '該当なし']);
  }

  // ② 前回の周年日(無料。日付の文字は出さない)
  const last = entries.find((e) => e.anniv)?.recs[0];
  if (last) {
    const v = value(last);
    list.push(['🎉 前回の周年日', v == null ? 'マイナス' : `${v > 0 ? 'プラス' : 'マイナス'}<br>平均${avgHtml([last])}`, 'その日1日の成績']);
  } else {
    list.push(['🎉 前回の周年日', '該当なし', '該当なし']);
  }

  // ③ 複数年の勝率(有料。未会員は既存の鍵。鍵の中はダミー値)
  if (member) {
    const lines = entries.filter((e) => e.recs.length).slice(0, 3)
      .map((e) => `${e.anniv ? '周年日' : escapeHtml(e.label)} ${plusText(e.recs.length, winsOf(e.recs))}`);
    list.push(['🔁 周年日・特定日の複数年', lines.join('<br>') || '該当なし', '全期間の記録']);
  } else {
    list.push(['🔁 周年日・特定日の複数年', paywallBox(`勝率${mask('██')}%(${mask('██')}勝/${mask('██')}日)`), '有料会員で表示']);
  }

  // ④ 直近30日の強い機種・末尾 上位3(無料)
  const best = bestCounts(report, SUMMARY_SPAN);
  const top = (items, fmt) => items.slice(0, 3).map(([name, n]) => fmt(name, n)).join('<br>') || '該当なし';
  const line = (name, n) => (best.days > 0 ? `${escapeHtml(name)} ${Math.round((n / best.days) * 100)}%(${n}勝/${best.days}日)` : `${escapeHtml(name)} 該当なし`); // 日数0で「NaN%」にしない
  list.push(['🎰 強い機種', top(best.machines, line), '']);
  list.push(['🔢 強い末尾', top(best.tails, line), '']);

  // ⑤ 次の狙い目(あとN日)
  const next = nextAhead(entries);
  // 有料(T123): 未会員は鍵(ダミー値)。データなし('該当なし')の店は鍵にしない
  if (next && !member) {
    list.push(['🎯 次の狙い目', paywallBox(LOCKED_AHEAD), '有料会員で表示']);
  } else {
    list.push(['🎯 次の狙い目', next ? aheadText(next.ahead) : '該当なし', next ? escapeHtml(next.label) : '該当なし']);
  }

  const cell = (v, w) => `<td>${v}${w && w !== '該当なし' ? `<small class="why">${w}</small>` : ''}</td>`;
  const body = `<table class="summary-table"><thead><tr><th>項目</th><th>値</th></tr></thead><tbody>${list
    .map(([k, v, w]) => `<tr><th scope="row">${k}</th>${cell(v, w)}</tr>`).join('')}</tbody></table>`;
  const links = `<div class="chips chips--two"><button type="button" class="tap-link" data-tab="daily">日ごとの表を見る</button>
    <button type="button" class="tap-link" data-tab="trend">傾向・比較</button></div>`;
  return card('data', 'summary', '📌 この店のまとめ（直近30日）', body + links);
}
