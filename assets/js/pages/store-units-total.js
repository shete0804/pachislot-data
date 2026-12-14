// 店ページの台番・末尾タブ: 台番別の累計(無料の見本。ログイン不要)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days = {日付: {units}} を受け取って描くだけで、ここではデータを読まない。会員確認なしで呼んでよい
// (台番末尾×日付末尾の分析は別ファイルで有料のまま)。
import { escapeHtml, signedMai } from '../format.js';
import { paywallBox } from '../paywall.js';
import { byKana, fold, tokensOf } from '../search.js';
import { hasNoDiff } from './store-day-machines.js';
import { card, colored, locked, table } from './store-parts.js';

export const FREE_PERIODS = [3, 7, 30];
export const PAID_PERIODS = [90, 180, 365];
export const PERIODS = [...FREE_PERIODS, ...PAID_PERIODS];
const METRICS = { diff: '累計差枚', g: '総回転数', avg: '平均差枚' };
const ORDERS = { unit: '台番順', value: '多い順' };
const TITLE = '🔢 台番の詳細';

const md = (iso) => iso.slice(5).split('-').map(Number).join('/');

// 台の入れ替え(site_structure_plan.md 17章): 機種が変わった所で区切り、またいで足さない。
// 今の台 = 最新の日にある台番。最新の機種が続いている区間が current、それより前は past(新しい順)。
// 期間は最新の日を含む「データのある日」の数。差枚の無い日は G 数だけ足す。
export function unitTotals(days, period) {
  const dates = Object.keys(days).sort().slice(-period);
  const segments = new Map();
  for (const date of dates) {
    const noDiff = hasNoDiff(days[date].units);
    for (const u of days[date].units) {
      if (!segments.has(u.unit)) segments.set(u.unit, []);
      const list = segments.get(u.unit);
      let s = list.at(-1);
      if (!s || s.machine !== u.machine) {
        s = { machine: u.machine, from: date, to: date, diff: 0, diffDays: 0, g: 0 };
        list.push(s);
      }
      s.to = date;
      s.g += u.g ?? 0;
      if (!noDiff && u.diff != null) {
        s.diff += u.diff;
        s.diffDays += 1;
      }
    }
  }
  const latest = dates.length ? days[dates.at(-1)].units : [];
  return latest.map((u) => {
    const [current, ...past] = [...segments.get(u.unit)].reverse();
    return { unit: u.unit, current, past };
  }).sort((a, b) => Number(a.unit) - Number(b.unit));
}

const valueOf = (s, metric) => {
  if (metric === 'g') return s.g;
  if (!s.diffDays) return null;
  return metric === 'avg' ? Math.round(s.diff / s.diffDays) || 0 : s.diff;
};

const text = (v, metric) => {
  if (v == null || !Number.isFinite(Number(v))) return '該当なし';
  if (metric === 'g') return `${Number(v).toLocaleString('ja-JP')}G`;
  return `<span class="${v >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`;
};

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

// 仕様書 A-4(T297): 特定日(Nのつく日)に絞った台番末尾ごとの平均差枚。生データの日数だけで数える(実際の日数を書く)
export function tailByDay(days, cond) {
  // cond: 数字 0〜9 = 「Nのつく日」/ 'w0'〜'w6' = 曜日(0=日)。日付は ISO(YYYY-MM-DD)を UTC で曜日にする
  const isWeek = typeof cond === 'string' && cond.startsWith('w');
  const dates = Object.keys(days).sort().filter((d) => (isWeek
    ? new Date(`${d}T00:00:00Z`).getUTCDay() === Number(cond.slice(1))
    : Number(d.slice(8, 10)) % 10 === Number(cond)));
  const tails = Array.from({ length: 10 }, () => ({ sum: 0, n: 0, wins: 0 }));
  for (const date of dates) {
    if (hasNoDiff(days[date].units)) continue;
    for (const u of days[date].units) {
      if (u.diff == null) continue;
      const t = tails[Number(String(u.unit).slice(-1))];
      t.sum += u.diff; t.n += 1; if (u.diff > 0) t.wins += 1;
    }
  }
  return { dates: dates.length, tails };
}

function tailDayBlock(days, cond) {
  const { dates, tails } = tailByDay(days, cond);
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  const chipsHtml = chips('units-tailcond', Array.from({ length: 10 }, (_, i) => [i, `${i}`]), cond)
    + chips('units-tailcond', WEEK.map((w, i) => [`w${i}`, `${w}曜`]), cond);
  const condLabel = typeof cond === 'string' ? `${WEEK[Number(cond.slice(1))]}曜日` : `${cond}のつく日`;
  // 仕様書 A-6: 表だけでなく棒グラフでも見られるよう、平均差枚の横に棒を付ける(台番の表と同じ .unit-bar)
  const avgs = tails.map((t) => (t.n ? Math.round(t.sum / t.n) : null));
  const maxAbs = Math.max(1, ...avgs.map((v) => Math.abs(v ?? 0)));
  const bar = (v) => `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / maxAbs}%"></b></i>`;
  const rows = tails.map((t, i) => [`末尾${i}`,
    t.n ? `${colored(avgs[i])}${bar(avgs[i])}` : '該当なし',
    t.n ? `${Math.round(100 * t.wins / t.n)}%(${t.wins}勝/${t.n}台)` : '該当なし']);
  return `<h3 class="data-sub">特定日 × 台番末尾(${condLabel}・実際の${dates}日分)</h3>${chipsHtml}${
    dates ? table(['台番末尾', '平均差枚', '勝率'], rows) : '<p class="state">該当なし</p>'}`;
}

