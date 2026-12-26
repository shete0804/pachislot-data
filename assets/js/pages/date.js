// ② 日付条件で探す: 周年(月) / Nのつく日 / 毎月N日 / 曜日 / 日付指定 を選び、当たる店を並び替え3つ(平均差枚順・前回の差枚順・勝率順)で出す
// 選んだ条件は #anniv/12 ・#nday/d7 ・#week/w6 の形でURLに残す(店ページから戻っても同じ画面)
import { fetchStoreNumbers, fetchStores } from '../api.js';
import { calendarView, parseMonth, parseWeek } from '../calendar.js';
import { barPeak, moreList, noDataBox, sortBtnCount, storeCard } from '../components.js';
import { SORT_NOTE, dayList, figureFor,loadClosedSlugs, rankByLast, sortTabsHtml, sortTargets, sortValue } from '../daylist.js';
import { lastLabelFor, matchingPatterns, pastAnniversaryDates, pastPatternDates } from '../events.js';
import { dayLabel, escapeHtml } from '../format.js';
import { tier } from '../tier.js';
import { dateLabel, nextMonthEndISO } from '../daynav.js';
import { loadDayAvg, optionLabel } from './day-avg.js';

const DOW = ['日', '月', '火', '水', '木', '金', '土'];
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const V2_URL = new URL('../../../', import.meta.url);

const today = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};
const daysFromToday = (date) => Math.round((date - today()) / 86400000);
const countdown = (date) => (daysFromToday(date) === 0 ? '今日' : `あと${daysFromToday(date)}日`);

// 今日以降で最初に patterns に当たる日
function nextPatternDate(patterns, from) {
  const text = patterns.join('、');
  for (let i = 0; i <= 400; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    if (matchingPatterns(text, d).length) return d;
  }
  return null;
}

// 今日以降で最初の周年日('02-29' はある年まで進む)
function nextAnniversary(mmdd, from) {
  const [month, day] = mmdd.split('-').map(Number);
  for (let y = from.getFullYear(); y <= from.getFullYear() + 8; y++) {
    const d = new Date(y, month - 1, day);
    if (d >= from && d.getMonth() === month - 1) return d;
  }
  return null;
}

const RECENT = 6;
// 返らない読み込みで「読み込み中…」のまま止まらないよう、時間で失敗にする(catch が再試行ボタンを出す)
const withTimeout = (promise, ms) => {
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('render timeout')), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
};

// 周年の条件で、今月の周年のうち今日より前に終わったものを出すか(チェックで切り替え。既定は出さない・2026-12-10)
let SHOW_PAST_ANNIV = false;

// 条件1つ = ボタン1つ。pick(store) は当たる店の情報、当たらない店は null
const annivCondition = (month) => ({
  key: String(month),
  label: `${month}月`,
  title: `${month}月の周年`,
  pick: (store) => {
    const md = store.anniversary_date;
    if (Number(md?.slice(0, 2)) !== month) return null;
    const now = today();
    if (!SHOW_PAST_ANNIV && month === now.getMonth() + 1 && Number(md.slice(3, 5)) < now.getDate()) return null;
    return pickAnniversary(store);
  },
});

function pickAnniversary(store) {
  const next = nextAnniversary(store.anniversary_date, today());
  return next && { store, anniv: true, next, patterns: [], pastDates: pastAnniversaryDates(next) };
}

// 全店で同じ条件なので「次の日」「直近6回の日付」は条件ごとに1回だけ求める(店ごとに最大400日を探さない)
const patternMemo = new Map();
function patternHit(store, text) {
  const day = isoOf(today());
  let memo = patternMemo.get(text);
  if (!memo || memo.day !== day) {
    const patterns = [text];
    const next = nextPatternDate(patterns, today());
    memo = { day, patterns, next, pastDates: next ? pastPatternDates(patterns, upto(next), RECENT) : [] };
    patternMemo.set(text, memo);
  }
  return memo.next && { store, anniv: false, next: memo.next, patterns: memo.patterns, pastDates: memo.pastDates };
}

// 全店を対象に、選んだ条件に当たる全日(直近6回)で集計する(店の event_days では絞らない)
const patternCondition = (key, label, title, text) => ({
  key,
  label,
  title,
  pick: (store) => patternHit(store, text),
});

