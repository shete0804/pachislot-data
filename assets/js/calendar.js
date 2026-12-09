// 月の表(①の「カレンダー」と②の一番上)。日を押すと日ページ(day/?d=)へ。各日に周年の店数と、日ページに並ぶ店数を出す
import { fetchStores } from './api.js';
import { isAnniversary, matchingPatterns } from './events.js';
import { dayLabel, escapeHtml, signedMai, toISODate, toMMDD } from './format.js';

const FIRST_MONTH = new Date(2019, 0, 1); // 日別の記録があるのは2019年から
const MONTHS_AHEAD = 12;
// 置くページ(直下・date/)によらず同じ日ページへ飛ぶ
const DAY_URL = new URL('../../day/', import.meta.url).pathname;
const pad = (n) => String(n).padStart(2, '0');
const BEST_URL = new URL('../calendar_best.json', import.meta.url);
let bestPromise = null;
const loadBest = () => {
  bestPromise ??= fetch(BEST_URL).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return bestPromise;
};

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

function counts(stores, date) {
  let anniv = 0;
  let special = 0;
  for (const store of stores) {
    if (isAnniversary(store, date)) anniv++;
    else if (matchingPatterns(store.event_days, date).length) special++;
  }
  return { anniv, special };
}

// その日に当たる店ごとに「前回」の値(周年は前回の同じ月日、特定日は前回の当たった日)を出し、一番高いものを返す
function topValue(stores, date, best) {
  const key = toMMDD(date);
  let top = null;
  const take = (value) => {
    if (value != null && (top == null || value > top)) top = value;
  };
  for (const store of stores) {
    const data = best[store.slug];
    if (!data) continue;
    if (isAnniversary(store, date)) take(data.m?.[key]);
    if (matchingPatterns(store.event_days, date).length) take(lastPatternValue(store, data.r, date));
  }
  return top;
}

// 店の直近の記録(新しい順)から、その日より前で特定日に当たった一番新しい日の値
function lastPatternValue(store, rows, date) {
  for (let i = rows.length - 1; i >= 0; i--) {
    const [iso, avg] = rows[i];
    const [y, m, d] = iso.split('-').map(Number);
    const past = new Date(y, m - 1, d);
    if (past < new Date(date.getFullYear(), date.getMonth(), date.getDate()) && matchingPatterns(store.event_days, past).length) {
      return avg;
    }
  }
  return null;
}

function cell(date, today, stores, best) {
  const { anniv, special } = stores ? counts(stores, date) : { anniv: 0, special: 0 };
  const top = stores && best ? topValue(stores, date, best) : null;
  const iso = toISODate(date);
  const topText = top == null ? '' : signedMai(top);
  const label = `${dayLabel(date)}${anniv ? ` 周年${anniv}店` : ''}${special ? ` 特定${special}店` : ''}${topText ? ` 前回最高${topText}` : ''}`;
  return `<a class="cal__day${iso === today ? ' cal__day--today' : ''}" href="${DAY_URL}?d=${iso}" aria-label="${label}">
      <b>${date.getDate()}</b>
      ${anniv ? `<span class="cal__anniv">周年${anniv}店</span>` : ''}
      ${special ? `<span class="cal__all">特定${special}店</span>` : ''}
      ${top == null ? '' : `<span class="cal__top ${top >= 0 ? 'cal__top--plus' : 'cal__top--minus'}">${topText}</span>`}
    </a>`;
}

// box の中身を描く関数を返す。onMonth は月送りを押したときに呼ぶ
export function calendarView(box, onMonth) {
  const cache = new Map(); // 県ごとの店の一覧(月を送るたびに読み直さない)
  let seq = 0;
  let best = null;

  const storesOf = (pref) => {
    if (!cache.has(pref)) {
      cache.set(pref, fetchStores(pref).catch((error) => {
        cache.delete(pref);
        throw error;
      }));
    }
    return cache.get(pref);
  };

  function draw(pref, month, stores, failed) {
    const now = new Date();
    const last = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), MONTHS_AHEAD);
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells = Array.from({ length: days }, (_, i) => cell(
      new Date(month.getFullYear(), month.getMonth(), i + 1), toISODate(now), stores, best,
    ));
    const state = failed
      ? '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>'
      : (stores ? '' : '<p class="state">読み込み中...</p>');
    box.innerHTML = `
      <div class="date-nav cal-nav">
        <button type="button" data-step="-1"${month <= FIRST_MONTH ? ' disabled' : ''}>← 前の月</button>
        <h2 class="cal-nav__title">${month.getFullYear()}年${month.getMonth() + 1}月</h2>
        <button type="button" data-step="1"${month >= last ? ' disabled' : ''}>次の月 →</button>
      </div>
      <p class="list-sub">${escapeHtml(pref)}の周年日・特定日の店数・日をタップで一覧</p>
      <div class="cal">
        ${['日', '月', '火', '水', '木', '金', '土'].map((d) => `<span class="cal__dow">${d}</span>`).join('')}
        ${'<span></span>'.repeat(month.getDay())}
        ${cells.join('')}
      </div>
      ${state}`;
    box.querySelectorAll('[data-step]').forEach((button) => button.addEventListener('click', () => {
      onMonth(monthKey(addMonths(month, Number(button.dataset.step))));
    }));
    box.querySelector('#retry')?.addEventListener('click', () => render(pref, month));
  }

  // 日は読み込みを待たずに押せる。店数は読めたら足す。後から呼んだ分が勝つ
  async function render(pref, month) {
    const mine = ++seq;
    draw(pref, month, null, false);
    try {
      const [stores, table] = await Promise.all([storesOf(pref), loadBest()]);
      best = table;
      if (mine === seq) draw(pref, month, stores, false);
    } catch (error) {
      console.error(error);
      if (mine === seq) draw(pref, month, null, true);
    }
  }

  return render;
}
