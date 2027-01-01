// summary180: 既定180日・期間タブ・今の期間の表示・勝率先『n%(n勝/n日)』
// 店ページの上部: 要約4タイルと小タブ。まとめの数字は基本直近180日(タブで切り替え)。
// 強い機種・末尾の回数も期間(span)に合わせ「n%(n勝/n日)」の形で分母つきで出す
import { isAnniversary, matchingPatterns } from '../events.js';
import { escapeHtml, gradeBadge, nameText, slashDate } from '../format.js';
import { member } from '../auth.js';
import { mask, paywallBox } from '../paywall.js';
import { canUse, changeCond, condHtml, condName, hasRange, newCond, pickDates, rangeHtml, spanText } from './date-cond.js';
import { tier } from '../tier.js';
import {
  avgHtml, card, foldBars, sinceOf, spanName, value,
} from './store-parts.js';

const TABS = [
  // 利用者の決まり(2026-12-18): 末尾の傾向(台番号の末尾)を一番上、優秀機種(機種)の記事より先に置く。画面の文字は変えず順番だけ
  ['daily', '日別<span>データ</span>'], ['daiban', '台番号'], ['aim', '狙い目'], ['kishu', '機種'], ['trend', '傾向'],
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

// 印の札: ☆=赤 ◎=緑 ◯=黄 ▲=青(○は◯、△は▲と同じ)。item は "☆機種名" の形。tail=true なら「末尾」を外す
const MARK_CLASS = { '☆': 'red', '◎': 'green', '◯': 'yellow', '○': 'yellow', '▲': 'blue', '△': 'blue' };
export const MARK_SPLIT = /\s+(?=[☆◎◯○▲△])/;
export function markChip(item, dropTail = false) {
  const s = String(item ?? '');
  const cls = MARK_CLASS[s[0]];
  if (!cls) return escapeHtml(s);
  const mark = s[0] === '○' ? '◯' : s[0] === '△' ? '▲' : s[0];
  const name = dropTail ? s.slice(1).replace(/^末尾/, '') : s.slice(1);
  return `<span class="mark-chip mark-chip--${cls}" aria-label="印${mark}">${mark}</span>${escapeHtml(name)}`;
}

// 末尾は横並びの小さい表(上)、機種は1行に1機種の表(下)。文章のように流すと機種名が途中で折り返して読めない
const TAIL_ORDER = (item) => (/\d/.test(item) ? Number(item.replace(/\D/g, '')) : 99);
export function markTables(items, machineLabel = '優秀機種') {
  const isTail = (t) => t.slice(1).startsWith('末尾');
  const tails = items.filter(isTail).sort((a, b) => TAIL_ORDER(a.slice(1)) - TAIL_ORDER(b.slice(1)));
  const machines = items.filter((t) => !isTail(t));
  const chip = (t) => (MARK_CLASS[t[0]] ? markChip(t[0]) : '');
  const name = (t) => escapeHtml(MARK_CLASS[t[0]] ? t.slice(1) : t);
  const tailTable = `<table class="tail-table"><tbody>${tails.length
    ? `<tr><th>🔢 末尾</th>${tails.map((t) => `<td>${name(t).replace(/^末尾/, '')}</td>`).join('')}</tr><tr><th>🔖 印</th>${tails.map((t) => `<td>${chip(t)}</td>`).join('')}</tr>`
    : '<tr><th>🔢 末尾</th><td>該当なし</td></tr>'}</tbody></table>`;
  const machineTable = machines.length
    ? `<table class="mark-table"><thead><tr><th>🔖 印</th><th>🎰 ${machineLabel}</th></tr></thead><tbody>${machines.map((t) => `<tr><td>${chip(t)}</td><td>${name(t)}</td></tr>`).join('')}</tbody></table>`
    : `<table class="tail-table"><tbody><tr><th>🎰 ${machineLabel}</th><td>該当なし</td></tr></tbody></table>`;
  return tailTable + machineTable;
}

// build_report.py の "☆機種名 ◯末尾4" を期間(日数。'all'・Infinity は全期間)ぶん数える。[[名前, 回数], …] の多い順。days は期間内の記録日数(分母)
export function bestCounts(report, period = 180) {
  if (Array.isArray(period)) { // 日付の並びを渡すと、その日だけを数える(period の「今日から数えたN日」に左右されない)
    return bestCounts(Object.fromEntries(period.map((d) => [d, report?.[d]])), 'all');
  }
  const since = period === Infinity || period === 'all' ? '' : sinceOf(period);
  const machines = new Map();
  const tails = new Map();
  let days = 0;
  for (const [date, row] of Object.entries(report || {})) {
    if (date < since) continue;
    days++;
    for (const item of String(row?.[2] ?? '').split(/\s+(?=[☆◎◯○▲△])/).filter(Boolean)) {
      const name = item.slice(1);
      const counts = name.startsWith('末尾') ? tails : machines;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  const sorted = (counts) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  return { machines: sorted(machines), tails: sorted(tails), days };
}

// 強い末尾のランク: 日数に対して出た割合で決める(S 10%以上・A 6%以上・B 4%以上)。2026-12-10
const tailGrade = (n, days) => { if (!(days > 0) || !Number.isFinite(Number(n))) return ''; const p = n / days * 100; return p >= 10 ? 'S' : p >= 6 ? 'A' : p >= 4 ? 'B' : ''; };

// 回数の行の書き方: 『n%(n勝/n日)』(2026-12-13 決定。旧表記は廃止)。引数は(日数, 勝ち日数, 勝率)
const timesText = (n, w, rate) => `${rate}%(${w}勝/${n}日)`;
// タイルの根拠1行は『(n勝/n日)』のみ。大きい答えの%をもう一度書かない(T1016)
const evidenceText = (n, w) => `(${w}勝/${n}日)`;

// 次の狙い目の書き方(タイルとまとめで共通)。0日後は『今日』、未会員は題『次の狙い目(有料)』+答え『有料』の鍵(伏せ字は出さない)
const aheadText = (ahead) => (ahead === 0 ? '今日' : Number.isFinite(Number(ahead)) && ahead !== null && ahead !== '' ? `あと${ahead}日` : '該当なし');

export function summaryTiles({ store, winRate, wins, total, aims = [], tails = [], tailDays, span, grades = {} }) {
  // 上から: 項目名(小さめの太字) → 値(いちばん大きく) → 内訳(小さく)。値が複数のときは、名前を大きく・数字は下に小さく
  const tile = (key, tab, label, num, sub) => `<button type="button" class="tile" data-tile="${key}" data-tab="${tab}"${key === 'tail' ? ' data-open-cut="matrix"' : ''}>
    <small class="tile__label">${label}</small><b class="tile__value">${num}</b><span class="tile__sub">${sub || '&nbsp;'}</span></button>`;
  const next = nextTarget(store);
  // 仕様書 A-7: 見出しの期間は実際の日数。選んだ期間より少なければ「N日分」と書く(例: 180日 → 4日分)
  // T1016: 4枚の題は『直近30日』の形で統一。実際の日数は根拠行の(n勝/n日)で出す
  const spanText = () => (Number.isFinite(span) ? `直近${span}日` : spanName(span));
  // 強い末尾は、偶然では起きにくい日数(偶然の確率1%未満)に入った時だけ出す。末尾が偶然に入る割合は約1.1%(全店の実測)。
  // 30日→3日、90日→5日、180日→7日(約4%)。それ以外は日数の4%(切り上げ)。
  const TAIL_MIN = { 30: 3, 90: 5, 180: 7 };
  const minTail = TAIL_MIN[span] ?? Math.ceil(0.04 * (tailDays || 0));
  // 3日未満は判定しない(下の末尾表の「該当なし」と同じ。1日だけで「S 100%」と出さない)
  const tail = tails[0] && tailDays >= 3 && tails[0][1] >= minTail ? tails[0] : null;
  // 次の狙い目の日付は有料(T123)。未会員は既存の鍵(黄色枠・ダミー値)。鍵は <a> なのでボタンの tile は使わない
  const lockedNext = `<div class="tile" data-tile="next"><small class="tile__label">📅 次の狙い目(有料)</small><b class="tile__value">${paywallBox('有料', '')}</b><span class="tile__sub">&nbsp;</span></div>`;
  const okNum = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
  // 狙い目タイル: 先頭1件を大きい答え(名前+n%)、根拠は1行『(n勝/n日)』(他の4枚と同じ型。全件は狙い目タブ)
  const aimInfo = (a) => {
    const st = a.st || {};
    if (!(okNum(st.win_days) && okNum(st.total_days) && Number(st.total_days) > 0)) return null;
    const rate = okNum(st.rate) ? Math.round(st.rate * 100) : Math.round(100 * st.win_days / st.total_days);
    return { name: nameText(a.label), rate, ev: evidenceText(st.total_days, st.win_days) };
  };
  const topAim = aims.length ? aimInfo(aims[0]) : null;
  // 期間タブと今の期間(押すと store.js が要約を作り直す)。4枚の上に1行ぶち抜きで置く
  // T1797: 上の4枚だけの期間。ページ全体の期間に見えないよう、小さいボタン・見出し・区切り線で分ける
  const TILE_SPANS = [30, 90, 180, 365, 'all'];
  const periodRow = `<div class="summary-period" style="grid-column:1/-1;min-width:0"><p class="tile-period__title">上の4つのカードの期間</p><div class="tile-period" role="group" aria-label="上の4つのカードの期間">${TILE_SPANS
    .map((n) => `<button type="button" class="tile-period__btn" data-tile-span="${n}" aria-pressed="${n === span}">${spanName(n)}</button>`).join('')}</div></div>`;
  return `<div class="summary-tiles">
    ${periodRow}
    ${tile('rate', 'trend', `📈 勝率<span class="tile__period">(${spanText(total)})</span>`, winRate == null || winRate === '' || !Number.isFinite(Number(winRate)) ? '該当なし' : `${Math.round(Number(winRate))}%`, total && wins != null && wins !== '' && Number.isFinite(Number(wins)) ? evidenceText(total, wins) : '')}
    ${tile('weekday', 'aim', `🎯 狙い目<span class="tile__period">(${spanText(total)})</span>`, topAim ? `${topAim.name} ${topAim.rate}%` : '該当なし', topAim ? topAim.ev : '')}
    ${next && !member ? lockedNext : next
    ? tile('next', 'aim', '📅 次の狙い目', aheadText(next.ahead),
      `${nameText(next.label === '周年' ? '周年日' : next.label)}${gradeBadge(grades[next.label])}`)
    : tile('next', 'aim', '📅 次の狙い目', '該当なし')}
    ${tile('tail', 'daiban', `🔢 台番号の強い末尾<span class="tile__period">(${spanText(tailDays)})</span>`, tail ? `末尾${escapeHtml(String(tail[0]).replace('末尾', ''))}` : '該当なし', tail && tailDays && Number.isFinite(Number(tail[1])) ?`<span class="tile__line tile-rank-line">${evidenceText(tailDays, tail[1])}${gradeBadge(tailGrade(tail[1], tailDays))}</span>` : '')}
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

// 優秀機種・強い末尾に入った回数。期間(記録のある直近N日)か日付の範囲を選び、回数を棒で出す。30日までは無料、90日以上とランクは有料(12-11 の決定4)
const FREE_BEST = 30;
const BEST_PERIODS = ['all', 30, 90, 180, 365];
const best = { report: null, eventDays: '', machine: { period: FREE_BEST, cond: newCond(), lock: false }, tail: { period: FREE_BEST, cond: newCond(), lock: false } };
const BEST_CARD = { machine: ['best-machines', '🎰 優秀機種に入った回数'], tail: ['best-tails', '🔢 強い末尾に入った回数'] };

function bestCard(kind) {
  const [id, title] = BEST_CARD[kind];
  const st = best[kind];
  const recorded = Object.keys(best.report || {}).sort();
  const pool = member ? recorded : recorded.slice(-FREE_BEST); // 未課金の中身は30日分だけ
  if (!pool.length) return card('data', id, title, '<p class="state">該当なし</p>');
  const isLocked = (n) => !member && n !== FREE_BEST;
  const chips = `<div class="chips chips--period">${BEST_PERIODS.map((n) => `<button type="button" data-best="${kind}" data-best-period="${n}"${
    isLocked(n) ? ' class="is-locked" style="opacity:.6" title="有料"' : ''} aria-pressed="${st.lock ? st.lock === n : !hasRange(st.cond) && n === st.period}"${
    canUse(n, recorded.length) ? '' : ' disabled'}>${isLocked(n) ? '🔒' : ''}${n === 'all' ? '全期間' : `${n}日`}</button>`).join('')}</div>`;
  const controls = tier('period', '期間', chips) + `<div data-best-range="${kind}">${condHtml(st.cond, { eventDays: best.eventDays })}${rangeHtml(st.cond, pool)}</div>`;
  const locked = member ? '' : paywallBox('90日以上の回数とランクを見る');
  if (st.lock) return card('data', id, title, controls + locked);
  const picked = pickDates(pool, st.period, st.cond, best.eventDays);
  const counts = bestCounts(best.report, picked.hits)[kind === 'tail' ? 'tails' : 'machines'];
  // 末尾のランクは会員だけ(180日の割合。S 10%以上・A 6%以上・B 4%以上)
  const base = kind === 'tail' && member && !condName(st.cond) ? bestCounts(best.report, recorded.slice(-180)) : null;
  const rank = (name) => (base && base.days >= 3 ? gradeBadge(tailGrade(new Map(base.tails).get(name) || 0, base.days)) : '');
  const rows = counts.map(([name, n]) => ({ name: `${escapeHtml(name)}${rank(name)}`, lines: [{ kind: 'count', v: n, text: `${n}回` }] }));
  return card('data', id, title, `${controls}<h3 class="data-sub">${spanText(picked, st.cond)}</h3>${
    rows.length ? foldBars(rows, { stack: kind === 'machine' }) : '<p class="state">該当なし</p>'}${locked}`);
}
if (typeof document !== 'undefined') {
  const redraw = (kind) => { const old = document.getElementById(BEST_CARD[kind][0]); if (old) old.outerHTML = bestCard(kind); };
  document.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-best-period]');
    if (!button) return;
    const { best: kind, bestPeriod } = button.dataset;
    const n = bestPeriod === 'all' ? 'all' : Number(bestPeriod);
    const st = best[kind];
    st.lock = !member && n !== FREE_BEST ? n : false;
    if (!st.lock) { st.period = n; st.cond = { ...st.cond, from: '', to: '' }; }
    redraw(kind);
  });
  document.addEventListener('change', (event) => {
    const kind = event.target.closest?.('[data-best-range]')?.dataset.bestRange;
    if (!kind || !changeCond(best[kind].cond, event.target)) return;
    best[kind].lock = false;
    redraw(kind);
  });
}
export const machineCard = (report, eventDays = best.eventDays) => { best.report = report; best.eventDays = eventDays; return bestCard('machine'); };
export const tailCard = (report, eventDays = best.eventDays) => { best.report = report; best.eventDays = eventDays; return bestCard('tail'); };

// まとめタブ: その店の要点だけ。成績は「勝率・平均・合計」の同じ書き方でそろえる(具体的な日付は狙い目タブ)
const pct = (w, n) => Math.round((100 * w) / n);
// 回数の行は全部この書き方: n%(n勝/n日)(timesText。2026-12-13 決定)
const plusText = (n, w) => (n > 0 ? timesText(n, w, pct(w, n)) : '該当なし');
const winsOf = (recs) => recs.map(value).filter((v) => v > 0).length;
const valuedOf = (recs) => recs.filter((r) => value(r) !== null).length; // 差枚が取れていない日は日数に入れない

// 周年日・特定日の欄に足す行。「いつ狙うか」の欄なので、日の種類ごとに成績(勝率)だけを同じ書き方で並べる。
// (前回1回分の差枚は、勝率の中身の1回でしかなく重複するので出さない)
export function annivSummary({ entries, hasRow }) {
  const list = [];
  // T2065 周年日の欄は1つだけ: 元の行が「不明」なら「登録なし」に1本化。周年日の成績があるなら元の「不明」行は消す
  if (typeof document !== 'undefined') {
    document.querySelectorAll('[data-card="anniv"] tr').forEach((tr) => {
      if (tr.querySelector('th')?.textContent.trim().replace(/^🎉\s*/, '') !== '周年日') return;
      const td = tr.querySelector('td');
      if (!td || !/^(不明|登録なし)$/.test(td.textContent.trim())) return;
      if ((entries || []).some((e) => e.anniv)) tr.remove(); else td.textContent = '登録なし';
    });
  }
  if (!hasRow &&!(entries || []).some((e) => e.anniv)) list.push(['🎉 周年日', '登録なし']);
  if (member) {
    (entries || []).filter((e) => valuedOf(e.recs || [])).slice(0, 3).forEach((e) => {
      const n = valuedOf(e.recs || []); const w = winsOf(e.recs || []);
      list.push([`${e.anniv ? '🎉 周年日' : `📅 ${e.label ? escapeHtml(e.label) : '特定日'}`}の勝率`, timesText(n, w, pct(w, n))]);
    });
    if (!list.length) list.push(['📈 勝率', '該当なし']);
  } else {
    list.push(['📈 勝率', paywallBox(`<span class="paywall__line"><span class="paywall__nowrap">${mask('██')}%(${mask('██')}勝/${mask('██')}日)</span></span>`)]);
  }
  return `<table class="info-table" id="summary">${list.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</table>`;
}