// 曜日: その曜日が特定日に設定されていない店も含めて、県の全店を出す(その曜日の過去の結果で並べる)。
// 特定日に設定がある店(第3土曜日など)はその日の記録、設定が無い店は「その曜日」全部の記録
// 店の event_days にある『第3金曜日』『最終金曜日』を、曜日のプルダウンの選択肢にする(key は n3-5 / nL-5)
const nthCondition = (nth, i) => {
  const text = `${nth === 'L' ? '最終' : `第${nth}`}${DOW[i]}曜日`;
  const title = nth === 'L' ? `毎月最終${DOW[i]}曜日` : `毎月第${nth}${DOW[i]}曜日`;
  return { key: `n${nth}-${i}`, label: text, title, pick: (store) => patternHit(store, text) };
};
function nthConditions(stores) {
  const found = new Set();
  for (const s of stores) {
    for (const p of String(s.event_days || '').split(/[、,]/)) {
      const m = p.trim().match(/^(?:第(\d)|(最終))(日|月|火|水|木|金|土)曜日$/);
      if (m) found.add(`${m[2] ? 'L' : m[1]}-${DOW.indexOf(m[3])}`);
    }
  }
  const order = (k) => { const [n, i] = k.split('-'); return (n === 'L' ? 9 : Number(n)) * 10 + ((Number(i) + 6) % 7); };
  return [...found].sort((a, b) => order(a) - order(b)).map((k) => { const [n, i] = k.split('-'); return nthCondition(n, Number(i)); });
}

const weekCondition = (i) => {
  const text = `${DOW[i]}曜日`;
  return {
    key: `w${i}`,
    label: DOW[i],
    title: `毎週${text}`,
    pick: (store) => patternHit(store, text),
  };
};

