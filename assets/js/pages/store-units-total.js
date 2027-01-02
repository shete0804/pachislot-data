// 店ページの台番号タブ: 台番別の累計(無料の見本。ログイン不要)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days = {日付: {units}} を受け取って描くだけで、ここではデータを読まない。会員確認なしで呼んでよい
// (台番号の末尾×日付末尾の分析は別ファイルで有料のまま)。
import { escapeHtml, nameText, signedMai } from '../format.js';
import { paywallBox } from '../paywall.js';
import { byKana, fold, tokensOf } from '../search.js';
import { hasNoDiff } from './store-day-machines.js';
import { sortTails, tailLabel, unitChart } from './store-day-chart.js';
import { changeCond, condHtml, hasRange, newCond, pickDates, rangeHtml, spanText } from './date-cond.js';

// 台番号まわりのタブ名は、ここ1か所が本体(カッコ・番号の例なしの1行)。他のファイルはここを読む
export const TAB_NAMES = { units: '🔢 台番号分析', tailMatrix: '🔢 末尾×日付', dent: '📉 へこみ台', daiban: '🔢 台番の詳細' };
import { card, diffLine, foldBars, locked, rateLine, statBars, table } from './store-parts.js';

// 静的ファイル v2/assets/units_total/<店番号>.json(build_report.py)を、画面が使う {日付: {units}} に戻す。
// 形式: {m: [機種名], d: {日付: [[台番, 機種の番号, 差枚, G]]}}。最新の30日分だけ(無料の範囲)。無い・読めない時は null
export async function fetchUnitsTotal(number) {
  try {
    const response = await fetch(new URL(`../../units_total/${number}.json`, import.meta.url));
    if (!response.ok) return null;
    const { m, d } = await response.json();
    const byDate = {};
    for (const [date, rows] of Object.entries(d || {})) {
      byDate[date] = { units: rows.map(([unit, mi, diff, g]) => ({ unit, machine: m[mi], diff, g })) };
    }
    return Object.keys(byDate).length ? byDate : null;
  } catch (error) {
    console.warn(error);
    return null;
  }
}

export const FREE_PERIODS = [3, 7, 30];
export const PAID_PERIODS = [90, 180, 365];
export const PERIODS = [...FREE_PERIODS, ...PAID_PERIODS];
const UNIT_DAYS = 60; // 台番のデータが残る日数。store-day.js の FREE_DAYS(直近60日)と同じ値
const METRICS = { diff: '累計差枚', g: '総G数', avg: '平均差枚' };
const ORDERS = { unit: '台番順', value: '多い順' };
// 切り口ボタンは store.js が最初にカッコつきで描くので、描かれた直後にここで短い名前(TAB_NAMES)へ揃える(375pxで1行)
const CUT_LABELS = { units: TAB_NAMES.units.replace(/^\S+\s/, ''), matrix: TAB_NAMES.tailMatrix.replace(/^\S+\s/, '') };
function relabelCuts(root) {
  Object.keys(CUT_LABELS).forEach((k) => root.querySelectorAll(`[data-cut="${k}"]`).forEach((b) => { if (b.textContent !== CUT_LABELS[k]) b.textContent = CUT_LABELS[k]; }));
}
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  new MutationObserver(() => relabelCuts(document)).observe(document.documentElement, { childList: true, subtree: true });
  relabelCuts(document);
}

const TITLE = TAB_NAMES.units;

// store.js が切り口ボタンをカッコつきで描いた直後に、短い名前へ揃える(台番号タブを開いた時点で1行にする。mount を待たない)
if (typeof document !== 'undefined' && typeof MutationObserver !== 'undefined') {
  const fixCuts = () => {
    document.querySelectorAll('[data-cut="units"],[data-cut="matrix"]').forEach((b) => {
      const t = b.dataset.cut === 'units' ? CUT_LABELS.units : CUT_LABELS.matrix;
      if (b.textContent !== t) b.textContent = t;
    });
  };
  CUT_LABELS.matrix = TAB_NAMES.tailMatrix.replace(/^\S+\s/, '');
  new MutationObserver(fixCuts).observe(document.documentElement, { childList: true, subtree: true });
  fixCuts();
}

