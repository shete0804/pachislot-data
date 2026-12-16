// 選んだ日が周年日・特定日の店を、並び替え3つ(平均差枚順・前回の差枚順・勝率順)のリストで出す(①今日・明日と日ページで使う)
import { fetchDays, fetchStoreNumbers, fetchStores } from './api.js';
import { BAR_MAX, barHtml, barPeak, diffNumberHtml, lastDateText, moreList, noDataBox, recentGrade, storeCard } from './components.js';
import { isAnniversary, lastLabelFor, matchingPatterns, pastAnniversaryDates, pastPatternDates } from './events.js';
import { dayLabel, escapeHtml, signedMai, slashDate } from './format.js';
import { showShare } from './share-image.js';

const V2_URL = new URL('../../', import.meta.url);
const RECENT = 6; // 会員のカードに出す回数(周年は年数)

// 記録のうち、店ごとにいちばん新しい1件(wanted はその店が見たい日付の集まり)
function latestBySlug(rows, wanted) {
  // 差枚の値がある行を優先(計算上の前回の日が値なし・未反映なら、値のあるいちばん新しい同条件の日で出す)。
  // 値のある行が1つも無い店だけ、値なしの最新行を残す。カードの日付は t.last.date(実際に出す日)
  const hasVal = (r) => r.avg_diff !== null && r.avg_diff !== undefined && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff));
  const out = new Map();
  for (const row of rows) {
    if (!wanted.get(row.slug)?.has(row.date)) continue;
    const cur = out.get(row.slug);
    if (!cur) { out.set(row.slug, row); continue; }
    const better = hasVal(row) !== hasVal(cur) ? hasVal(row) : cur.date < row.date;
    if (better) out.set(row.slug, row);
  }
  return out;
}

// 閉店の店(closed_stores.json の状態が「閉店」で始まるもの。屋号変更は外さない)を一覧から外す。読めない時は外さない
let closedLoading;
export function loadClosedSlugs() {
  closedLoading ||= fetch(new URL('../closed_stores.json', import.meta.url))
    .then((r) => (r.ok ? r.json() : {}))
    .then((json) => new Set(Object.keys(json).filter((k) => String(json[k]?.['状態'] || '').startsWith('閉店'))))
    .catch(() => new Set());
  return closedLoading;
}

async function fetchOpenStores(pref) {
  const [stores, closed] = await Promise.all([fetchStores(pref), loadClosedSlugs()]);
  return stores.filter((s) => !closed.has(s.slug));
}

async function loadDay(pref, date) {
  const stores = await fetchOpenStores(pref);
  const targets = stores
    .map((s) => ({ store: s, patterns: matchingPatterns(s.event_days, date), anniv: isAnniversary(s, date) }))
    .filter((t) => t.anniv || t.patterns.length);

  // 周年の店は前回の周年日、特定日だけの店は直近の同じ特定日を見る
  const annivDates = pastAnniversaryDates(date);
  // 先の日付を見る時は今日(0時)を起点に、今日より前の直近の同じ特定日を探す
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const baseDate = date > today ? today : date;
  targets.forEach((t) => { t.pastDates = t.anniv ? annivDates : pastPatternDates(t.patterns, baseDate); });
  return rankByLast(targets);
}