// 日付指定: 年月日1欄。URLは #date/YYYY-MM-DD/前後の日数/下限(古い #date/MMDD/... も開ける。年は今年扱い)
const SPANS = [0, 3, 7, 14];
const MINS = [0, 50, 100, 150, 200, 300, 400, 500, 700, 1000];
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 読めない日・無い日は null
function parseYmd(text) {
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const short = /^(\d{2})(\d{2})$/.exec(text);
  const [y, m, d] = full ? [Number(full[1]), Number(full[2]), Number(full[3])]
    : short ? [today().getFullYear(), Number(short[1]), Number(short[2])] : [0, 0, 0];
  const date = y ? new Date(y, m - 1, d) : null;
  return date && date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

// 無い・おかしい値は 今日・その日のみ・下限なし
function readDate() {
  const [, md = '', span, min] = location.hash.slice(1).split('/');
  const parsed = parseYmd(md);
  return {
    // 次の月末より先の日付(URLを直接書き換えた場合)は受けず、今日にする
    date: parsed && isoOf(parsed) <= nextMonthEndISO() ? parsed : today(),
    span: SPANS.includes(Number(span)) ? Number(span) : 0,
    min: MINS.includes(Number(min)) ? Number(min) : 0,
  };
}

// 前回の平均差枚の下限: dayList が描いたカードの「前回」の数字で絞る。数字が読めないカード(該当なし)は残す
let minObserver = null;
const maiNumber = (text) => {
  const m = /([+\-−±])?\s*([\d,]+)\s*枚/.exec(text || '');
  return m ? (m[1] === '-' || m[1] === '−' ? -1 : 1) * Number(m[2].replace(/,/g, '')) : null;
};
function applyMin(min) {
  minObserver?.disconnect();
  minObserver = null;
  if (!min) return;
  const filter = () => list.querySelectorAll('article.card').forEach((card) => {
    const gauge = [...card.querySelectorAll('.gauge')].find((g) => (g.textContent || '').trim().startsWith('前回'));
    const num = gauge ? gauge.querySelector('.gauge__num') : card.querySelector('.card__side .big-num');
    const v = maiNumber(num?.textContent);
    (card.closest('.card-wrap') || card).style.display = v != null && v < min ? 'none' : '';
  });
  minObserver = new MutationObserver(filter);
  minObserver.observe(list, { childList: true, subtree: true });
  filter();
}

// 「前回」を数える基準は今日まで(未来の日から数えると記録が無く「該当なし」になる)
const upto = (d) => (d > today() ? today() : d);

function dateFormHtml(value) {
  const select = (name, values, aria, text) => `<select id="date-${name}" name="${name}" aria-label="${aria}">${
    values.map((v) => `<option value="${v}"${v === value[name] ? ' selected' : ''}>${text(v)}</option>`).join('')}</select>`;
  return tier('cond', '日付', `<label class="ward-pick">年月日<span style="position:relative;display:inline-flex;align-items:center;padding:6px 10px;border:1px solid #ccc;border-radius:6px;white-space:nowrap"><span data-daynav-label>${dateLabel(isoOf(value.date))}</span><input type="date" id="date-ymd" name="ymd" value="${isoOf(value.date)}" max="${nextMonthEndISO()}" aria-label="年月日" style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;box-sizing:border-box"></span></label>
    <label class="ward-pick">期間の幅${select('span', SPANS, '期間の幅', (v) => (v ? `前後${v}日` : 'その日のみ'))}</label>
    <label class="ward-pick">前回周年の平均差枚${select('min', MINS, '前回周年の平均差枚の下限', (v) => (v ? `${v}枚以上` : '下限なし'))}</label>`);
}

const TABS = [
  {
    key: 'anniv',
    label: '周年',
    groups: [{ title: '周年の月', select: true, conditions: range(1, 12).map(annivCondition) }],
    // 今月から先で最初に店がある月
    preferred: () => range(0, 11).map((i) => String(((today().getMonth() + i) % 12) + 1)),
  },
  {
    key: 'nday',
    label: 'Nのつく日',
    groups: [
      {
        title: 'Nのつく日',
        select: true, // ボタンの並びでなくプルダウン(「ゾロ目」はNのつく日の選択から外した)
        conditions: [
          ...range(0, 9).map((n) => patternCondition(`d${n}`, `${n}の日`, `${n}のつく日`, `${n}のつく日`)),
        ],
      },
    ],
    // 今日から近い順の「Nのつく日」
    preferred: () => range(0, 30).map((i) => `d${new Date(today().getTime() + i * 86400000).getDate() % 10}`),
  },
  {
    key: 'monthly', // 毎月N日(5日なら5日だけ。15日・25日など5のつく日は混ぜない)
    label: '毎月N日',
    groups: [
      {
        title: '日にち',
        select: true,
        conditions: range(1, 31).map((n) => patternCondition(`m${n}`, `${n}日`, `毎月${n}日`, `${n}日`)),
      },
    ],
    // 今日の日付から近い順
    preferred: () => range(0, 30).map((i) => `m${new Date(today().getTime() + i * 86400000).getDate()}`),
  },
  {
    key: 'week',
    label: '曜日',
    groups: [{
      title: '曜日',
      select: true,
      hideCount: true, // 店数は出さない(T1683)。プルダウンの数字は平均差枚
      // 毎週の7つ。店を読んだあと、event_days にある毎月第N・最終の曜日を後ろに足す(render が extra を入れる)
      base: [1, 2, 3, 4, 5, 6, 0].map((i) => weekCondition(i)),
      conditions: [1, 2, 3, 4, 5, 6, 0].map((i) => weekCondition(i)),
    }],
    preferred: () => range(0, 6).map((i) => `w${(today().getDay() + i) % 7}`),
  },
  { key: 'date', label: '日付指定' },
];

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
app.insertAdjacentHTML('beforeend', `
  <section class="cal-fold" aria-label="カレンダー">
    <h2 class="cal-fold__title">📅 カレンダー</h2>
    <div id="calendar"></div>
  </section>
  <h2 class="cond-heading">日付条件で探す</h2>
  <div class="tiers">
    ${tier('kind', '種類', `<div class="sub-tabs sub-tabs--flex" role="tablist">${TABS.map((t) => `<button type="button" role="tab" data-key="${t.key}">${t.label}</button>`).join('')}</div>`)}
    <div id="conditions"></div>
  </div>
  <section id="list" aria-live="polite"></section>`);
const conditionsBox = document.getElementById('conditions');
const list = document.getElementById('list');

// 店番号の取得に失敗したら覚えない(「もう一度読み込む」で取り直せる。覚えたままだと失敗が続く)
let storeNumbersPromise = null;
function loadNumbers() {
  if (!storeNumbersPromise) {
    storeNumbersPromise = fetchStoreNumbers().catch((error) => {
      storeNumbersPromise = null;
      throw error;
    });
  }
  return storeNumbersPromise;
}
loadNumbers().catch(() => {}); // 先読み。失敗は render 側で表示する
const storesByPref = new Map();
function loadStores(pref) {
  if (!storesByPref.has(pref)) {
    // T1928 原因: 条件の店を event_days(店に登録された特定日)で絞っていたため登録のある店(273店)だけになっていた。
    // 今は pick が全店を対象にし、ここで日の画面(daylist.js の fetchOpenStores)と同じ閉店除外だけを行う
    storesByPref.set(pref, Promise.all([fetchStores(pref), loadClosedSlugs()]).then(([stores, closed]) => stores.filter((s) => !closed.has(s.slug))).catch((error) => {
      storesByPref.delete(pref); // 失敗は覚えない
      throw error;
    }));
  }
  return storesByPref.get(pref);
}

// カレンダーは ?m=YYYY-MM(1か月表示)か ?w=YYYY-MM-DD(週の頭・今日を含む1週+次の1週)に残す。どちらも無ければ今日を含む週から
// 『前の週』『次の週』= onWeek(?w を動かす) / 『もっと見る』= onMonth(1か月表示へ) / 「戻る」= onMonth(null)で週表示へ
// (日ページから「戻る」で同じ表示に帰る。# は下の条件が使う)
function setQuery(name, value) {
  const url = new URL(location.href);
  url.searchParams.delete('m');
  url.searchParams.delete('w');
  if (value) url.searchParams.set(name, value);
  history.replaceState(null, '', url);
  renderCalendar();
}
const showCalendar = calendarView(
  document.getElementById('calendar'),
  (month) => setQuery('m', month), // null=2週間の表示へ戻る
  (week) => setQuery('w', week),
);
function renderCalendar() {
  const query = new URLSearchParams(location.search);
  const pref = prefSelect.value;
  if (query.has('m')) showCalendar(pref, parseMonth(query.get('m')));
  else showCalendar(pref, null, parseWeek(query.get('w')));
}

function readHash() {
  const [tabKey, key] = location.hash.slice(1).split('/');
  return { tab: TABS.find((t) => t.key === tabKey) || TABS[0], key };
}

function toCard(t, index, ranked, pref, condition, numbers, sortKey = 'recent', barMax) {
  const number = numbers[t.store.slug];
  return {
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: t.anniv ? 'anniv' : 'event',
    title: t.anniv ? '周年日' : ((t.patterns || []).map((p) => (/^\d{1,2}日$/.test(p) ? `毎月${p}` : p)).join('・') || '特定日'), // 見出しを空欄にしない
    chips: [t.anniv ? countdown(t.next) : `次は ${dayLabel(t.next)}`],
    name: t.store.name,
    area: t.store.ward,
    // 値が無い店には順位の札を付けない
    rank: sortValue[sortKey](t) != null ? `${pref}${index + 1}位/${ranked}店` : '',
    lastLabel: lastLabelFor(t),
    figure: figureFor(t, sortKey, barMax) ?? undefined,
    barMax,
    last: t.last,
    recent: t.recent,
    compact: true,
    sortKey, // 右上に出す値の種類。下には、それ以外の2つを出す
  };
}

function chipsHtml(tab, counts, selected, dayAvg = {}) {
  return tab.groups.map((group) => {
    const shown = group.conditions.filter((c) => !group.hideEmpty || counts.get(c.key));
    if (!shown.length) return '';
    if (group.select) {
      const options = shown.map((c) => `<option value="${c.key}"${c === selected ? ' selected' : ''}>${dayAvg[c.key] ? optionLabel(c.title, dayAvg[c.key]) : c.title}</option>`).join('');
      const blank = shown.includes(selected) ? '' : '<option value="" selected>選ぶ</option>';
      return tier('cond', group.title, `<div class="ward-pick"><select class="cond-select" aria-label="${group.title}" style="width:100%;max-width:100%">${blank}${options}</select></div>`);
    }
    const buttons = shown.map((c) => {
      const count = counts.get(c.key) ?? 0; // 該当店が無い条件は「undefined店」でなく「0店」
      return `<button type="button" data-key="${c.key}" aria-pressed="${c === selected}"${count ? '' : ' disabled'}>${c.label}${group.hideCount ? '' : `<small>${count}店</small>`}</button>`;
    }).join('');
    return tier('cond', group.title || tab.groupTitle || '条件', `<div class="chips ${group.className || ''}">${buttons}</div>`);
  }).join('');
}

let seq = 0;
async function render() {
  const mine = ++seq; // 後から呼んだ分が勝つ
  const pref = prefSelect.value;
  const { tab, key } = readHash();
  for (const button of app.querySelectorAll('.sub-tabs button')) {
    button.setAttribute('aria-selected', String(button.dataset.key === tab.key));
  }
  const date = tab.key === 'date' ? readDate() : null;
  const focused = conditionsBox.contains(document.activeElement) ? document.activeElement.id : '';
  conditionsBox.innerHTML = date ? dateFormHtml(date) : '';
  if (date && focused) document.getElementById(focused)?.focus();
  if (date) {
    // 日の画面と同じ部品(dayList)。幅があれば前後の日も1日ずつ並べる。数字は各行の条件だけで出る
    list.innerHTML = '';
    for (let i = -date.span; i <= date.span; i++) {
      const day = new Date(date.date.getFullYear(), date.date.getMonth(), date.date.getDate() + i);
      if (isoOf(day) > nextMonthEndISO()) continue; // 前後の幅で次の月末より先に出ない
      const box = document.createElement('section');
      box.setAttribute('aria-live', 'polite');
      list.append(box);
      Promise.resolve(dayList(box)(pref, day)).catch((error) => {
        console.error(error);
        box.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry-day">再読込</button>';
        box.querySelector('#retry-day')?.addEventListener('click', render);
      });
    }
    applyMin(date.min);
    return;
  }
  applyMin(0);
  list.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    const stores = await withTimeout(loadStores(pref), 60000);
    if (mine !== seq) return;

    let selected;
    let hits;
    {
      for (const g of tab.groups) if (g.base) g.conditions = [...g.base, ...nthConditions(stores)];
      const conditions = tab.groups.flatMap((g) => g.conditions);
      const byKey = new Map(conditions.map((c) => [c.key, stores.map((s) => c.pick(s)).filter(Boolean)]));
      const counts = new Map([...byKey].map(([k, v]) => [k, v.length]));
      // URLの条件に店が無ければ、近い日の条件 → 店がある最初の条件。毎月N日は、選んだ日が0店でもその日のまま(該当なしと出す)
      const wantedKey = tab.key === 'monthly' && counts.has(key) ? key : tab.key === 'nday' && counts.has(key) ? key : [key, ...tab.preferred(), ...counts.keys()].find((k) => counts.get(k));
      selected = conditions.find((c) => c.key === wantedKey);
      const dayAvg = await withTimeout(loadDayAvg(pref), 30000).catch(() => ({})); // 補足の数字が返らなくても条件の一覧は出す
      if (mine !== seq) return;
      conditionsBox.innerHTML = chipsHtml(tab, counts, selected, dayAvg)
        + (tab.key === 'anniv' ? `<label class="cal-past"><input type="checkbox" id="past-anniv"${SHOW_PAST_ANNIV ? ' checked' : ''}> 今月の終わった周年も表示</label>` : '');

      if (!selected) {
        list.innerHTML = `<p class="state">${escapeHtml(pref)}に当てはまる店はありません</p>`;
        return;
      }
      hits = byKey.get(selected.key);
    }
    const targets = await withTimeout(rankByLast(hits), 90000);
    // 特定日の「前回」は直近3回しか見ないが、直近の平均(recent)は6回見る。直近3回に記録が無い日が続く店は、
    // 記録のあるいちばん新しい同じ条件の日を前回にする(T962: 平均は出るのに前回だけ「該当なし」になる食い違いを防ぐ)
    // 前回の行はあるが差枚が空(非公開・未反映)の店も同じ。差枚のある直近の日に置き換える(ガイア大泉学園店: 12/13 が空)
    const hasDiff = (r) => r && r.avg_diff != null && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff));
    targets.forEach((t) => {
      if (t.anniv || hasDiff(t.last)) return;
      const valued = (t.recent || []).find(hasDiff);
      if (valued) t.last = valued;
      else if (!t.last && t.recent?.length) t.last = t.recent[0];
    });
    const numbers = await withTimeout(loadNumbers(), 30000).catch(() => ({})); // 店番号が無くても一覧は出す
    if (mine !== seq) return;

    if (!targets.length) {
      list.innerHTML = `<p class="state">${escapeHtml(pref)}の${selected.title}に当てはまる店はありません</p>`;
      return;
    }

    list.innerHTML = `<h2 class="list-title">${selected.title} 狙うならここ!</h2>
      <p class="list-sub sort-note"></p>${sortTabsHtml()}`;
    const cardsBox = document.createElement('div');
    list.append(cardsBox);
    const show = (sortKey) => {
      const sorted = sortTargets(targets, sortKey);
      // 「n位/m店」の m は、順位の札が付く店(並び順の値がある店)だけ数える
      const ranked = sorted.filter((t) => sortValue[sortKey](t) != null).length;
      cardsBox.innerHTML = '';
      // 並び順の値がある店だけカードにする。値が無い店(差枚が未取得・記録なし)は下に店名だけまとめる
      const withValue = sorted.filter((t) => sortValue[sortKey](t) != null);
      const barMax = { day: barPeak(targets.map(sortValue.recent)), avg: barPeak(targets.map(sortValue.avg)) }; // メーターの端は一覧の一番いい数値
      moreList(cardsBox, withValue.map((t, i) => toCard(t, i, ranked, pref, selected, numbers, sortKey, barMax)), storeCard);
      cardsBox.append(...noDataBox(sorted.filter((t) => sortValue[sortKey](t) == null).map((t) => t.store.name)));
      list.querySelector('.sort-note').textContent = `${pref} ${targets.length}店・${SORT_NOTE[sortKey]}`;
      const n = Math.max(0, ...targets.map((t) => (t.recent || []).length));
      sortBtnCount(list, { avg: n, recent: targets.some((t) => t.last) ? 1 : 0, win: n }, targets.every((t) => t.anniv) ? '年' : '回');
    };
    list.querySelector('.chips').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-sort]');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      list.querySelectorAll('.chips button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      show(button.dataset.sort);
    });
    show('avg');
  } catch (error) {
    console.error(error);
    if (mine !== seq) return;
    list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">再読込</button>';
    document.getElementById('retry')?.addEventListener('click', render);
  }
}