const md = (iso) => (/^\d{4}-\d{1,2}-\d{1,2}/.test(String(iso ?? '')) ? String(iso).slice(5).split('-').map(Number).join('/') : '該当なし'); // 日付が欠けても落ちない・NaNを出さない

// 台の入れ替え: 内訳は機種が変わった所で区切り、台の数字(total)は期間内の全機種を合わせる(2026-12-28 ユーザー指示)。
// 今の台 = 最新の日にある台番。最新の機種が続いている区間が current、それより前は past(新しい順)。
// 期間は最新の日を含む「データのある日」の数。差枚の無い日は G 数だけ足す。
const unitsOf = (days, date) => (Array.isArray(days?.[date]?.units) ? days[date].units : []); // units が欠けた日で落ちない(store-tail-matrix.js と同じ扱い)

export const unitDates = (days) => Object.keys(days).sort().filter((d) => unitsOf(days, d).length > 0);
// only(日付の集まり)を渡すと、その日の差枚・G数だけ足す。今の機種・入れ替えの判定は期間内の全部の日で行う
export function unitTotals(days, period, only = null) {
  const dates = Array.isArray(period) ? period : unitDates(days).slice(-period); // 最新日の units が空でも表が丸ごと空にならない(上の「データのある日」の数え方)
  const segments = new Map();
  for (const date of dates) {
    const noDiff = hasNoDiff(unitsOf(days, date));
    for (const u of unitsOf(days, date)) {
      if (!segments.has(u.unit)) segments.set(u.unit, []);
      const list = segments.get(u.unit);
      let s = list.at(-1);
      if (!s || s.machine !== u.machine) {
        s = { machine: u.machine, from: date, to: date, diff: 0, diffDays: 0, g: 0, gDays: 0 };
        list.push(s);
      }
      s.to = date;
      if (only && !only.has(date)) continue;
      if (u.g != null && u.g !== '' && Number.isFinite(Number(u.g))) s.gDays += 1; // G数が1日も無い台は「0G」でなく「該当なし」
      s.g += u.g === '' || !Number.isFinite(Number(u.g)) ? 0 : Number(u.g); // 空・NaN・文字のG数で合計が NaN・文字つなぎにならない
      if (!noDiff && u.diff != null && u.diff !== '' && Number.isFinite(Number(u.diff))) { // 数でない差枚で合計が NaN にならない
        s.diff += Number(u.diff);
        s.diffDays += 1;
      }
    }
  }
  const latest = dates.length ? unitsOf(days, dates.at(-1)) : [];
  return latest.map((u) => {
    const [current, ...past] = [...segments.get(u.unit)].reverse();
    const total = [current, ...past].reduce((t, s) => ({ diff: t.diff + s.diff, diffDays: t.diffDays + s.diffDays, g: t.g + s.g, gDays: t.gDays + s.gDays }),
      { diff: 0, diffDays: 0, g: 0, gDays: 0 }); // 平均差枚は valueOf が 全差枚÷差枚のある日数 で出す
    return { unit: u.unit, current, past, total };
  }).sort((a, b) => (Number(a.unit) - Number(b.unit)) || String(a.unit ?? '').localeCompare(String(b.unit ?? ''))); // 台番が数でない時に比較が NaN で並びが崩れない
}

const valueOf = (s, metric) => {
  if (metric === 'g') return s.gDays ? s.g : null;
  if (!s.diffDays) return null;
  return metric === 'avg' ? Math.round(s.diff / s.diffDays) || 0 : s.diff;
};

const text = (v, metric) => {
  if (v == null || v === '' || !Number.isFinite(Number(v))) return '該当なし';
  if (metric === 'g') return `${Number(v).toLocaleString('ja-JP')}G`;
  return `<span class="${v >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`;
};

// 機種名は語の途中で改行しない(長い語だけ枠で折る)
const kname = (v) => `<span style="word-break:keep-all;overflow-wrap:break-word">${nameText(v)}</span>`;
const chips = (key, entries, selected, lockedValues = []) => `<div class="chips chips--units">${entries
  .map(([value, label]) => (lockedValues.includes(value)
    ? `<button type="button" class="is-locked" style="opacity:.6" data-${key}="${value}" aria-pressed="false" title="有料">🔒${label}</button>`
    : `<button type="button" data-${key}="${value}" aria-pressed="${String(value) === String(selected)}">${label}</button>`))
  .join('')}</div>`;

