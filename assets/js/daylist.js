// 選んだ日が周年日・特定日の店を、並び替え3つ(平均差枚順・前回の差枚順・勝率順)のリストで出す(①今日・明日と日ページで使う)
import { fetchDays, fetchStoreNumbers, fetchStores } from './api.js';
import { BAR_MAX, barHtml, barPeak, diffNumberHtml, lastDateText, moreList, noDataBox,sortBtnCount, storeCard } from './components.js';
import { isAnniversary, lastLabelFor, patternsForDate, matchingPatterns, pastAnniversaryDates, pastPatternDates } from './events.js';
import { condLabel, dayLabel, escapeHtml, rangeText, signedMai, slashDate, toISODate, winText } from './format.js';
import { showShare } from './share-image.js';
import { loadIndex } from './search.js';
import { findGap, firstDateOf } from './gap.js';

const V2_URL = new URL('../../', import.meta.url);
const RECENT = 6; // 会員のカードに出す回数(周年は年数)

// 記録のうち、店ごとにいちばん新しい1件(wanted はその店が見たい日付の集まり)
// 行の識別子: 店×その行の条件(同じ店が条件違いで複数行出る)
export const rowKey = (t) => `${t.store.slug}|${t.rowCond}`;
function latestByRow(rows, targets, wanted) {
  // 差枚の値がある行を優先(計算上の前回の日が値なし・未反映なら、値のあるいちばん新しい同条件の日で出す)。
  // 値のある行が1つも無い店だけ、値なしの最新行を残す。カードの日付は t.last.date(実際に出す日)
  const hasVal = (r) => r.avg_diff !== null && r.avg_diff !== undefined && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff));
  const out = new Map();
  for (const t of targets) {
    const k = rowKey(t);
    for (const row of rows) {
      if (row.slug !== t.store.slug || !wanted.get(k)?.has(row.date)) continue;
      const cur = out.get(k);
      if (!cur) { out.set(k, row); continue; }
      const better = hasVal(row) !== hasVal(cur) ? hasVal(row) : cur.date < row.date;
      if (better) out.set(k, row);
    }
  }
  return out;
}

// 閉店の店(closed_stores.json の状態が「閉店」で始まるもの。屋号変更は外さない)を一覧から外す。読めない時は外さない
let closedLoading;
export function loadClosedSlugs() {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000); // 返らない通信で止まらない
  closedLoading ||= fetch(new URL('../closed_stores.json', import.meta.url), { signal: ctl.signal })
    .then((r) => (r.ok ? r.json() : {})) // 本文を読む間も打ち切りの対象(timer は読み終えてから消す)
    .then((json) => new Set(Object.keys(json).filter((k) => String(json[k]?.['状態'] || '').startsWith('閉店'))))
    .catch(() => new Set())
    .finally(() => clearTimeout(timer));
  return closedLoading;
}

async function fetchOpenStores(pref) {
  const [stores, closed, numbers, index] = await Promise.all([
    fetchStores(pref), loadClosedSlugs(), fetchStoreNumbers().catch(() => ({})), loadIndex().catch(() => ({ stores: [] })),
  ]);
  // 店名の下の「区」: DB の ward が空の店は、検索辞書の市区で補う(ランキングと同じ。10枚中4枚しか出ない不具合の対策)
  const wards = new Map((index.stores || []).map((s) => [s.no, s.ward]));
  return stores.filter((s) => !closed.has(s.slug)).map((s) => (s.ward ? s : { ...s, ward: wards.get(numbers[s.slug]) || '' }));
}

// 条件(rowCond)ごと、周年は別の組に分ける
function groupByCond(targets) {
  const groups = new Map();
  targets.forEach((t) => { const g = t.anniv ? '周年' : `c:${t.rowCond}`; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(t); });
  return groups;
}

