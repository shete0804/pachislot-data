// 店ページの台番号タブ: 台番別の累計(無料の見本。ログイン不要)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days = {日付: {units}} を受け取って描くだけで、ここではデータを読まない。会員確認なしで呼んでよい
// (台番号の末尾×日付末尾の分析は別ファイルで有料のまま)。
import { escapeHtml, nameText, signedMai } from '../format.js';
import { paywallBox } from '../paywall.js';
import { matchingPatterns } from '../events.js';
import { byKana, fold, tokensOf } from '../search.js';
import { hasNoDiff } from './store-day-machines.js';
import { tailChart, unitChart } from './store-day-chart.js';

// 台番号まわりのタブ名は、ここ1か所が本体(カッコ・番号の例なしの1行)。他のファイルはここを読む
export const TAB_NAMES = { units: '🔢 台番号分析', tailMatrix: '🔢 末尾×日付', dent: '📉 へこみ台', daiban: '🔢 台番の詳細' };
import { card, colored, locked, table } from './store-parts.js';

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

// 長い表は最初の FIRST_ROWS 行だけ出し、残りは開閉に入れる。残りが1件以下なら開閉にせず全部出す(store-kishu.js と同じ判定)
const FIRST_ROWS = 10;
const longTable = (head, rows) => (rows.length - FIRST_ROWS <= 1
  ? table(head, rows)
  : `${table(head, rows.slice(0, FIRST_ROWS))}<details class="more-rows"><summary class="more-button">残り${rows.length - FIRST_ROWS}件を見る</summary>${table(head, rows.slice(FIRST_ROWS))}</details>`);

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

// 台の入れ替え(site_structure_plan.md 17章): 機種が変わった所で区切り、またいで足さない。
// 今の台 = 最新の日にある台番。最新の機種が続いている区間が current、それより前は past(新しい順)。
// 期間は最新の日を含む「データのある日」の数。差枚の無い日は G 数だけ足す。
const unitsOf = (days, date) => (Array.isArray(days?.[date]?.units) ? days[date].units : []); // units が欠けた日で落ちない(store-tail-matrix.js と同じ扱い)

export function unitTotals(days, period) {
  const dates = Object.keys(days).sort().filter((d) => unitsOf(days, d).length > 0).slice(-period); // 最新日の units が空でも表が丸ごと空にならない(上の「データのある日」の数え方)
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
    return { unit: u.unit, current, past };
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

// 仕様書 A-4(T297): 特定日(Nのつく日)に絞った台番号の末尾ごとの平均差枚。生データの日数だけで数える(実際の日数を書く)
export function tailByDay(days, cond, eventDays = '') {
  // cond: 数字 0〜9 = 「Nのつく日」/ 'w0'〜'w6' = 曜日(0=日)/ 's' = この店の登録された特定日(eventDays の表記に当たる日)
  // 日付は ISO(YYYY-MM-DD)を UTC で曜日にする
  const isWeek = typeof cond === 'string' && cond.startsWith('w');
  const dates = Object.keys(days).sort().filter((d) => (cond === 's'
    ? Boolean(eventDays) && matchingPatterns(eventDays, new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)))).length > 0
    : isWeek
    ? new Date(`${d}T00:00:00Z`).getUTCDay() === Number(cond.slice(1))
    : Number(d.slice(8, 10)) % 10 === Number(cond)));
  const tails = Array.from({ length: 10 }, () => ({ sum: 0, n: 0, wins: 0, dayN: 0, dayWins: 0 }));
  let usedDays = 0; // 差枚が入っていない日は数えない(見出しの「N日分」を、表に入った日数と合わせる)
  for (const date of dates) {
    if (hasNoDiff(unitsOf(days, date))) continue;
    usedDays += 1;
    const daySum = Array.from({ length: 10 }, () => null); // その日の末尾ごとの差枚合計(仕様書 A-2: 勝率は日数ベースの「n%(n勝/n日)」)
    for (const u of unitsOf(days, date)) {
      if (u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff))) continue; // 数でない差枚で平均が NaN にならないように
      if (!/\d$/.test(String(u.unit ?? ''))) continue; // 台番が空文字だと Number('')=0 で「末尾0」に混ざるので、末尾が数字の台だけ数える
      const t = tails[Number(String(u.unit).slice(-1))];
      if (!t) continue; // 台番の末尾が数字でない台は数えない(落ちない)
      const diff = Number(u.diff); // 文字の数でも足し算が文字つなぎにならない
      t.sum += diff; t.n += 1; if (diff > 0) t.wins += 1;
      const k = Number(String(u.unit).slice(-1));
      daySum[k] = (daySum[k] ?? 0) + diff;
    }
    daySum.forEach((v, k) => { if (v != null) { tails[k].dayN += 1; if (v > 0) tails[k].dayWins += 1; } });
  }
  return { dates: usedDays, tails };
}