// 機種の選択肢。入力した語がすべて含まれるものだけ(選択中は残す)
const machineOptions = (machines, now, text) => {
  const tokens = tokensOf(text);
  return `<option value="">すべての機種</option>${machines
    .filter((m) => m === now || tokens.every((t) => fold(m).includes(t)))
    .map((m) => `<option value="${escapeHtml(m)}"${m === now ? ' selected' : ''}>${escapeHtml(m)}</option>`).join('')}`;
};

// 日ごとの差枚を、keysOf(台番, 日付) の組ごとに集める。勝ち日 = その組のその日の差枚合計がプラスの日(仕様書 A-2)
function groupByDay(days, dates, keysOf, unitNo = '') {
  const groups = new Map();
  let used = 0; // 差枚が入っていない日は数えない
  for (const date of dates) {
    const units = unitsOf(days, date);
    if (hasNoDiff(units)) continue;
    used += 1;
    const sums = new Map();
    for (const u of units) {
      if (unitNo !== '' && String(u.unit) !== String(unitNo)) continue;
      if (u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff))) continue; // 数でない差枚で平均が NaN にならないように
      for (const key of keysOf(String(u.unit ?? ''), date)) {
        const g = groups.get(key) || groups.set(key, { sum: 0, n: 0, days: 0, wins: 0 }).get(key);
        g.sum += Number(u.diff); g.n += 1;
        sums.set(key, (sums.get(key) ?? 0) + Number(u.diff));
      }
    }
    sums.forEach((v, key) => { const g = groups.get(key); g.days += 1; if (v > 0) g.wins += 1; });
  }
  return { groups, used };
}
const groupLines = (g) => [diffLine(g ? Math.round(g.sum / g.n) : null), rateLine(g?.wins, g?.days)];

// 台番号の末尾(0〜9・ゾロ目)ごとの平均差枚と勝率。台番が欠けた台は数えない
const tailKeys = (unit) => (!/\d$/.test(unit) ? [] : /(\d)\1$/.test(unit) ? [unit.slice(-1), 'z'] : [unit.slice(-1)]);
function tailBlock(days, dates) {
  const { groups, used } = groupByDay(days, dates, tailKeys);
  return `<h3 class="data-sub">台番号の末尾(${used}日分)</h3>${groups.size
    ? statBars(sortTails(groups.keys()).map((t) => ({ name: tailLabel(t), lines: groupLines(groups.get(t)) }))) : '<p class="state">該当なし</p>'}`;
}

// 仕様書 C(T351・T391): 選んだ1台の、日付末尾ごと・曜日ごとの平均差枚と勝率
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
function unitBlock(days, dates, unitNo) {
  const part = (title, names, keyOf) => {
    const { groups, used } = groupByDay(days, dates, (_, date) => [keyOf(date)], unitNo);
    return `<h3 class="data-sub">${escapeHtml(String(unitNo))}番 × ${title}(${used}日分)</h3>${groups.size
      ? statBars(names.map((name, i) => ({ name, g: groups.get(i) })).filter((r) => r.g).map(({ name, g }) => ({ name, lines: groupLines(g) }))) : '<p class="state">該当なし</p>'}`;
  };
  return part('日付末尾', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `${i}のつく日`), (date) => Number(date.slice(8, 10)) % 10)
    + part('曜日', WEEK.map((w) => `${w}曜日`), (date) => new Date(`${date}T00:00:00Z`).getUTCDay());
}