async function loadDay(pref, date) {
  const stores = await fetchOpenStores(pref);
  // 閉店でない地域の全店を数える(店の event_days では絞らない)。周年の店だけ周年日で集計
  // 全店×その日の全条件(周年を除く)で行を作る。周年の店は周年の行だけ。1行の条件(rowCond)は1つ
  const conds = patternsForDate(date);
  const targets = stores.flatMap((s) => (isAnniversary(s, date)
    ? [{ store: s, anniv: true, rowCond: '周年', cardCond: '周年', patterns: ['周年'] }]
    : conds.map((c) => ({ store: s, anniv: false, rowCond: c, cardCond: c, patterns: [c] }))));

  // 周年の店は前回の周年日、特定日だけの店は直近の同じ特定日を見る
  const annivDates = pastAnniversaryDates(date);
  // 先の日付を見る時は今日(0時)を起点に、今日より前の直近の同じ特定日を探す
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  // 昨日以前の日は、その日自身を含める(起点をその日の翌日にする)。今日・明日以降は今まで通り
  const isPast = date < today;
  const baseDate = date > today ? today : isPast ? new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1) : date;
  const dayIso = toISODate(date);
  targets.forEach((t) => {
    t.pastDates = t.anniv ? (isPast ? [dayIso, ...annivDates] : annivDates) : pastPatternDates([t.rowCond], baseDate, RECENT); // その行の条件の日だけ
  });
  // 条件(rowCond)ごと、周年は別の組にして rankByLast を呼び、結果を合わせて差枚順に並べ直す(calendar_tops.json の集計の分け方と同じ)
  const groups = groupByCond(targets);
  // 直近の回数も「前回」と同じ起点(過去の日ページで、その日より後の記録を混ぜない)
  const ranked = (await Promise.all([...groups.values()].map((g) => rankByLast(g, baseDate)))).flat();
  const sortKey = (t) => (!t.last ? -Infinity
    : Number.isFinite(Number(t.last.avg_diff)) && t.last.avg_diff !== null && t.last.avg_diff !== '' ? Number(t.last.avg_diff) : -Number.MAX_SAFE_INTEGER);
  ranked.sort((a, b) => (sortKey(b) === sortKey(a) ? Number(b.anniv) - Number(a.anniv) : sortKey(b) - sortKey(a)));
  if (isPast) {
    // その日の差枚が無い店は、古い日で代用せず「データなし」にする
    ranked.forEach((t) => { t.noData = !(t.last && t.last.date === dayIso && finiteOrNull(t.last.avg_diff) != null); });
  }
  if (isPast && ranked.length && ranked.every((t) => t.noData)) {
    ranked.length = 0; // その日の行が1件も無い=まだ取り込んでいない。全店の「該当なし」を並べず、直前の日の結果も出さない
    ranked.notImported = true;
  }
  return ranked;
}

// targets: [{ store, anniv, pastDates[] }]。pastDates の中でいちばん新しい記録を last に入れ、強い順に並べる
export async function rankByLast(targets, baseDate = new Date()) {
  targets.forEach((t) => { if (!t.rowCond) t.rowCond = t.anniv ? '周年' : (t.patterns?.[0] || ''); });
  const wanted = new Map(targets.map((t) => [rowKey(t), new Set(t.pastDates)]));
  // 直近6回分も同じ読み込みで取る。特定日は今日より前の6回(周年は pastDates が全年)
  const recentDates = new Map(targets.map((t) => [rowKey(t),
    t.anniv ? t.pastDates : pastPatternDates([t.rowCond], baseDate, RECENT * 3)])); // 差枚が空の日を飛ばして直近6回に届くよう、多めに読む
  const query = (group) => fetchDays(
    group.map((t) => t.store.slug),
    [...new Set(group.flatMap((t) => [...t.pastDates, ...(recentDates.get(rowKey(t)) || [])]))],
  );
  const rows = (await Promise.all([query(targets.filter((t) => t.anniv)), query(targets.filter((t) => !t.anniv))])).flat();
  const latest = latestByRow(rows, targets, wanted);

  // 差枚の多い順 → 値が無い → 記録なし。同じ組の中は周年が先
  const key = (t) => {
    const rec = latest.get(rowKey(t));
    if (!rec) return -Infinity;
    // NaN・数でない値は「値なし」と同じ扱い(比較が NaN になって並びが崩れない)
    return Number.isFinite(Number(rec.avg_diff)) && rec.avg_diff !== null && rec.avg_diff !== '' ? Number(rec.avg_diff) : -Number.MAX_SAFE_INTEGER;
  };
  targets.forEach((t) => { t.last = latest.get(rowKey(t)); });
  // 抜け判定: 店の最初の記録の日から昨日までの間に、当たる日なのに数字が無い日(途中の欠落)。回数が少ないだけは抜けにしない
  targets.forEach((t) => {
    const mine = rows.filter((r) => r.slug === t.store.slug); // 店の最初の記録日は店全体で見る
    t.gap = findGap(t.pastDates, mine, firstDateOf(mine));
  });
  targets.forEach((t) => {
    const dates = new Set(recentDates.get(rowKey(t)));
    // その行の条件の日で、差枚が入っている日だけを、新しい順に直近6回
    t.recent = rows.filter((r) => r.slug === t.store.slug && dates.has(r.date) && finiteOrNull(r.avg_diff) != null)
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT);
  });
  attachWins(targets);
  return targets.sort((a, b) => (key(b) === key(a) ? Number(b.anniv) - Number(a.anniv) : key(b) - key(a)));
}

