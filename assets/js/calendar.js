// 月の表(①の「カレンダー」と②の一番上)。日を押すと日ページ(day/?d=)へ。各日に周年の店数と、日ページに並ぶ店数を出す
import { fetchStores } from './api.js';
import { loadClosedSlugs } from './daylist.js';
import { isAnniversary } from './events.js';
import { dayLabel, escapeHtml, signedMai, toISODate } from './format.js';

const MONTHS_AHEAD = 1; // 先は来月まで(2026-12-20 利用者「次の月まででいいかもね出すの」)
const MONTHS_BACK = 12; // 過去12か月〜来月を月送りで見せる
const firstMonth = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() - MONTHS_BACK, 1); };
// 置くページ(直下・date/)によらず同じ日ページへ飛ぶ
const DAY_URL = new URL('../../day/', import.meta.url).pathname;
const pad = (n) => String(n).padStart(2, '0');
// 返ってこない通信で「読み込み中…」のまま止まらないよう、fetch は時間で打ち切る(打ち切ると失敗として扱う)
const fetchLimited = (url) => {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  // 本文(json)を読む間も打ち切りの対象にする。読み終えるか失敗したら timer を消す
  return fetch(url, { signal: ctl.signal }).then((r) => {
    const json = r.json.bind(r);
    r.json = () => json().finally(() => clearTimeout(timer));
    if (!r.ok) clearTimeout(timer);
    return r;
  }, (e) => { clearTimeout(timer); throw e; });
};
const withTimeout = (promise, ms) => {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('calendar timeout')), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
};
const BEST_URL = new URL('../calendar_best.json', import.meta.url);
let bestPromise = null;
const loadBest = () => {
  // 失敗した空の結果を覚えない(「もう一度読み込む」で取り直せるように)
  bestPromise ??= fetchLimited(BEST_URL).then((r) => { if (!r.ok) throw new Error(`calendar_best ${r.status}`); return r.json(); }).then((t) => (t && typeof t === 'object' ? t : {})).catch(() => {
    bestPromise = null;
    return {};
  });
  return bestPromise;
};

// fix-20270101-date: カレンダーと日付条件で同じ県の店一覧を1回だけ取る(失敗は覚えない)
const storesShared = new Map();
export const sharedStores = (pref) => {
  if (!storesShared.has(pref)) {
    storesShared.set(pref, fetchStores(pref).catch((error) => {
      storesShared.delete(pref);
      throw error;
    }));
  }
  return storesShared.get(pref);
};

const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
// 先は来月の末日まで(それより先の日は出さない)
const lastDate = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth() + MONTHS_AHEAD + 1, 0); };
const WEEKS = 2; // 週表示は「今日を含む1週間と、次の1週間」

const monthKey = (month) => `${month.getFullYear()}-${pad(month.getMonth() + 1)}`;
const addMonths = (month, n) => new Date(month.getFullYear(), month.getMonth() + n, 1);

// 'YYYY-MM' → その月の1日。読めない・範囲の外なら今月
export function parseMonth(text) {
  const now = new Date();
  const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(text || '');
  const month = m && new Date(Number(m[1]), Number(m[2]) - 1, 1);
  return month && month >= firstMonth() && month <= addMonths(thisMonth, MONTHS_AHEAD) ? month : thisMonth;
}

// 日曜始まりの週の頭。'YYYY-MM-DD' が読めない・範囲の外なら今日を含む週
export function parseWeek(text) {
  const now = new Date();
  const start = (d) => addDays(d, -d.getDay());
  const thisWeek = start(new Date(now.getFullYear(), now.getMonth(), now.getDate()));
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text || '');
  const date = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const ok = date && toISODate(date) === text && date >= firstMonth()
    && date <= lastDate();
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