export function unitTotalCard(days, { period: periodIn = 30, metric = 'diff', order = 'unit', machine = '', unit: unitNo = '', isMember = false, showLock = false, cond = newCond(), eventDays = '' } = {}) {
  // 仕様書 C: 左端の「総合」= 手元にある全日数。会員でなければ無料の範囲(30日)まで
  const pool = isMember ? unitDates(days) : unitDates(days).slice(-Math.max(...FREE_PERIODS));
  const picked = pickDates(pool, periodIn, cond, eventDays);
  const all = unitTotals(days, picked.window, new Set(picked.hits));
  const machines = [...new Set(all.map((u) => u.current.machine).filter((m) => m != null && m !== ''))].sort(byKana); // 機種名が欠けた台で空欄・「undefined」の選択肢を作らない
  const byMachine = all.filter((u) => !machine || u.current.machine === machine);
  // 台番での絞り込み(仕様書 C): 機種で絞った中の台番から選ぶ
  const list = byMachine.filter((u) => !unitNo || String(u.unit) === String(unitNo));
  if (order === 'value') {
    list.sort((a, b) => { const x = valueOf(a.total, metric) ?? -Infinity; const y = valueOf(b.total, metric) ?? -Infinity; return x === y ? 0 : y - x; }); // 値なし同士(-Infinity - -Infinity)が NaN にならない
  }
  // 台ごとの棒グラフ。大きい数字は全機種の合計。入れ替えがあった台は、上に機種ごとの内訳(今の機種も含む)を小さく出す
  const bars = list.map(({ unit, current, past, total }) => {
    const v = valueOf(total, metric);
    const parts = past.length ? [current, ...past].filter((s) => s.diffDays || s.gDays) : [];
    const detail = parts.map((s) => `<span class="unit-past">${kname(s.machine)}(${md(s.from)}〜${md(s.to)}) ${text(valueOf(s, metric), metric)}</span>`).join('');
    const shown = past.length ? `<span class="unit-total">${text(v, metric)}</span>` : text(v, metric);
    return { name: past.length ? `<b>${nameText(unit)}番</b> ${parts.length}機種の合計` : `<b>${nameText(unit)}番</b> ${kname(current.machine)}`, sub: detail,
      lines: [metric === 'g' ? { kind: 'count', v, text: shown } : diffLine(v, shown)] };
  });
  const select = `<input type="search" class="filter unit-machine-filter" aria-label="機種名で絞り込む" placeholder="機種名で絞り込む(あいうえお順)" autocomplete="off" enterkeyhint="done">
    <select class="unit-machine" aria-label="機種で絞る" data-all="${escapeHtml(JSON.stringify(machines))}" data-now="${escapeHtml(machine)}">${machineOptions(machines, machine, '')}</select>
    <select class="unit-number" aria-label="台番で絞る"><option value="">すべての台番</option>${byMachine
    .filter((u) => u.unit != null && u.unit !== '') // 台番が欠けた台で「undefined番」を出さない
    .map((u) => `<option value="${escapeHtml(String(u.unit))}"${String(u.unit) === String(unitNo) ? ' selected' : ''}>${escapeHtml(String(u.unit))}番</option>`).join('')}</select>`;
  const held = unitDates(days);
  const note = held.length && held.length <= 30 ? `<p>いま読める台ごとのデータは${md(held[0])}〜${md(held[held.length - 1])}の${held.length}日分だけです(「総合」も同じ日数)</p>` : '';
  const controls = note + chips('units-period', [['all', '総合'], ...PERIODS.map((n) => [n, `${n}日`])], hasRange(cond) ? '' : periodIn, isMember ? [] : PAID_PERIODS)
    + rangeHtml(cond, pool) + condHtml(cond, { eventDays })
    + chips('units-metric', Object.entries(METRICS), metric)
    + chips('units-order', Object.entries(ORDERS), order) + select;
  // 未課金が90日以上を押したら、グラフの代わりに有料の枠(ダミー値)を出す
  if (showLock) {
    return card('data', 'unit-totals', TITLE, controls + table(['台番', METRICS[metric], '機種'], [1, 2, 3].map(() => [
      locked('█', '番', ''), locked('+████', '枚'), locked('██████', '', '')])) + paywallBox('90日以上の台番の詳細を見る'));
  }
  // 会員が60日を超える期間を選んだら、古い分の台番の数字は作らず1行だけ出す
  if (isMember && Number(periodIn) > UNIT_DAYS && !hasRange(cond)) {
    return card('data', 'unit-totals', TITLE, `${controls}<p class="state">台番のデータは直近${UNIT_DAYS}日分だけ</p>`);
  }
  // 末尾は選んだ期間・日付の全部の台、台番順の全体グラフは絞り込んだ台(差枚のある台だけ)
  const overview = metric === 'g' ? [] : list.filter((u) => u.total.diffDays).map((u) => ({ unit: u.unit, diff: valueOf(u.total, metric) }))
    .sort((a, b) => Number(a.unit) - Number(b.unit));
  return card('data', 'unit-totals', TITLE, `${controls}${picked.window.length ? `<p class="state">${spanText(picked, cond)}</p>` : ''}${picked.hits.length && list.length
    ? `${overview.length > 1 ? unitChart(overview) : ''}<h3 class="data-sub">台ごとの${METRICS[metric]}</h3>${foldBars(bars, { stack: true })}`
    : '<p class="state">該当なし</p>'}${picked.hits.length ? (unitNo ? unitBlock(days, picked.hits, unitNo) : tailBlock(days, picked.hits)) : ''}`);
}

