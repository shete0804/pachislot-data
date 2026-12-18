// 月の表(①の「カレンダー」と②の一番上)。日を押すと日ページ(day/?d=)へ。各日に周年の店数と、日ページに並ぶ店数を出す
import { fetchStores } from './api.js';
import { loadClosedSlugs, rankByLast, sortValue } from './daylist.js';
import { fullAverage } from './components.js';
import { isAnniversary, matchingPatterns, pastAnniversaryDates, pastPatternDates, patternsForDate } from './events.js';
import { dayLabel, escapeHtml, signedMai, toISODate } from './format.js';

const FIRST_MONTH = new Date(2019, 0, 1); // 日別の記録があるのは2019年から
const MONTHS_AHEAD = 12;
// 置くページ(直下・date/)によらず同じ日ページへ飛ぶ
const DAY_URL = new URL('../../day/', import.meta.url).pathname;
const pad = (n) => String(n).padStart(2, '0');
const BEST_URL = new URL('../calendar_best.json', import.meta.url);
let bestPromise = null;
const loadBest = () => {
  // 失敗した空の結果を覚えない(「もう一度読み込む」で取り直せるように)
  bestPromise ??= fetch(BEST_URL).then((r) => { if (!r.ok) throw new Error(`calendar_best ${r.status}`); return r.json(); }).then((t) => (t && typeof t === 'object' ? t : {})).catch(() => {
    bestPromise = null;
    return {};
  });
  return bestPromise;
};

const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
const WEEKS = 2; // 週表示は「今日を含む1週間と、次の1週間」

const monthKey = (month) => `${month.getFullYear()}-${pad(month.getMonth() + 1)}`;
const addMonths = (month, n) => new Date(month.getFullYear(), month.getMonth() + n, 1);

// 'YYYY-MM' → その月の1日。読めない・範囲の外なら今月
export function parseMonth(text) {
  const now = new Date();
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(text || '');
  const month = m && new Date(Number(m[1]), Number(m[2]) - 1, 1);
  return month && month >= FIRST_MONTH && month <= addMonths(thisMonth, MONTHS_AHEAD) ? month : thisMonth;
}

// 日曜始まりの週の頭。'YYYY-MM-DD' が読めない・範囲の外なら今日を含む週
export function parseWeek(text) {
  const now = new Date();
  const start = (d) => addDays(d, -d.getDay());
  const thisWeek = start(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
  const date = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const ok = date && toISODate(date) === text && date >= FIRST_MONTH
    && date <= addMonths(new Date(now.getFullYear(), now.getMonth(), 1), MONTHS_AHEAD);
  return ok ? start(date) : thisWeek;
}

function counts(stores, date) {
  let anniv = 0;
  let special = 0;
  for (const store of stores) {
    if (isAnniversary(store, date)) anniv++;
    else special++; // 日ページ(loadDay)と同じ: 周年でない店は全店が対象
  }
  return { anniv, special };
}

// 日ごとの数字(日の画面 daylist.js と同じ計算: rankByLast の結果から、平均差枚=sortValue.avg の最高、直近差枚=sortValue.recent の最高)
function recentValue(store, date) {
  const s = store.store || store; // rankByLast の結果(store を持つ)でも店そのものでも受ける
  if (!isAnniversary(s, date) && !matchingPatterns(s.event_days, date).length) return null;
  return sortValue.recent(store);
}

const dayStats = new Map(); // 'YYYY-MM-DD' → { avg, recent }
const dayLoads = new Map(); // 同じ日の読み込みを繰り返さない(失敗は覚えない)
function loadDayStat(stores, date, closed, pref) {
  const iso = toISODate(date);
  const nowDay = new Date();
  // 県ごとに分ける(県を切り替えても前の県の数字を出さない)。日をまたぐと「昨日以前」の扱いが変わるので、その区別も入れる
  const key = `${pref}|${iso}|${date < new Date(nowDay.getFullYear(), nowDay.getMonth(), nowDay.getDate()) ? 'p' : 'f'}`;
  if (!dayLoads.has(key)) {
    // 日の画面(daylist.js)と同じ: 店×その日の全条件の行。周年の店は周年の行。1行の条件は1つ(rowCond)
    // rankByLast は店(slug)ごとに1行の作りなので、条件ごとに行の組を作って別々に集計し、あとで合わせる
    const open = stores.filter((s) => !closed.has(s.slug));
    const groups = [open.filter((s) => isAnniversary(s, date)).map((s) => ({ store: s, anniv: true, patterns: matchingPatterns(s.event_days, date), rowCond: null }))];
    patternsForDate(date).forEach((c) => groups.push(open.filter((s) => !isAnniversary(s, date)).map((s) => ({ store: s, anniv: false, patterns: [c], rowCond: c }))));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    // 日の画面(daylist.js loadDay)と同じ: 昨日以前の日はその日を含める(起点を翌日にする)。今日以降は今まで通り
    const isPast = date < today;
    const baseDate = date > today ? today : isPast ? new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1) : date;
    const annivDates = pastAnniversaryDates(date);
    groups.forEach((g) => g.forEach((t) => { t.pastDates = t.anniv ? (isPast ? [iso, ...annivDates] : annivDates) : pastPatternDates([t.rowCond], baseDate, 6); }));
    dayLoads.set(key, Promise.all(groups.filter((g) => g.length).map((g) => rankByLast(g, baseDate))).then((lists) => {
      const ranked = lists.flat(); // 店×全条件の行(1位の行は下で平均差枚の最高から選ぶ)
      // 日の画面(loadDay)と同じ: その日の差枚が無い店は古い日で代用せず「データなし」にして順位から外す
      if (isPast) {
        ranked.forEach((t) => { t.noData = !(t.last && t.last.date === iso && Number.isFinite(Number(t.last.avg_diff)) && t.last.avg_diff !== null); });
      }
      const top = (get) => ranked.reduce((p, t) => {
        const v = get(t);
        return Number.isFinite(v) && (p == null || v > p) ? v : p;
      }, null);
      // 平均差枚は日の画面の並びと同じ除外(sortValue.avg)のうえで、カードに出る丸めた平均(fullAverage)の最高
      const avgOf = (t) => (sortValue.avg(t) == null ? null : fullAverage(t.recent || []));
      // 直近差枚は、日の画面で1位に出る店(平均差枚が最高の店)の「前回の差枚」。全店の前回の最高にすると、同じ店の値が日をまたいで固定される
      const first = ranked.reduce((p, t) => {
        const v = avgOf(t);
        return Number.isFinite(v) && (p == null || v > p.v) ? { v, t } : p;
      }, null);
      dayStats.set(key, { avg: top(avgOf), recent: first ? sortValue.recent(first.t) : null });
    }).catch((error) => { dayLoads.delete(key); console.error(error); }));
  }
  return dayLoads.get(key);
}
async function loadDayStats(stores, dates, onEach, pref) {
  const closed = await loadClosedSlugs();
  const queue = [...dates];
  const worker = async () => {
    while (queue.length) { await loadDayStat(stores, queue.shift(), closed, pref); onEach?.(); }
  };
  await Promise.all([worker(), worker(), worker()]);
}