// targets: [{ store, anniv, pastDates[] }]。pastDates の中でいちばん新しい記録を last に入れ、強い順に並べる
export async function rankByLast(targets, baseDate = new Date()) {
  const wanted = new Map(targets.map((t) => [t.store.slug, new Set(t.pastDates)]));
  // 直近6回分も同じ読み込みで取る。特定日は今日より前の6回(周年は pastDates が全年)
  const recentDates = new Map(targets.map((t) => [t.store.slug,
    t.anniv ? t.pastDates : pastPatternDates(t.patterns, baseDate, RECENT)]));
  const query = (group) => fetchDays(
    group.map((t) => t.store.slug),
    [...new Set(group.flatMap((t) => [...t.pastDates, ...(recentDates.get(t.store.slug) || [])]))],
  );
  const rows = (await Promise.all([query(targets.filter((t) => t.anniv)), query(targets.filter((t) => !t.anniv))])).flat();
  const latest = latestBySlug(rows, wanted);

  // 差枚の多い順 → 値が無い → 記録なし。同じ組の中は周年が先
  const key = (t) => {
    const rec = latest.get(t.store.slug);
    if (!rec) return -Infinity;
    // NaN・数でない値は「値なし」と同じ扱い(比較が NaN になって並びが崩れない)
    return Number.isFinite(Number(rec.avg_diff)) && rec.avg_diff !== null && rec.avg_diff !== '' ? Number(rec.avg_diff) : -Number.MAX_SAFE_INTEGER;
  };
  targets.forEach((t) => { t.last = latest.get(t.store.slug); });
  targets.forEach((t) => {
    const dates = new Set(recentDates.get(t.store.slug));
    t.recent = rows.filter((r) => r.slug === t.store.slug && dates.has(r.date))
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT);
  });
  attachWins(targets);
  return targets.sort((a, b) => (key(b) === key(a) ? Number(b.anniv) - Number(a.anniv) : key(b) - key(a)));
}

const weekEnd = (from) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);

// 今日から7日先まで(今のサイトの「今週の周年」と同じ範囲)が周年の店。1店は1回だけ出る
async function loadWeek(pref, from) {
  const stores = await fetchOpenStores(pref);
  const targets = [];
  for (let offset = 0; offset <= 7; offset++) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
    const pastDates = pastAnniversaryDates(date);
    stores.filter((s) => isAnniversary(s, date)).forEach((store) => targets.push({
      store, date, pastDates, anniv: true, patterns: matchingPatterns(store.event_days, date),
    }));
  }
  return rankByLast(targets);
}

// 並び替えの種類(全部カードの過去の記録 t.recent / t.last から出す。追加の読み込みなし)
// 平均差枚順: 過去の記録の平均差枚の平均 / 前回の差枚順: 前回の差枚 / 勝率順: カードの勝率(プラスの日÷記録日数)
export const SORTS = [['avg', '平均差枚順'], ['recent', '前回の差枚順'], ['win', '勝率順']];
export const SORT_NOTE = { avg: '平均差枚が多い順', recent: '前回の差枚が多い順', win: '勝率が高い順' };
// 数でない値(null・''・NaN)は null。順位の札と並びで「値なし」として後ろに回す
const finiteOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
export const sortValue = {
  avg: (t) => {
    // 空文字は Number('')=0 で「0枚の日」になってしまうので、finiteOrNull と同じく値なし扱い
    const v = (t.recent || []).map((r) => finiteOrNull(r.avg_diff)).filter((x) => x !== null);
    return v.length ? v.reduce((p, c) => p + c, 0) / v.length : null;
  },
  recent: (t) => finiteOrNull(t.last?.avg_diff),
  win: (t) => finiteOrNull(t.winRate),
};

// 勝率はカードに出ている過去の記録(recent)のプラスの日数/日数。記録が1日も無い店だけ空
function attachWins(targets) {
  targets.forEach((t) => {
    // 差枚が取れていない日は負けに数えない(日数にも入れない)
    const valued = (t.recent || []).filter((r) => finiteOrNull(r.avg_diff) != null);
    const days = valued.length;
    const wins = valued.filter((r) => Number(r.avg_diff) > 0).length;
    t.winRate = days ? wins / days : null;
    t.winText = days ? `${Math.round((wins / days) * 100)}%(${wins}勝/${days}日)` : '';
  });
}

// 並び替えのタブ(今日・明日と日付条件で共通)
export const sortTabsHtml = (sorts = SORTS) => `<div class="chips chips--three" role="group" aria-label="並び替え">${
  sorts.map(([key, label], i) => `<button type="button" data-sort="${key}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>`;

// 値のある店を値の大きい順、値の無い店は後ろ(元の順を保つ)
export function sortTargets(targets, key) {
  const get = sortValue[key];
  return targets.map((t, i) => [t, i]).sort(([a, i], [b, j]) => {
    const va = get(a), vb = get(b);
    if (va == null && vb == null) return i - j;
    if (va == null) return 1;
    if (vb == null) return -1;
    return vb - va || i - j;
  }).map(([t]) => t);
}