function tailDayBlock(days, cond, eventDays = '') {
  const { dates, tails } = tailByDay(days, cond, eventDays);
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  // Nのつく日はボタン列でなくプルダウン1つ(T1027)。曜日・特定日も同じ選択に入れる
  const opt = (v, l) => `<option value="${v}"${String(v) === String(cond) ? ' selected' : ''}>${l}</option>`;
  const chipsHtml = `<select class="units-tailcond-select" aria-label="Nのつく日・曜日" style="width:100%;max-width:100%;min-height:44px;font-size:16px">${
    (eventDays ? opt('s', '★ 特定日') : '')
    + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => opt(i, `${i}のつく日`)).join('')
    + WEEK.map((w, i) => opt(`w${i}`, `${w}曜日`)).join('')}</select>`;
  const condLabel = cond === 's' ? `特定日(${escapeHtml(eventDays)})` : typeof cond === 'string' ? `${WEEK[Number(cond.slice(1))]}曜日` : `${cond}のつく日`;
  // 仕様書 A-6: 表だけでなく棒グラフでも見られるよう、平均差枚の横に棒を付ける(台番の表と同じ .unit-bar)
  const avgs = tails.map((t) => (t.n ? Math.round(t.sum / t.n) : null));
  const maxAbs = Math.max(1, ...avgs.map((v) => Math.abs(v ?? 0)));
  const bar = (v) => `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / maxAbs}%"></b></i>`;
  const rows = tails.map((t, i) => [`末尾${i}`,
    t.n ? `${colored(avgs[i])}${bar(avgs[i])}` : '該当なし',
    t.dayN ? `${Math.round(100 * t.dayWins / t.dayN)}%<small>(${t.dayWins}勝/${t.dayN}日)</small>` : '該当なし']); // 他の表と同じ <small> 書き(375pxで括弧が折り返せる) // 日ごとの末尾合計がプラスの日を勝ち日にする
  return `<h3 class="data-sub">特定日 × 台番号の末尾(${condLabel}・${dates}日分)</h3>${chipsHtml}${
    dates ? table(['台番号の末尾', '平均差枚', '勝率'], rows) : '<p class="state">該当なし</p>'}`;
}

// 仕様書 C(T351): 台番 × 日付末尾。選んだ1台の、日付の末尾(0〜9)ごとの平均差枚・勝率。生データにある日数だけで数える
export function unitByDateDigit(days, unitNo) {
  const digits = Array.from({ length: 10 }, () => ({ sum: 0, n: 0, wins: 0 }));
  for (const date of Object.keys(days).sort()) {
    if (hasNoDiff(unitsOf(days, date))) continue;
    const u = unitsOf(days, date).find((x) => String(x.unit) === String(unitNo));
    if (!u || u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff))) continue; // 空文字を 0枚 に数えない
    const t = digits[Number(date.slice(8, 10)) % 10];
    const diff = Number(u.diff);
    t.sum += diff; t.n += 1; if (diff > 0) t.wins += 1;
  }
  return digits;
}

function unitDigitBlock(days, unitNo) {
  const digits = unitByDateDigit(days, unitNo);
  const total = digits.reduce((s, t) => s + t.n, 0);
  const avgs = digits.map((t) => (t.n ? Math.round(t.sum / t.n) : null));
  const maxAbs = Math.max(1, ...avgs.map((v) => Math.abs(v ?? 0)));
  const bar = (v) => `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / maxAbs}%"></b></i>`;
  const rows = digits.map((t, i) => [`${i}のつく日`,
    t.n ? `${colored(avgs[i])}${bar(avgs[i])}` : '該当なし',
    t.n ? `${Math.round(100 * t.wins / t.n)}%<small>(${t.wins}勝/${t.n}日)</small>` : '該当なし']);
  return `<h3 class="data-sub">${escapeHtml(String(unitNo))}番 × 日付末尾(${total}日分)</h3>${
    total ? table(['日付末尾', '平均差枚', '勝率'], rows) : '<p class="state">該当なし</p>'}`;
}