const weekEnd = (from) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6);

// 今日から7日間(今のサイトの「今週の周年」と同じ範囲)が周年の店。1店は1回だけ出る
async function loadWeek(pref, from) {
  const stores = await fetchOpenStores(pref);
  const targets = [];
  for (let offset = 0; offset <= 6; offset++) {
    const date = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
    const pastDates = pastAnniversaryDates(date);
    stores.filter((s) => isAnniversary(s, date)).forEach((store) => targets.push({
      store, date, pastDates, anniv: true, rowCond: '周年', patterns: matchingPatterns(store.event_days, date),
    }));
  }
  return rankByLast(targets);
}

// 並び替えの種類(全部カードの過去の記録 t.recent / t.last から出す。追加の読み込みなし)
// 平均差枚順: 過去の記録の平均差枚の平均 / 前回の差枚順: 前回の差枚 / 勝率順: カードの勝率(プラスの日÷記録日数)
// 並び替えの名前は、この SORT_LABELS の1か所。括弧(直近N回)は format.js の rangeText で後ろに付く(画面の例は下の SORT_EXAMPLE)
export const SORT_LABELS = {
  avg: { tab: '平均差枚順', note: '平均差枚が多い順' },
  recent: { tab: '前回の差枚順', note: '前回の差枚が多い順' },
  win: { tab: '勝率順', note: '勝率が高い順' },
};
export const SORT_EXAMPLE = '前回の差枚順'; // 画面に出る形の見本。前回の差枚順には「直近N回」の括弧を付けない(利用者の指示 T2074)
export const SORTS = Object.entries(SORT_LABELS).map(([key, v]) => [key, v.tab]);
export const SORT_NOTE = Object.fromEntries(Object.entries(SORT_LABELS).map(([key, v]) => [key, v.note]));
// 数でない値(null・''・NaN)は null。順位の札と並びで「値なし」として後ろに回す
const NONE_NUM = '<span class="big-num" style="font-size:16px">該当なし</span>'; // 値なしの大きい表示(右上の3か所で共通)
const finiteOrNull = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
// 周年の記録で途中の年が抜けている店(例: 2023・2025 だけで 2024 が無い)。回数が少ないだけの店(開店が新しい等)は抜けとしない
export const hasYearGap = (t) => Boolean(t.gap?.hasGap); // 抜け(gap.js の findGap)の店。回数が少ないだけの店は抜けにしない
export const sortValue = {
  avg: (t) => {
    if (t.noData || hasYearGap(t)) return null; // 抜けの店は順位に入れず、該当なしの店側に回す(その日の数字が無い店も)
    // 空文字は Number('')=0 で「0枚の日」になってしまうので、finiteOrNull と同じく値なし扱い
    const v = (t.recent || []).map((r) => finiteOrNull(r.avg_diff)).filter((x) => x !== null);
    return v.length ? v.reduce((p, c) => p + c, 0) / v.length : null;
  },
  recent: (t) => (t.noData || hasYearGap(t) ? null : finiteOrNull(t.last?.avg_diff)),
  win: (t) => (t.noData || hasYearGap(t) ? null : finiteOrNull(t.winRate)),
};

// 勝率はカードに出ている過去の記録(recent)のプラスの日数/日数。記録が1日も無い店だけ空
function attachWins(targets) {
  targets.forEach((t) => {
    // 差枚が取れていない日は負けに数えない(日数にも入れない)
    const valued = (t.recent || []).filter((r) => finiteOrNull(r.avg_diff) != null);
    const days = valued.length;
    const wins = valued.filter((r) => Number(r.avg_diff) > 0).length;
    t.winRate = days && !hasYearGap(t) ? wins / days : null; // 途中の年が抜けた店は勝率を出さない
    t.winText = winText(wins, days, '日');
  });
}

// 並び替えのタブ(今日・明日と日付条件で共通)
// 4つ以上のときは3列だと最後の1つが下の段に1つだけ残るので、個数ぶんの列にする(昨日タブの4つ)
export const sortTabsHtml = (sorts = SORTS) => `<div class="chips chips--three" role="group" aria-label="並び替え"${
  sorts.length > 3 ? ` style="grid-template-columns:repeat(${sorts.length},minmax(0,1fr))"` : ''}>${
  sorts.map(([key, label], i) => `<button type="button" data-sort="${key}" aria-pressed="${i === 0}">${label}<small class="sort-count"></small></button>`).join('')}</div>`;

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