export function unitTotalCard(days, { period: periodIn = 30, metric = 'diff', order = 'unit', machine = '', unit: unitNo = '', isMember = false, showLock = false, tailCond = 1 } = {}) {
  // 仕様書 C: 左端の「総合」= 手元にある全日数。会員でなければ無料の範囲(30日)まで
  const isAll = periodIn === 'all';
  const period = isAll ? (isMember ? Infinity : Math.max(...FREE_PERIODS)) : periodIn;
  const all = unitTotals(days, period);
  const machines = [...new Set(all.map((u) => u.current.machine))].sort(byKana);
  const byMachine = all.filter((u) => !machine || u.current.machine === machine);
  // 台番での絞り込み(仕様書 C): 機種で絞った中の台番から選ぶ
  const list = byMachine.filter((u) => !unitNo || String(u.unit) === String(unitNo));
  if (order === 'value') {
    list.sort((a, b) => (valueOf(b.current, metric) ?? -Infinity) - (valueOf(a.current, metric) ?? -Infinity));
  }
  const max = Math.max(1, ...list.map((u) => Math.abs(valueOf(u.current, metric) ?? 0)));
  const bar = (v) => `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v ?? 0)) / max}%"></b></i>`;
  const rows = list.map(({ unit, current, past }) => {
    const v = valueOf(current, metric);
    // 入れ替えがあった台は、前の機種の分を下に区切って出す
    const old = past.map((s) => `<small class="unit-past">前: ${escapeHtml(s.machine)}(${md(s.from)}〜${md(s.to)}) ${
      text(valueOf(s, metric), metric)}</small>`).join('');
    const since = past.length ? `<small>${md(current.from)}〜</small>` : '';
    return [escapeHtml(String(unit)), `${text(v, metric)}${bar(v)}`, `${escapeHtml(current.machine)}${since}${old}`];
  });
  const select = `<input type="search" class="filter unit-machine-filter" aria-label="機種名で絞り込む" placeholder="機種名で絞り込む(あいうえお順)" autocomplete="off" enterkeyhint="done">
    <select class="unit-machine" aria-label="機種で絞る" data-all="${escapeHtml(JSON.stringify(machines))}" data-now="${escapeHtml(machine)}">${machineOptions(machines, machine, '')}</select>
    <select class="unit-number" aria-label="台番で絞る"><option value="">すべての台番</option>${byMachine
    .map((u) => `<option value="${escapeHtml(String(u.unit))}"${String(u.unit) === String(unitNo) ? ' selected' : ''}>${escapeHtml(String(u.unit))}番</option>`).join('')}</select>`;
  const controls = chips('units-period', [['all', '総合'], ...PERIODS.map((n) => [n, `${n}日`])], periodIn, isMember ? [] : PAID_PERIODS)
    + chips('units-metric', Object.entries(METRICS), metric)
    + chips('units-order', Object.entries(ORDERS), order) + select;
  // 未課金が90日以上を押したら、表の代わりに有料の枠(ダミー値)を出す
  const lockBody = showLock
    ? table(['台番', METRICS[metric], '機種'], [1, 2, 3].map(() => [
      locked('█', '番', ''), locked('+████', '枚'), locked('██████', '', '')]))
      + paywallBox('90日以上の台番の詳細を見る')
    : null;
  // 台番号の生データは直近30日ほどしか無い。選んだ期間より少ない時は、実際の日数を書く(仕様書 A-7)
  const actual = Math.min(period, Object.keys(days).length);
  const note = isAll
    ? `<p class="state">総合: 実際の日数は${actual}日分です</p>`
    : actual < period
    ? `<p class="state">${period}日を選んでいますが、台番号のデータは実際には${actual}日分です</p>`
    : `<p class="state">実際の日数: ${actual}日分</p>`;
  return card('data', 'unit-totals', `${TITLE}(${ORDERS[order]})`, controls + (lockBody ?? note + (rows.length
    ? table(['台番', METRICS[metric], '機種'], rows)
    : '<p class="state">台番ごとのデータがありません</p>') + (lockBody ? '' : tailDayBlock(days, tailCond))));
}

// host の中にカードを描き、期間・数字・順番・機種の切替をつなぐ(host には1回だけ呼ぶ)
// 30日までは無料。90・180・365日は会員(isMember)だけ。未課金は鍵つきで、押すと有料の枠を出す。
// 90日以上を見せるには、呼ぶ側(store.js)が days にその期間の台番を渡す
export function mountUnitTotals(host, days, { isMember = false, machine = '' } = {}) {
  const state = { tailCond: 1, period: 'all', metric: 'diff', order: 'unit', machine, unit: '', isMember, showLock: false };
  const eff = () => (state.period === 'all' ? (isMember ? Infinity : 30) : state.period);
  const draw = () => {
    // 選んだ機種が今の期間の一覧に無ければ「すべて」に戻す
    if (state.machine && !unitTotals(days, eff()).some((u) => u.current.machine === state.machine)) {
      state.machine = '';
    }
    // 選んだ台番が今の機種・期間の一覧に無ければ「すべて」に戻す
    if (state.unit && !unitTotals(days, eff())
      .some((u) => String(u.unit) === state.unit && (!state.machine || u.current.machine === state.machine))) {
      state.unit = '';
    }
    host.innerHTML = unitTotalCard(days, state);
  };
  host.addEventListener('click', (e) => {
    const button = e.target.closest('.chips--units button');
    if (!button) return;
    const { unitsPeriod, unitsMetric, unitsOrder, unitsTailcond } = button.dataset;
    if (unitsTailcond) state.tailCond = unitsTailcond.startsWith('w') ? unitsTailcond : Number(unitsTailcond);
    if (unitsPeriod) {
      const n = unitsPeriod === 'all' ? 'all' : Number(unitsPeriod);
      if (PAID_PERIODS.includes(n) && !isMember) {
        state.showLock = true;
      } else {
        state.period = n;
        state.showLock = false;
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