// 日ごとの数字は月別の静的ファイル calendar_tops/YYYY-MM.json を、表示中の月だけ読む(日ごとにDBを読まない)
const dayStats = new Map(); // 'pref|YYYY-MM-DD|p/f' → { avg, recent }(キー形式は cell() と同じ)
const TOPS_DIR = new URL('../calendar_tops/', import.meta.url);
const topsByMonth = new Map(); // 'YYYY-MM' → Promise(月ごとにキャッシュ)
const loadTopsMonth = (key) => {
  // 読めない月は空(「データなし」表示)にして、DB読みには戻さない。失敗は覚えず、次の表示で取り直す
  if (!topsByMonth.has(key)) {
    topsByMonth.set(key, fetchLimited(new URL(`${key}.json`, TOPS_DIR)).then((r) => { if (r.status === 404) return {}; if (!r.ok) throw new Error(`calendar_tops ${key} ${r.status}`); return r.json(); }).then((t) => (t && typeof t === 'object' ? t : {})).catch((error) => {
      topsByMonth.delete(key); // 失敗は覚えない。ファイルが無い月(404)は空=データなし。通信失敗は呼び出し側でエラー表示+再読み込み
      throw error;
    }));
  }
  return topsByMonth.get(key);
};
async function loadDayStats(stores, dates, onEach, pref) {
  const t0 = performance.now();
  const keys = [...new Set(dates.map((d) => monthKey(d)))]; // 週表示で月をまたぐ時は2か月分だけ
  const files = await Promise.all(keys.map(loadTopsMonth));
  console.debug(`calendar_tops ${keys.join(',')} ${Math.round(performance.now() - t0)}ms`);
  const byMonth = new Map(keys.map((k, i) => [k, files[i]]));
  const nd = new Date();
  const today = new Date(nd.getFullYear(), nd.getMonth(), nd.getDate());
  const num = (x) => ((typeof x === 'number' || (typeof x === 'string' && x.trim() !== '')) && Number.isFinite(Number(x)) ? Number(x) : null); // 空白・真偽値・配列を0にしない
  for (const date of dates) {
    const iso = toISODate(date);
    const all = byMonth.get(monthKey(date));
    const days = all && all[pref] && typeof all[pref] === 'object' ? all[pref] : {}; // 県ごと { 'YYYY-MM-DD': [平均差枚, 直近差枚] }
    const v = days[iso];
    const k = `${pref}|${iso}|${date < today ? 'p' : 'f'}`;
    if (v == null) { dayStats.set(k, { avg: null, recent: null }); continue; } // ファイル・日が無い時は「データなし」(画面側で計算し直さない)
    const obj = Array.isArray(v) ? { avg: v[0], recent: v[1] } : (typeof v === 'object' ? v : { avg: v });
    dayStats.set(k, { avg: num(obj.avg), recent: num(obj.recent) });
  }
  onEach?.();
}

function cell(date, today, stores, best, withMonth, kind, pref) {
  const { anniv, special } = stores ? counts(stores, date) : { anniv: 0, special: 0 };
  const recent = kind === 'recent';
  const iso = toISODate(date);
  const nd = new Date();
  const stat = stores ? dayStats.get(`${pref}|${iso}|${date < new Date(nd.getFullYear(), nd.getMonth(), nd.getDate()) ? 'p' : 'f'}`) : null;
  const top = stat ? (recent ? stat.recent : stat.avg) : null;
  const topText = top == null ? '' : signedMai(top);
  const label = `${dayLabel(date)}${anniv ? ` 周年${anniv}店` : ''}${special ? ` 特定${special}店` : ''}${topText ? ` ${recent ? '直近差枚' : '平均差枚'}${topText}` : (stat ? ' データなし' : '')}`;
  return `<a class="cal__day${iso === today ? ' cal__day--today' : ''}" href="${DAY_URL}?d=${iso}" aria-label="${label}">
      <b>${withMonth ? `${date.getMonth() + 1}/` : ''}${date.getDate()}</b>
      ${/* 周年・特定・前回最高の3段は、無い日も空欄で場所を取り、どの日も同じ高さ・同じ行にそろえる */''}
      ${anniv ? `<span class="cal__anniv">周年${anniv}店</span>` : '<span class="cal__anniv cal__blank" aria-hidden="true">&nbsp;</span>'}
      ${special ? `<span class="cal__all">特定${special}店</span>` : '<span class="cal__all cal__blank" aria-hidden="true">&nbsp;</span>'}
      ${top == null ? (stat ? '<span class="cal__top cal__nodata" style="font-weight:normal;font-size:9px;letter-spacing:-0.03em;white-space:nowrap;max-width:100%;overflow:hidden;color:#777">データなし</span>' : '<span class="cal__top cal__blank" aria-hidden="true">&nbsp;</span>') :`<span class="cal__top ${Number(top) >= 0 ? 'cal__top--plus' : 'cal__top--minus'}" style="white-space:nowrap;max-width:100%;overflow:hidden;letter-spacing:-0.03em">${topText.replace('枚', '')}</span>`}
    </a>`;
}