// 仕様書 C(T391): 台番 × 曜日。選んだ1台の、曜日(日〜土)ごとの平均差枚・勝率。生データにある日数だけで数える
export function unitByWeekday(days, unitNo) {
  const week = Array.from({ length: 7 }, () => ({ sum: 0, n: 0, wins: 0 }));
  for (const date of Object.keys(days).sort()) {
    if (hasNoDiff(unitsOf(days, date))) continue;
    const u = unitsOf(days, date).find((x) => String(x.unit) === String(unitNo));
    if (!u || u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff))) continue;
    const t = week[new Date(`${date}T00:00:00Z`).getUTCDay()];
    const diff = Number(u.diff);
    t.sum += diff; t.n += 1; if (diff > 0) t.wins += 1;
  }
  return week;
}

function unitWeekdayBlock(days, unitNo) {
  const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
  const week = unitByWeekday(days, unitNo);
  const total = week.reduce((s, t) => s + t.n, 0);
  const avgs = week.map((t) => (t.n ? Math.round(t.sum / t.n) : null));
  const maxAbs = Math.max(1, ...avgs.map((v) => Math.abs(v ?? 0)));
  const bar = (v) => `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / maxAbs}%"></b></i>`;
  const rows = week.map((t, i) => [`${WEEK[i]}曜日`,
    t.n ? `${colored(avgs[i])}${bar(avgs[i])}` : '該当なし',
    t.n ? `${Math.round(100 * t.wins / t.n)}%<small>(${t.wins}勝/${t.n}日)</small>` : '該当なし']);
  return `<h3 class="data-sub">${escapeHtml(String(unitNo))}番 × 曜日(${total}日分)</h3>${
    total ? table(['曜日', '平均差枚', '勝率'], rows) : '<p class="state">該当なし</p>'}`;
}

