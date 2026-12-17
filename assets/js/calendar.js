// 月の表(①の「カレンダー」と②の一番上)。日を押すと日ページ(day/?d=)へ。各日に周年の店数と、日ページに並ぶ店数を出す
import { fetchDays, fetchStores } from './api.js';
import { isAnniversary, matchingPatterns, pastAnniversaryDates } from './events.js';
import { dayLabel, escapeHtml, signedMai, toISODate, toMMDD } from './format.js';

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

// 数として読める値だけ(null・空文字・文字の「取れていない」を 0枚 に数えない)
const isNum = (v) => v != null && v !== '' && typeof v !== 'boolean' && Number.isFinite(Number(v));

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
    else if (matchingPatterns(store.event_days, date).length) special++;
  }
  return { anniv, special };
}

// 周年の店の前回の数字('slug|月日' → 平均差枚)。直近分だけの表(calendar_best)には前の年が無い店が多いので、店のカードと同じ公開データから読む
const annivPrev = new Map();
const annivLoads = new Map(); // 同じ日の読み込みを繰り返さない(失敗は覚えない)
function loadAnnivPrev(stores, dates) {
  return Promise.all(dates.map((date) => {
    const hit = stores.filter((store) => isAnniversary(store, date)).map((store) => store.slug);
    if (!hit.length) return null;
    const key = `${toISODate(date)}|${hit.join(',')}`;
    if (!annivLoads.has(key)) {
      annivLoads.set(key, fetchDays(hit, pastAnniversaryDates(date)).then((rows) => {
        const latest = new Map();
        for (const row of rows) if (!latest.has(row.slug) || row.date > latest.get(row.slug).date) latest.set(row.slug, row);
        for (const [slug, row] of latest) annivPrev.set(`${slug}|${toMMDD(date)}`, row.avg_diff);
      }).catch((error) => { annivLoads.delete(key); console.error(error); }));
    }
    return annivLoads.get(key);
  }));
}

// その日に当たる店ごとに「前回」の値(周年は前回の同じ月日、特定日は前回の当たった日)を出し、一番高いものを返す
function topValue(stores, date, best) {
  const key = toMMDD(date);
  let top = null;
  const take = (value) => {
    if (isNum(value) && (top == null || Number(value) > Number(top))) top = value; // NaN を「前回最高」に出さない
  };
  for (const store of stores) {
    const data = best[store.slug];
    if (isAnniversary(store, date)) {
      const prev = annivPrev.get(`${store.slug}|${key}`);
      take(isNum(prev) ? prev : data?.m?.[key]); // 前回が空(null)なら直近表へ戻る
    }
    if (data && matchingPatterns(store.event_days, date).length) take(lastPatternValue(store, data.r, date));
  }
  return top;
}

// 店の直近の記録(古い順に並んでいる。後ろ=新しい方から探す)から、その日より前で特定日に当たった一番新しい日の値
function lastPatternValue(store, rows, date) {
  if (!Array.isArray(rows)) return null; // r(直近の記録)が無い店のデータで、カレンダー全体が落ちない
  for (let i = rows.length - 1; i >= 0; i--) {
    if (!Array.isArray(rows[i])) continue; // 行が欠けても落ちない
    const [iso, avg] = rows[i];
    if (typeof iso !== 'string') continue; // 日付が欠けた行で落ちない
    const [y, m, d] = iso.split('-').map(Number);
    const past = new Date(y, m - 1, d);
    if (past < new Date(date.getFullYear(), date.getMonth(), date.getDate()) && matchingPatterns(store.event_days, past).length) {
      return avg;
    }
  }
  return null;
}

// その日に当たる店の、直近の記録(calendar_best の r の一番新しい行。その日より前)の最高値
function recentValue(stores, date, best) {
  let top = null;
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  for (const store of stores) {
    if (!isAnniversary(store, date) && !matchingPatterns(store.event_days, date).length) continue;
    const rows = best[store.slug]?.r;
    if (!Array.isArray(rows)) continue;
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!Array.isArray(rows[i]) || typeof rows[i][0] !== 'string') continue;
      const [y, m, d] = rows[i][0].split('-').map(Number);
      if (new Date(y, m - 1, d) >= day) continue;
      const value = rows[i][1];
      if (isNum(value) && (top == null || Number(value) > Number(top))) top = value;
      break;
    }
  }
  return top;
}

function cell(date, today, stores, best, withMonth, kind) {
  const { anniv, special } = stores ? counts(stores, date) : { anniv: 0, special: 0 };
  const recent = kind === 'recent';
  const top = stores && best ? (recent ? recentValue(stores, date, best) : topValue(stores, date, best)) : null;
  const iso = toISODate(date);
  const topText = top == null ? '' : signedMai(top);
  const label = `${dayLabel(date)}${anniv ? ` 周年${anniv}店` : ''}${special ? ` 特定${special}店` : ''}${topText ? ` ${recent ? '直近差枚' : '前回最高'}${topText}` : ''}`;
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
      body = `${dow}${days.map((d, i) => cell(d, today, stores, best, i === 0 || d.getDate() === 1, kind)).join('')}`;
    } else {
      const total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const cells = Array.from({ length: total }, (_, i) => cell(
        new Date(month.getFullYear(), month.getMonth(), i + 1), today, stores, best, false, kind,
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
      const [stores, table] = await Promise.all([storesOf(pref), loadBest()]);
      best = table;
      if (mine !== seq) return;
      draw(pref, month, stores, false, week);
      const shown = week
        ? Array.from({ length: WEEKS * 7 }, (_, i) => addDays(week, i))
        : Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1));
      await loadAnnivPrev(stores, shown);
      if (mine === seq) draw(pref, month, stores, false, week);
    } catch (error) {
      console.error(error);
      if (mine === seq) draw(pref, month, null, true, week);
    }
  }

  return render;
}