function go(hash) {
  history.replaceState(null, '', `#${hash}`);
  render();
}

app.querySelector('.sub-tabs').addEventListener('click', (event) => {
  const key = event.target.closest('button')?.dataset.key;
  if (key && key !== readHash().tab.key) go(key);
});
conditionsBox.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (button && button.getAttribute('aria-pressed') !== 'true') go(`${readHash().tab.key}/${button.dataset.key}`);
});
conditionsBox.addEventListener('change', (event) => {
  if (event.target.id === 'past-anniv') {
    SHOW_PAST_ANNIV = event.target.checked;
    render();
    return;
  }
  if (event.target.classList.contains('cond-select')) {
    if (event.target.value) go(`${readHash().tab.key}/${event.target.value}`);
    return;
  }
  const next = readDate();
  if (event.target.name === 'ymd') {
    const picked = parseYmd(event.target.value);
    if (!picked) return; // 入力の途中(空)は何もしない
    if (event.target.value > nextMonthEndISO()) return; // 次の月末より先は受けない
    next.date = picked;
  } else {
    next[event.target.name] = Number(event.target.value);
  }
  go(`date/${isoOf(next.date)}/${next.span}/${next.min}`);
});
window.addEventListener('hashchange', render);
document.addEventListener('prefchange', () => {
  renderCalendar();
  render();
});
renderCalendar();
render();