// 並び替えの値の1行(平均差枚順のときは出さない)。値が無い店は「該当なし」
function extraLine(t, key) {
  if (key === 'recent') {
    const v = t.last?.avg_diff;
    // 記録の行はあるのに値が空 = 取得・反映待ち(「記録なし」の該当なしと分ける)
    if (v == null || v === '' || !Number.isFinite(Number(v))) return `前回の差枚 <b class="recent-num">${t.last ? '該当なし' : '該当なし'}</b>`;
    return `前回の差枚 <b class="recent-num"><span class="${Number(v) >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span></b>`;
  }
  // 勝率は winText(カードと同じ「n%(n勝/n日)」)。空(記録が1日も無い)のときだけ「該当なし」
  // 注: api.js の fetchDayWins(day_win_stats)は台数ベースで別の数字なので、ここでは使わない。失敗しても空配列を返す作りなので画面は壊れない
  return `勝率 <b class="recent-num">${t.winText || ((t.recent || []).length ? '該当なし' : '該当なし')}</b>`;
}

// 選んだ並び順の値を、カード右上に大きく1つだけ出す(平均差枚・前回の差枚・勝率)
export function figureFor(t, key, max = BAR_MAX) {
  if (key === 'win') {
    if (t.winRate == null) return `<span class="big-num" style="font-size:16px">${(t.recent || []).length ? '該当なし' : '該当なし'}</span>`; // 勝率の欄に「差枚」と書かない(下の extraLine と同じ「該当なし」)
    return `<span class="big-num">${Math.round(t.winRate * 100)}%</span><span class="pill pill--data">${escapeHtml(t.winText.replace(/^\d+%/, ''))}</span>${barHtml('rate', t.winRate * 100)}`;
  }
  if (key === 'avg') {
    const v = sortValue.avg(t);
    const ds = (t.recent || []).map((r) => r.date).filter(Boolean).sort();
    const md = (d) => String(d).slice(5).replace(/^0/, '').replace(/-0?/, '/'); // 2026-10-05 → 10/5(右の札は短く。年は出さない)
    // 周年日は毎年同じ月日なので年が要る。年をまたぐ範囲も年つき。同じ年の中だけ月日で短く
    const withYear = ds.length > 1 && ds[0].slice(0, 4) !== ds[ds.length - 1].slice(0, 4);
    const fmt = (d) => (withYear ? slashDate(d) : md(d));
    // 周年日(毎年同じ月日)は月日を書かず、年だけ「2021〜2026年」
    const yearly = ds.length > 0 && (t.anniv || (ds.length > 1 && ds.every((d) => d.slice(5) === ds[0].slice(5)))); // 周年は記録が1年分だけでも月日を書かない
    const span = !ds.length ? '' : yearly ? (ds[0].slice(0, 4) === ds[ds.length - 1].slice(0, 4) ? `${ds[0].slice(0, 4)}年` : `${ds[0].slice(0, 4)}~${ds[ds.length - 1].slice(0, 4)}年`) : ds.length === 1 ? fmt(ds[0]) : `${fmt(ds[0])}~${fmt(ds[ds.length - 1])}`; // 日付は n/n~n/n(n回平均)の形。1回だけのとき「10/5~10/5」にしない
    const none = v == null && (t.recent || []).length ? '<span class="big-num" style="font-size:16px">該当なし</span>' : '';// 記録はあるが差枚が空: 他の並び順と同じ「該当なし」(該当なしは記録なしだけ)
    // 平均が出せない(v が無い)ときは「(6回平均)」と書かない・中身が空の札も出さない
    const pill = v != null && span ? `<span class="pill pill--data">${span}(${(t.recent || []).filter((r) => finiteOrNull(r.avg_diff) != null).length || ds.length}${yearly ? '年' : '回'}平均)</span>` : '';
    return `${none || diffNumberHtml(v == null ? null : Math.round(v))}${pill}${barHtml('diff', v, max.avg)}`;
  }
  // 前回の差枚順: 前回の差枚を右上に大きく、呼び名は「前回の差枚 日付」
  if (!t.last) return '<span class="pill">前回の差枚 該当なし</span>';
  const lv = t.last.avg_diff;
  const big = finiteOrNull(lv) == null ? '<span class="big-num" style="font-size:16px">該当なし</span>' : diffNumberHtml(lv);
  const lastDateRaw = t.anniv ? lastDateText(t.last, '年') : (String(t.last.date ?? '').startsWith(`${new Date().getFullYear()}-`) ? slashDate(t.last.date).replace(/^\d+\//, '') : slashDate(t.last.date));
  const lastDate = lastDateRaw === '該当なし' ? '' : lastDateRaw; // 日付が欠けた行で「前回 該当なし」と日付欄に出さない // 周年は月日を書かず年だけ。今年の日付は年を省く(components.js のカードと同じ書き方)
  return `${big}<span class="pill pill--data">前回${lastDate ? ` ${lastDate}` : ''}</span>${barHtml('diff', finiteOrNull(lv), max.day)}`;
}

function toCard(t, index, ranked, pref, date, numbers, sortKey = 'avg', barMax = BAR_MAX) {
  const number = numbers[t.store.slug];
  return {
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: t.anniv ? 'anniv' : 'event',
    title: t.anniv ? `${dayLabel(date)} 周年日` : ((t.patterns || []).join('・') || '特定日'), // 見出しを空欄にしない
    chips: t.anniv ? t.patterns : [],
    name: t.store.name,
    area: t.store.ward,
    // 値が無い店には順位の札を付けない
    rank: sortValue[sortKey](t) != null ? `${pref}${index + 1}位/${ranked}店` : '',
    lastLabel: lastLabelFor(t),
    figure: figureFor(t, sortKey, barMax) ?? undefined,
    barMax,
    last: t.last,
    recent: t.recent,
    summary: '', // どの並び順でも、カードの表示は同じ(前回の差枚と過去の平均・勝率はカードにすでに出ている)
    compact: true,
    sortKey, // 右上に出す値の種類。下には、それ以外の2つを出す
  };
}

// list の中身を描く関数を返す。後から呼んだ分が勝つ
// load で対象の店を読み、heading で見出し、empty で0店のときの文を作る
function storeList(list, { load, heading, empty, after, sortable }) {
  const storeNumbers = fetchStoreNumbers();
  let seq = 0;
  return async function render(pref, date) {
    const mine = ++seq;
    list.innerHTML = '<p class="state">読み込み中…</p>';
    let targets;
    try {
      targets = await load(pref, date);
    } catch (error) {
      console.error(error);
      if (mine !== seq) return;
      list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
      document.getElementById('retry').addEventListener('click', () => render(pref, date));
      return;
    }
    const numbers = await storeNumbers;
    if (mine !== seq) return; // 読み込み中に日や県を切り替えた

    if (!targets.length) {
      list.innerHTML = `<p class="state">${empty(escapeHtml(pref), date)}</p>`;
      return;
    }
    list.innerHTML = heading(escapeHtml(pref), date, targets);
    // 今週の一覧は店ごとに周年の日が違うので、店の日付(t.date)があればそれを使う
    const cardsBox = document.createElement('div');
    const first = sortable ? 'avg' : 'recent'; // 今週の一覧は前回の差枚順
    const show = (key) => {
      const sorted = sortTargets(targets, key);
      const ranked = sorted.filter((t) => sortValue[key](t) != null).length;
      cardsBox.innerHTML = '';
      // 並び順の値がある店だけカードにする。値が無い店(差枚が該当なし・記録なし)は下に店名だけまとめる
      const withValue = sorted.filter((t) => sortValue[key](t) != null);
      // メーターの端は、この一覧の一番いい数値(前回・平均それぞれ)
      const barMax = { day: barPeak(targets.map(sortValue.recent)), avg: barPeak(targets.map(sortValue.avg)) };
      moreList(cardsBox, withValue.map((t, i) => toCard(t, i, ranked, pref, t.date || date, numbers, key, barMax)), storeCard);
      cardsBox.append(...noDataBox(sorted.filter((t) => sortValue[key](t) == null).map((t) => t.store.name)));
      const note = list.querySelector('.sort-note');
      if (note) note.textContent = `${pref}・${SORT_NOTE[key]}`;
      const hint = list.querySelector('.sort-hint');
      if (hint) {
        const n = Math.max(0, ...targets.map((t) => (t.recent || []).length)); // 並び替えの根拠にした実際の回数(記録が1件も無いのに「直近6回」と書かない)
        const unit = targets.every((t) => t.anniv) ? '年' : '回'; // 周年だけの日はカードが「直近N年」と書くので、ここも「回」でなく「年」にそろえる
        hint.textContent = key === 'recent' ? '(前回の差枚)' : n ? `(${n}${unit}の${key === 'win' ? '勝率' : '平均差枚'})` : '';
      }
    };
    if (sortable) {
      list.insertAdjacentHTML('beforeend', `${sortTabsHtml()}<p class="sort-hint"></p>`);
      let current = 'avg';
      list.querySelector('.chips').addEventListener('click', async (event) => {
        const button = event.target.closest('button[data-sort]');
        if (!button || button.dataset.sort === current) return;
        const key = button.dataset.sort;
        current = key;
        list.querySelectorAll('.chips button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
        show(key);
      });
    }
    list.append(cardsBox);
    show(first);
    after?.(list, targets, pref, date, numbers);
  };
}

// その日の強さランク: 対象の店の直近の記録(card の recent と同じ)をまとめて、プラスだった割合で決める
export const groupGrade = (targets) => recentGrade(targets.flatMap((t) => t.recent || []));

// 一覧の上に出す要約: 周年の店数・特定日の店数・その日のランク(判定できる時だけ)
function daySummary(targets) {
  const grade = groupGrade(targets);
  const items = [
    ['周年日', `${targets.filter((t) => t.anniv).length}<small>店</small>`],
    ['特定日', `${targets.filter((t) => (t.patterns || []).length).length}<small>店</small>`], // patterns が欠けた店で落ちない(他の所と同じ書き方)
    ...(grade ? [['強さランク', `<span class="grade grade--${grade}" aria-label="強さランク${grade}">${grade}</span>`]] : []),
  ];
  return `<dl class="day-summary" style="--cols:${items.length}">${items.map(([label, html]) => `<div><dt>${label}</dt><dd>${html}</dd></div>`).join('')}</dl>`;
}

// 特定日の中身(0のつく日・10日など)ごとの店数。多い順
function patternBreakdown(targets) {
  const counts = new Map();
  targets.forEach((t) => (t.patterns || []).forEach((p) => counts.set(p, (counts.get(p) || 0) + 1)));
  return [...counts].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${escapeHtml(p)} ${n}店`).join('・');
}

export const dayList = (list) => storeList(list, {
  load: loadDay,
  sortable: true,
  heading: (pref, date, targets) => {
    const grade = groupGrade(targets);
    return `<div class="list-band list-band--small"><h2 class="list-title">${dayLabel(date)} 狙うならここ!${
      grade ? ` <span class="grade grade--${grade}" aria-label="強さランク${grade}">${grade}</span>` : ''}</h2><p class="list-sub sort-note">${pref}・平均差枚が多い順</p></div>`;
  },
  empty: (pref, date) => `${pref}の${dayLabel(date)}に周年日・特定日の店はありません`,
});

// 今週(今日から7日先まで)の周年の店を、前回の差枚が多い順に。上の枠に共有画像(無料で見える数字だけ)を出す
export const weekList = (list) => storeList(list, {
  load: loadWeek,
  heading: (pref, date) => `<h2 class="list-title">今週の周年ランキング</h2>
      <p class="list-sub">${pref}・${dayLabel(date)}〜${dayLabel(weekEnd(date))}・前回の差枚が多い順</p>
      <div class="share"></div>`,
  empty: (pref) => `${pref}の今週に周年日の店はありません`,
  after: (box, targets, pref, from) => {
    const rows = targets.filter((t) => finiteOrNull(t.last?.avg_diff) != null) // NaN・空文字を共有画像に出さない
      .map((t) => ({ name: t.store.name, date: t.date, avg: t.last.avg_diff }));
    showShare(box.querySelector('.share'), rows, { pref, from, to: weekEnd(from) });
  },
});