// box の中身を描く関数を返す。onMonth は月送りを押したときに呼ぶ
// onMonth(月 'YYYY-MM' または null=週表示へ戻る)・onWeek(週の頭 'YYYY-MM-DD')。onWeek を渡すと render の第3引数(週の頭)で週表示にできる
export function calendarView(box, onMonth, onWeek) {
  let seq = 0;
  let best = null;
  let kind = 'avg'; // 3段目の数字: avg=平均差枚 / recent=直近差枚(月送り・週表示でも保つ)

  // fix-20270101-date: 店の一覧は下の条件欄と同じ1回の通信を使う(同時に2本流さない)
  const storesOf = sharedStores;
  const cache = storesShared; // 失敗時の取り直し用(下の cache.delete)

  function draw(pref, month, stores, failed, week) {
    const now = new Date();
    const today = toISODate(now);
    const last = addMonths(new Date(now.getFullYear(), now.getMonth(), 1), MONTHS_AHEAD);
    const state = failed === 'stats'
      ? '<p class="state">数字を読み込めませんでした</p><button type="button" class="more-button" id="retry">再試行</button>'
      : failed
      ? '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">再試行</button>'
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
        <button type="button" data-week="${toISODate(prev)}"${addDays(week, -1) < firstMonth() ? ' disabled' : ''}>← 前の週</button>
        <h3 class="cal-nav__title">${week.getMonth() + 1}/${week.getDate()}~${lastDay.getMonth() + 1}/${lastDay.getDate()}</h3>
        <button type="button" data-week="${toISODate(next)}"${next > lastDate() ? ' disabled' : ''}>次の週 →</button>
      </div>`;
      body = `${dow}${days.map((d, i) => (d > lastDate() ? '<span></span>' : cell(d, today, stores, best, i === 0 || d.getDate() === 1, kind, pref))).join('')}`;
    } else {
      const total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const cells = Array.from({ length: total }, (_, i) => cell(
        new Date(month.getFullYear(), month.getMonth(), i + 1), today, stores, best, false, kind, pref,
      ));
      head = `
      <div class="date-nav cal-nav">
        <button type="button" data-step="-1"${month <= firstMonth() ? ' disabled' : ''}>← 前の月</button>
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
    box.querySelector('[data-more]')?.addEventListener('click', () => onMonth?.(monthKey(new Date(Math.max(+firstMonth(), Math.min(+addDays(week, 3), +lastDate()))))));
    box.querySelector('[data-back]')?.addEventListener('click', () => onMonth?.(null));
    box.querySelector('#retry')?.addEventListener('click', () => render(pref, month, week));
  }

  // 日は読み込みを待たずに押せる。店数は読めたら足す。後から呼んだ分が勝つ
  async function render(pref, month, week) {
    const mine = ++seq;
    draw(pref, month, null, false, week);
    try {
      // 閉店一覧だけ読めない時は、全体を失敗にせず閉店なしとして数える。店の一覧は1回だけ取り直す
      const getStores = () => storesOf(pref).catch(() => storesOf(pref));
      const [allStores, table, closed] = await withTimeout(Promise.all([getStores(), loadBest(), loadClosedSlugs().catch(() => new Set())]), 45000); // 返らない時も失敗の表示+再試行にする
      best = table;
      // 日ページに並ぶ店と同じ数にそろえる(閉店の店は店数に入れない)
      const stores = allStores.filter((s) => !closed.has(s.slug));
      if (mine !== seq) return;
      draw(pref, month, stores, false, week);
      const shown = week
        ? Array.from({ length: WEEKS * 7 }, (_, i) => addDays(week, i)).filter((d) => d <= lastDate()) // 来月末より先の月ファイルは読まない
        : Array.from({ length: new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate() }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1));
      // 数字の読み込みが失敗しても、店数つきの表は残す(「読み込めませんでした」にしない)
      await withTimeout(loadDayStats(stores, shown, () => { if (mine === seq) draw(pref, month, stores, false, week); }, pref), 30000).catch((e) => {
        console.error(e);
        topsByMonth.clear(); // 時間切れで止まった月ファイルの通信を覚えない(再読込で取り直す)
        // 数字だけ読めない時も、店数つきの表は残してエラー表示と再読み込みを出す
        if (mine === seq) draw(pref, month, stores, 'stats', week);
      });
    } catch (error) {
      console.error(error);
      cache.delete(pref); // 時間切れで止まった通信を覚えない(再読込で必ず取り直す)
      bestPromise = null;
      if (mine === seq) draw(pref, month, null, true, week);
    }
  }

  return render;
}