function cell(date, today, stores, best, withMonth, kind, pref) {
  const { anniv, special } = stores ? counts(stores, date) : { anniv: 0, special: 0 };
  const recent = kind === 'recent';
  const iso = toISODate(date);
  const nd = new Date();
  const stat = stores ? dayStats.get(`${pref}|${iso}|${date < new Date(nd.getFullYear(), nd.getMonth(), nd.getDate()) ? 'p' : 'f'}`) : null;
  const top = stat ? (recent ? stat.recent : stat.avg) : null;
  const topText = top == null ? '' : signedMai(top);
  const label = `${dayLabel(date)}${anniv ? ` 周年${anniv}店` : ''}${special ? ` 特定${special}店` : ''}${topText ? ` ${recent ? '直近差枚' : '平均差枚'}${topText}` : ''}`;
  return `<a class="cal__day${iso === today ? ' cal__day--today' : ''}" href="${DAY_URL}?d=${iso}" aria-label="${label}">
      <b>${withMonth ? `${date.getMonth() + 1}/` : ''}${date.getDate()}</b>
      ${/* 周年・特定・前回最高の3段は、無い日も空欄で場所を取り、どの日も同じ高さ・同じ行にそろえる */''}
      ${anniv ? `<span class="cal__anniv">周年${anniv}店</span>` : '<span class="cal__anniv cal__blank" aria-hidden="true">&nbsp;</span>'}
      ${special ? `<span class="cal__all">特定${special}店</span>` : '<span class="cal__all cal__blank" aria-hidden="true">&nbsp;</span>'}
      ${top == null ? '<span class="cal__top cal__blank" aria-hidden="true">&nbsp;</span>' : `<span class="cal__top ${Number(top) >= 0 ? 'cal__top--plus' : 'cal__top--minus'}">${topText.replace('枚', '')}</span>`}
    </a>`;
}