// host の中にカードを描き、期間・数字・順番・機種の切替をつなぐ(host には1回だけ呼ぶ)
// 30日までは無料。90・180・365日は会員(isMember)だけ。未課金は鍵つきで、押すと有料の枠を出す。
// 90日以上を見せるには、呼ぶ側(store.js)が days にその期間の台番を渡す
export function mountUnitTotals(host, days, { isMember = false, machine = '', eventDays = '' } = {}) {
  // 切り口ボタンの見出しは、カッコなしの短い名前(TAB_NAMES)に揃えて1行にする(375pxで折り返さない)
  const cutBar = host.closest('[data-panel]');
  const relabel = (key, text) => { const b = cutBar && cutBar.querySelector(`[data-cut="${key}"]`); if (b) b.textContent = text; };
  relabel('units', CUT_LABELS.units);
  relabel('matrix', TAB_NAMES.tailMatrix.replace(/^\S+\s/, ''));
  const state = { eventDays, cond: newCond(), period: 'all', metric: 'diff', order: 'unit', machine, unit: '', isMember, showLock: false };
  const now = () => unitTotals(days, pickDates(isMember ? unitDates(days) : unitDates(days).slice(-Math.max(...FREE_PERIODS)), state.period, state.cond).window);
  const draw = () => {
    // 選んだ機種が今の期間の一覧に無ければ「すべて」に戻す
    if (state.machine && !now().some((u) => u.current.machine === state.machine)) {
      state.machine = '';
    }
    // 選んだ台番が今の機種・期間の一覧に無ければ「すべて」に戻す
    if (state.unit && !now()
      .some((u) => String(u.unit) === state.unit && (!state.machine || u.current.machine === state.machine))) {
      state.unit = '';
    }
    host.innerHTML = unitTotalCard(days, state);
  };
  host.addEventListener('click', (e) => {
    const button = e.target.closest('.chips--units button');
    if (!button) return;
    const { unitsPeriod, unitsMetric, unitsOrder } = button.dataset;
    if (unitsPeriod) {
      const n = unitsPeriod === 'all' ? 'all' : Number(unitsPeriod);
      if (PAID_PERIODS.includes(n) && !isMember) {
        state.showLock = true;
      } else {
        state.period = n;
        state.showLock = false;
        state.cond.from = ''; // 期間のボタンを押したら、日付の範囲は外す
        state.cond.to = '';
      }
    }
    if (unitsMetric) state.metric = unitsMetric;
    if (unitsOrder) state.order = unitsOrder;
    draw();
  });
  host.addEventListener('input', (e) => {
    if (!e.target.matches('.unit-machine-filter')) return;
    const select = host.querySelector('.unit-machine');
    select.innerHTML = machineOptions(JSON.parse(select.dataset.all), select.dataset.now, e.target.value);
  });
  host.addEventListener('keydown', (e) => {
    if (e.target.matches('.unit-machine-filter') && e.key === 'Enter') e.target.blur();
  });
  host.addEventListener('change', (e) => {
    if (changeCond(state.cond, e.target)) {
      state.showLock = false;
      draw();
      return;
    }
    if (e.target.matches('.unit-number')) {
      state.unit = e.target.value;
      draw();
      return;
    }
    if (!e.target.matches('.unit-machine')) return;
    state.machine = e.target.value;
    draw();
  });
  draw();
}

// 【旧】会員でない人向けのロック表示。台番別の累計が無料になったため、呼び出し側(store.js)が
// mountUnitTotals に切り替えたら使われなくなる。それまで壊さないよう残す
export const lockedUnitTotalCard = () => card('data', 'unit-totals', TITLE,
  table(['台番', METRICS.diff, '機種'], [1, 2, 3].map(() => [
    locked('█', '番', ''), locked('+████', '枚'), locked('██████', '', '')]))
  + paywallBox('台番ごとの累計差枚を見る'));