export function unitTotalCard(days, { period: periodIn = 30, metric = 'diff', order = 'unit', machine = '', unit: unitNo = '', isMember = false, showLock = false, tailCond = 1, view = 'table', eventDays = '' } = {}) {
  // 仕様書 C: 左端の「総合」= 手元にある全日数。会員でなければ無料の範囲(30日)まで
  const isAll = periodIn === 'all';
  const period = isAll ? (isMember ? Infinity : Math.max(...FREE_PERIODS)) : periodIn;
  const all = unitTotals(days, period);
  const machines = [...new Set(all.map((u) => u.current.machine).filter((m) => m != null && m !== ''))].sort(byKana); // 機種名が欠けた台で空欄・「undefined」の選択肢を作らない
  const byMachine = all.filter((u) => !machine || u.current.machine === machine);
  // 台番での絞り込み(仕様書 C): 機種で絞った中の台番から選ぶ
  const list = byMachine.filter((u) => !unitNo || String(u.unit) === String(unitNo));
  if (order === 'value') {
    list.sort((a, b) => { const x = valueOf(a.current, metric) ?? -Infinity; const y = valueOf(b.current, metric) ?? -Infinity; return x === y ? 0 : y - x; }); // 値なし同士(-Infinity - -Infinity)が NaN にならない
  }
  const max = Math.max(1, ...list.map((u) => { const x = Number(valueOf(u.current, metric)); return Number.isFinite(x) ? Math.abs(x) : 0; })); // 非数で NaN にしない
  const bar = (v) => (v == null || !Number.isFinite(Number(v)) ? '' // 値が無い行に空の棒を出さない
    : `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / max}%"></b></i>`);
  const rows = list.map(({ unit, current, past }) => {
    const v = valueOf(current, metric);
    // 入れ替えがあった台は、前の機種の分を下に区切って出す
    const old = past.map((s) => `<small class="unit-past">前: ${nameText(s.machine)}(${md(s.from)}〜${md(s.to)}) ${
      text(valueOf(s, metric), metric)}</small>`).join('');
    const since = past.length ? `<small>${md(current.from)}〜</small>` : '';
    return [nameText(unit), `${text(v, metric)}${bar(v)}`, `${nameText(current.machine)}${since}${old}`];
  });
  const select = `<input type="search" class="filter unit-machine-filter" aria-label="機種名で絞り込む" placeholder="機種名で絞り込む(あいうえお順)" autocomplete="off" enterkeyhint="done">
    <select class="unit-machine" aria-label="機種で絞る" data-all="${escapeHtml(JSON.stringify(machines))}" data-now="${escapeHtml(machine)}">${machineOptions(machines, machine, '')}</select>
    <select class="unit-number" aria-label="台番で絞る"><option value="">すべての台番</option>${byMachine
    .filter((u) => u.unit != null && u.unit !== '') // 台番が欠けた台で「undefined番」を出さない
    .map((u) => `<option value="${escapeHtml(String(u.unit))}"${String(u.unit) === String(unitNo) ? ' selected' : ''}>${escapeHtml(String(u.unit))}番</option>`).join('')}</select>`;
  const controls = chips('units-view', [['table', '表'], ['chart', 'グラフ']], view)
    + chips('units-period', [['all', '総合'], ...PERIODS.map((n) => [n, `${n}日`])], periodIn, isMember ? [] : PAID_PERIODS)
    + chips('units-metric', Object.entries(METRICS), metric)
    + chips('units-order', Object.entries(ORDERS), order) + select;
  // 未課金が90日以上を押したら、表の代わりに有料の枠(ダミー値)を出す
  const lockBody = showLock
    ? table(['台番', METRICS[metric], '機種'], [1, 2, 3].map(() => [
      locked('█', '番', ''), locked('+████', '枚'), locked('██████', '', '')]))
      + paywallBox('90日以上の台番の詳細を見る')
    : null;
  // 台番号の生データは直近30日ほどしか無い。選んだ期間より少ない時は、実際の日数を書く(仕様書 A-7)
  const actual = Object.keys(days).sort().filter((d) => unitsOf(days, d).length > 0).slice(-period).length; // 表(unitTotals)と同じ「直近 period 日のうち台のある日」だけ数える
  // 仕様書 2026-12-15「注釈・言い訳の文は入れない」: どの期間でも実際の日数だけを同じ形で書く
  const note = actual > 0 ? `<p class="state">${actual}日分</p>` : ''; // 0日のとき「0日分」と、下の「台番ごとのデータがありません」が食い違わない
  // グラフ: 台番ごと・末尾ごとの1台1日の平均差枚(差枚のある台だけ)
  const chartList = list.filter((u) => u.current.diffDays)
    .map((u) => ({ unit: u.unit, diff: Math.round(u.current.diff / u.current.diffDays) }))
    .sort((a, b) => Number(a.unit) - Number(b.unit));
  if (view === 'chart' && !lockBody) {
    return card('data', 'unit-totals', TITLE, controls + note + (chartList.length
      ? `<h3 class="data-sub">台ごとの平均差枚</h3>${unitChart(chartList)}${tailChart(chartList)}`
      : '<p class="state">該当なし</p>')
      // 仕様書 C・A-4: 台番×日付末尾・特定日×台番号の末尾は、グラフ表示でも棒つきで見られるようにする(表表示と同じ中身)
      + (unitNo ? unitDigitBlock(days, unitNo) + unitWeekdayBlock(days, unitNo) : '') + tailDayBlock(days, tailCond, eventDays));
  }
  return card('data', 'unit-totals', TITLE, controls + (lockBody ?? note + (rows.length
    ? longTable(['台番', METRICS[metric], '機種'], rows)
    : '<p class="state">台番ごとのデータがありません</p>') + (unitNo ? unitDigitBlock(days, unitNo) + unitWeekdayBlock(days, unitNo) : '') + (lockBody ? '' : tailDayBlock(days, tailCond, eventDays))));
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
  const state = { eventDays, tailCond: 1, period: 'all', view: 'table', metric: 'diff', order: 'unit', machine, unit: '', isMember, showLock: false };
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
    const { unitsView, unitsPeriod, unitsMetric, unitsOrder, unitsTailcond } = button.dataset;
    if (unitsTailcond) state.tailCond = (unitsTailcond.startsWith('w') || unitsTailcond === 's') ? unitsTailcond : Number(unitsTailcond);
    if (unitsPeriod) {
      const n = unitsPeriod === 'all' ? 'all' : Number(unitsPeriod);
      if (PAID_PERIODS.includes(n) && !isMember) {
        state.showLock = true;
      } else {
        state.period = n;
        state.showLock = false;
      }
    }
    if (unitsView) state.view = unitsView;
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
    if (e.target.matches('.units-tailcond-select')) {
      const v = e.target.value;
      state.tailCond = (v.startsWith('w') || v === 's') ? v : Number(v);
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