// 選んだ並び順の値を、カード右上に大きく1つだけ出す(平均差枚・前回の差枚・勝率)
export function figureFor(t, key, max = BAR_MAX) {
  if (key === 'win') {
    if (t.winRate == null) return NONE_NUM; // 勝率の欄に「差枚」と書かない(値なしは「該当なし」)
    return `<span class="big-num">${Math.round(t.winRate * 100)}%</span><span class="pill pill--data">${escapeHtml(t.winText.replace(/^\d+%/, ''))}</span>${barHtml('rate', t.winRate * 100)}`;
  }
  if (key === 'avg') {
    const v = sortValue.avg(t);
    const ds = (t.recent || []).filter((r) => finiteOrNull(r.avg_diff) != null).map((r) => r.date).filter(Boolean).sort(); // 差枚が空の日は平均に入れないので、日付の範囲にも入れない(「n回平均」と範囲を一致させる)
    const md = (d) => String(d).slice(5).replace(/^0/, '').replace(/-0?/, '/'); // 2026-10-05 → 10/5(右の札は短く。年は出さない)
    // 周年日は毎年同じ月日なので年が要る。年をまたぐ範囲も年つき。同じ年の中だけ月日で短く
    const withYear = ds.length > 1 && ds[0].slice(0, 4) !== ds[ds.length - 1].slice(0, 4);
    const fmt = (d) => (withYear ? slashDate(d) : md(d));
    // 周年日(毎年同じ月日)は月日を書かず、年だけ「2021〜2026年」
    const yearly = ds.length > 0 && (t.anniv || (ds.length > 1 && ds.every((d) => d.slice(5) === ds[0].slice(5)))); // 周年は記録が1年分だけでも月日を書かない
    const span = !ds.length ? '' : yearly ? (ds[0].slice(0, 4) === ds[ds.length - 1].slice(0, 4) ? `${ds[0].slice(0, 4)}年` : `${ds[0].slice(0, 4)}~${ds[ds.length - 1].slice(0, 4)}年`) : ds.length === 1 ? fmt(ds[0]) : `${fmt(ds[0])}~${fmt(ds[ds.length - 1])}`; // 日付は n/n~n/n(n回平均)の形。1回だけのとき「10/5~10/5」にしない
    const none = v == null && (t.recent || []).length ? NONE_NUM : '';// 記録はあるが差枚が空: 他の並び順と同じ「該当なし」(該当なしは記録なしだけ)
    // 平均が出せない(v が無い)ときは「(6回平均)」と書かない・中身が空の札も出さない
    const pill = v != null && span ? `<span class="pill pill--data">${span}(${(t.recent || []).filter((r) => finiteOrNull(r.avg_diff) != null).length || ds.length}${yearly ? '年' : '回'}平均)</span>` : '';
    return `${none || diffNumberHtml(v == null ? null : Math.round(v))}${pill}${barHtml('diff', v, max.avg)}`;
  }
  // 前回の差枚順: 前回の差枚を右上に大きく、呼び名は「前回の差枚 日付」
  if (!t.last) return '<span class="pill">前回の差枚 該当なし</span>';
  const lv = t.last.avg_diff;
  const big = finiteOrNull(lv) == null ? NONE_NUM : diffNumberHtml(lv);
  const lastDateRaw = t.anniv ? lastDateText(t.last, '年') : (String(t.last.date ?? '').startsWith(`${new Date().getFullYear()}-`) ? slashDate(t.last.date).replace(/^\d+\//, '') : slashDate(t.last.date));
  const lastDate = lastDateRaw === '該当なし' ? '' : lastDateRaw; // 日付が無い行で「前回 該当なし」と日付欄に出さない // 周年は月日を書かず年だけ。今年の日付は年を省く(components.js のカードと同じ書き方)
  return `${big}<span class="pill pill--data">前回${lastDate ? ` ${lastDate}` : ''}</span>${barHtml('diff', finiteOrNull(lv), max.day)}`;
}

function toCard(t, index, ranked, pref, date, numbers, sortKey = 'avg', barMax = BAR_MAX) {
  const number = numbers[t.store.slug];
  return {
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: t.anniv ? 'anniv' : 'event',
    title: t.anniv ? '周年日' : condLabel(t.rowCond || '特定日'), // 見出しはその行の条件1つ(6回・前回・勝率もこの条件の日だけ)
    chips: [],
    name: t.store.name,
    area: t.store.ward,
    // 値が無い店には順位の札を付けない
    rank: sortValue[sortKey](t) != null ? `${pref}${index + 1}位/${ranked}店` : '',
    lastLabel: t.anniv ? lastLabelFor(t) : `前回の${condLabel(t.rowCond)}`,
    figure: figureFor(t, sortKey, barMax) ?? undefined,
    barMax,
    last: t.last,
    recent: t.recent,
    summary: '', // どの並び順でも、カードの表示は同じ(前回の差枚と過去の平均・勝率はカードにすでに出ている)
    compact: true,
    sortKey, // 右上に出す値の種類。下には、それ以外の2つを出す
  };
}

// 店のカードの下に開く、その店の他の条件の行(条件名・期間・平均・前回・勝率)。数字は各行の直近の記録だけで出す
// 小さいカードは大きいカードと同じ storeCard に size=small を付けて出す(別の書き方を作らない)
function altViewsHtml(alts, pref, date, numbers, sortKey, barMax) {
  if (!alts.length) return '';
  const cards = alts.map((t) => storeCard({ ...toCard(t, 0, 0, pref, date, numbers, sortKey, barMax), rank: '', href: '', size: 'small' })).join('');
  return `<details class="alt-views"><summary><span class="alt-open">別観点で見る(${alts.length})</span><span class="alt-close">閉じる</span></summary>${cards}</details>`;
}

// list の中身を描く関数を返す。後から呼んだ分が勝つ
// load で対象の店を読み、heading で見出し、empty で0店のときの文を作る
const LOAD_TIMEOUT_MS = 60000; // load がこの時間返らなければ「読み込めませんでした」にする(api.js は1回12秒×最大4回=約53秒まで粘るので、それより長くする。15秒だと粘っている途中で打ち切っていた)

function storeList(list, { load, heading, empty, after, sortable }) {
  const storeNumbers = Promise.resolve().then(fetchStoreNumbers).catch(() => ({})); // 店番号が取れなくても一覧は出す
  let seq = 0;
  return async function render(pref, date) {
    const mine = ++seq;
    list.innerHTML = '<p class="state">読み込み中…</p>';
    let targets;
    // fix-20270101-top: どの経路(例外・握りつぶされた待ち)でも、この時間を過ぎたら「読み込み中…」を失敗表示+再試行に置き換える見張り
    let settled = false;
    const showFail = () => {
      list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">再試行</button>';
      list.querySelector('#retry')?.addEventListener('click', () => render(pref, date));
    };
    const watchdog = setTimeout(() => { if (!settled && mine === seq) { console.warn('render watchdog'); seq++; showFail(); } }, LOAD_TIMEOUT_MS + 30000);
    try {
    // 時間切れ(通信が遅い)のときだけ、画面に出す前に1回自動で取り直す
    const attemptLoad = async () => {
      let timer;
      try {
        const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('load timeout')), LOAD_TIMEOUT_MS); });
        return await Promise.race([load(pref, date), timeout]);
      } finally {
        clearTimeout(timer);
      }
    };
    let autoRetried = false;
    try {
      try {
        targets = await attemptLoad();
      } catch (error) {
        if (error.message !== 'load timeout' || mine !== seq || autoRetried) throw error;
        autoRetried = true;
        console.warn('load timeout: 1回だけ自動で取り直す');
        targets = await attemptLoad();
      }
    } catch (error) {
      console.error(error);
      if (mine !== seq) return;
      showFail();
      return;
    }
    const numbers = await Promise.race([storeNumbers, new Promise((resolve) => setTimeout(() => resolve({}), 8000))]); // 店番号が返らなくても一覧は出す
    if (mine !== seq) return; // 読み込み中に日や県を切り替えた
    try {

    if (targets.notImported) {
      list.innerHTML = '<p class="state">この日のデータはまだありません</p>';
      return;
    }
    if (!targets.length) {
      list.innerHTML = `<p class="state">${empty(escapeHtml(pref), date)}</p>`;
      return;
    }
    list.innerHTML = heading(escapeHtml(pref), date, targets);
    // 今週の一覧は店ごとに周年の日が違うので、店の日付(t.date)があればそれを使う
    const cardsBox = document.createElement('div');
    const first = sortable ? 'avg' : 'recent'; // 今週の一覧は前回の差枚順
    const show = (key) => {
      const allSorted = sortTargets(targets, key);
      // 1店1行: 店ごとに最初の1行だけを順位に載せる(周年の店は周年の行。同点は平均差枚→条件の細かさ)
      const byStore = new Map();
      allSorted.forEach((t) => { (byStore.get(t.store.slug) || byStore.set(t.store.slug, []).get(t.store.slug)).push(t); });
      const val = (t) => sortValue[key](t);
      const avgOf = (t) => sortValue.avg(t) ?? -Infinity;
      const fine = (t) => String(t.rowCond || '').length;
      const best = (rows) => {
        const ann = rows.find((t) => t.anniv);
        if (ann) return ann;
        return rows.reduce((a, b) => {
          const va = val(a), vb = val(b);
          if (va == null && vb == null) return a;
          if (va == null) return b;
          if (vb == null) return a;
          if (vb !== va) return vb > va ? b : a;
          if (avgOf(b) !== avgOf(a)) return avgOf(b) > avgOf(a) ? b : a;
          return fine(b) > fine(a) ? b : a;
        });
      };
      const altOf = new Map();
      const picks = new Set();
      byStore.forEach((rows, slug) => { const p = best(rows); picks.add(p); altOf.set(p, sortTargets(rows.filter((t) => t !== p), key)); });
      const sorted = allSorted.filter((t) => picks.has(t));
      const ranked = sorted.filter((t) => val(t) != null).length;
      cardsBox.innerHTML = '';
      // 並び順の値がある店だけカードにする。値が無い店(差枚が該当なし・記録なし)は下に店名だけまとめる
      const withValue = sorted.filter((t) => val(t) != null);
      // メーターの端は、この一覧の一番いい数値(前回・平均それぞれ)
      const barMax = { day: barPeak(targets.map(sortValue.recent)), avg: barPeak(targets.map(sortValue.avg)) };
      const items = withValue.map((t, i) => ({ card: toCard(t, i, ranked, pref, t.date || date, numbers, key, barMax), alts: altOf.get(t) || [] }));
      moreList(cardsBox, items, (it) => `<div class="card-wrap">${storeCard({ ...it.card, inner: altViewsHtml(it.alts, pref, date, numbers, key, barMax) })}</div>`);
      cardsBox.append(...noDataBox(sorted.filter((t) => val(t) == null).map((t) => ({ name: t.store.name, gap: t.gap, noData: Boolean(t.noData) }))));
      const note = list.querySelector('.sort-note');
      if (note) note.textContent = `${pref}・${SORT_NOTE[key]}`;
      // 回数はボタンの下に出す(共通部品)。並び替えの根拠にした実際の回数(記録が1件も無いのに「直近6回」と書かない)
      const n = Math.max(0, ...targets.map((t) => (t.recent || []).length));
      const unit = targets.every((t) => t.anniv) ? '年' : '回'; // 周年だけの日はカードが「直近N年」と書くので「年」にそろえる
      sortBtnCount(list, { avg: n, recent: 0, win: n }, unit); // 共通部品(components.js)。括弧の文字は下で format.js の rangeText に統一
      const counts = { avg: n, recent: 0, win: n }; // 前回の差枚順は直近1回しか見ないので括弧は付けない
      list.querySelectorAll('button[data-sort] .sort-count').forEach((el) => { el.textContent = rangeText(counts[el.closest('button').dataset.sort], unit); }); // 括弧は format.js の rangeText 1か所
    };
    if (sortable) {
      list.insertAdjacentHTML('beforeend', `${sortTabsHtml()}`);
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
    } catch (error) {
      // 描く途中の例外でも「読み込み中…」のまま残さない
      console.error(error);
      list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">再試行</button>';
      list.querySelector('#retry')?.addEventListener('click', () => render(pref, date));
    }
    } finally { settled = true; clearTimeout(watchdog); } // fix-20270101-top
  };
}

export const dayList = (list) => storeList(list, {
  load: loadDay,
  sortable: true,
  heading: (pref, date) =>
    `<div class="list-band list-band--small"><h2 class="list-title">${dayLabel(date)} 狙うならここ!</h2><p class="list-sub sort-note">${pref}・平均差枚が多い順</p></div>`,
  empty: (pref, date) => `${pref}の${dayLabel(date)}に周年日・特定日の店はありません`,
});

// 今週(今日から7日間)の周年の店を、前回の差枚が多い順に。上の枠に共有画像(無料で見える数字だけ)を出す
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