// box の中身を描く関数を返す。onMonth は月送りを押したときに呼ぶ
// onMonth(月 'YYYY-MM' または null=週表示へ戻る)・onWeek(週の頭 'YYYY-MM-DD')。onWeek を渡すと render の第3引数(週の頭)で週表示にできる
export function calendarView(box, onMonth, onWeek) {
  const cache = new Map(); // 県ごとの店の一覧(月を送るたびに読み直さない)
  let seq = 0;
  let best = null;
  let kind = 'avg'; // 3段目の数字: avg=平均差枚 / recent=直近差枚(月送り・週表示でも保つ)

  const storesOf = (pref) => {
    if (!cache.has(pref)) {
      cache.set(pref, fetchStores(pref).catch((error) => {
        cache.delete(pref);
        throw error;
      }));
    }
    return cache.get(pref);
  };

  function draw(pref, month, stores, failed, week) {
    const now = new Date();
    const today = toISODate(now);
    const last = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), MONTHS_AHEAD);
    const state = failed
      ? '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>'
      : (stores ? '' : '<p class="state">読み込み中…</p>');
    const dow = ['日', '月', '火', '水', '木', '金', '土'].map((d) => `<span class="cal__dow">${d}</span>`).join('');
    let head;
    let body;
    if (week) {
      const days = Array.from({ length: WEEKS * 7 }, (_, i) => addDays(week, i));
      const lastDay = days[days.length - 1];
      const prev = addDays(week, -7);
      const next = addDays(week, 7);
      head = `
      <div class="date-nav cal-nav cal-nav--week">
        <button type="button" data-week="${toISODate(prev)}"${addDays(week, -1) < FIRST_MONTH ? ' disabled' : ''}>← 前の週</button>
        <h3 class="cal-nav__title">${week.getMonth() + 1}/${week.getDate()}~${lastDay.getMonth() + 1}/${lastDay.getDate()}</h3>
        <button type="button" data-week="${toISODate(next)}"${addDays(next, WEEKS * 7 - 1) > addDays(last, 31) ? ' disabled' : ''}>次の週 →</button>
      </div>`;
      body = `${dow}${days.map((d, i) => cell(d, today, stores, best, i === 0 || d.getDate() === 1, kind, pref)).join('')}`;
    } else {
      const total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const cells = Array.from({ length: total }, (_, i) => cell(
        new Date(month.getFullYear(), month.getMonth(), i + 1), today, stores, best, false, kind, pref,
      ));
      head = `
      <div class="date-nav cal-nav">
        <button type="button" data-step="-1"${month <= FIRST_MONTH ? ' disabled' : ''}>← 前の月</button>
        <h2 class="cal-nav__title">${month.getFullYear()}年${month.getMonth() + 1}月</h2>
        <button type="button" data-step="1"${month >= last ? ' disabled' : ''}>次の月 →</button>
      </div>`;
      body = `${dow}${'<span></span>'.repeat(month.getDay())}${cells.join('')}`;
    }
    const picker = `<div class="cal-select-wrap"><select class="cal-select" aria-label="カレンダーの数字の切り替え(${kind === 'recent' ? '直近差枚' : '平均差枚'})">
        <option value="avg"${kind === 'recent' ? '' : ' selected'}>平均差枚</option>
        <option value="recent"${kind === 'recent' ? ' selected' : ''}>直近差枚</option></select></div>`;
    box.innerHTML = `
      ${head}
      ${picker}
      <div class="cal${week ? ' cal--week' : ''}">${body}</div>
      ${week ? '<button type="button" class="more-button" data-more>もっと見る(1か月分)</button>' : (onWeek ? '<button type="button" class="more-button" data-back>← 2週間の表示に戻る</button>' : '')}
      ${state}`;
    box.querySelector('.cal-select')?.addEventListener('change', (e) => {
      kind = e.target.value === 'recent' ? 'recent' : 'avg';
      draw(pref, month, stores, failed, week);
    });
    box.querySelectorAll('[data-step]').forEach((button) => button.addEventListener('click', () => {
      onMonth?.(monthKey(addMonths(month, Number(button.dataset.step))));
    }));
    box.querySelectorAll('[data-week]').forEach((button) => button.addEventListener('click', () => onWeek?.(button.dataset.week)));
    box.querySelector('[data-more]')?.addEventListener('click', () => onMonth?.(monthKey(addDays(week, 3))));
    box.querySelector('[data-back]')?.addEventListener('click', () => onMonth?.(null));
    box.querySelector('#retry')?.addEventListener('click', () => render(pref, month, week));
  }

  // 日は読み込みを待たずに押せる。店数は読めたら足す。後から呼んだ分が勝つ
  async function render(pref, month, week) {
    const mine = ++seq;
    draw(pref, month, null, false, week);
    try {
      const [allStores, table, closed] = await Promise.all([storesOf(pref), loadBest(), loadClosedSlugs()]);
      best = table;
      // 日ページに並ぶ店と同じ数にそろえる(閉店の店は店数に入れない)
      const stores = allStores.filter((s) => !closed.has(s.slug));
      if (mine !== seq) return;
      draw(pref, month, stores, false, week);
      const shown = week
        ? Array.from({ length: WEEKS * 7 }, (_, i) => addDays(week, i))
        : Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1));
      await loadDayStats(stores, shown, () => { if (mine === seq) draw(pref, month, stores, false, week); }, pref);
    } catch (error) {
      console.error(error);
      if (mine === seq) draw(pref, month, null, true, week);
    }
  }

  return render;
}
