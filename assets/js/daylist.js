// 選んだ日が周年日・特定日の店を、前回の差枚が多い順の1つのリストで出す(①今日・明日と日ページで使う)
import { fetchDays, fetchDayTotals, fetchDayWins, fetchStoreNumbers, fetchStores } from './api.js';
import { member } from './auth.js';
import { moreList, recentGrade, storeCard } from './components.js';
import { isAnniversary, lastLabelFor, matchingPatterns, pastAnniversaryDates, pastPatternDates } from './events.js';
import { dayLabel, escapeHtml } from './format.js';
import { showShare } from './share-image.js';

const V2_URL = new URL('../../', import.meta.url);
const RECENT = 6; // 会員のカードに出す回数(周年は年数)

// 記録のうち、店ごとにいちばん新しい1件(wanted はその店が見たい日付の集まり)
function latestBySlug(rows, wanted) {
  const out = new Map();
  for (const row of rows) {
    if (!wanted.get(row.slug)?.has(row.date)) continue;
    if (!out.has(row.slug) || out.get(row.slug).date < row.date) out.set(row.slug, row);
  }
  return out;
}

async function loadDay(pref, date) {
  const stores = await fetchStores(pref);
  const targets = stores
    .map((s) => ({ store: s, patterns: matchingPatterns(s.event_days, date), anniv: isAnniversary(s, date) }))
    .filter((t) => t.anniv || t.patterns.length);

  // 周年の店は前回の周年日、特定日だけの店は直近の同じ特定日を見る
  const annivDates = pastAnniversaryDates(date);
  targets.forEach((t) => { t.pastDates = t.anniv ? annivDates : pastPatternDates(t.patterns, date); });
  return rankByLast(targets);
}

// targets: [{ store, anniv, pastDates[] }]。pastDates の中でいちばん新しい記録を last に入れ、強い順に並べる
export async function rankByLast(targets) {
  const wanted = new Map(targets.map((t) => [t.store.slug, new Set(t.pastDates)]));
  // 直近6回分も同じ読み込みで取る。特定日は今日より前の6回(周年は pastDates が全年)
  const recentDates = new Map(targets.map((t) => [t.store.slug,
    t.anniv ? t.pastDates : pastPatternDates(t.patterns, new Date(), RECENT)]));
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
    return rec.avg_diff ?? -Number.MAX_SAFE_INTEGER;
  };
  targets.forEach((t) => { t.last = latest.get(t.store.slug); });
  targets.forEach((t) => {
    const dates = new Set(recentDates.get(t.store.slug));
    t.recent = rows.filter((r) => r.slug === t.store.slug && dates.has(r.date))
      .sort((a, b) => b.date.localeCompare(a.date)).slice(0, RECENT);
  });
  return targets.sort((a, b) => (key(b) === key(a) ? Number(b.anniv) - Number(a.anniv) : key(b) - key(a)));
}

const weekEnd = (from) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);

// 今日から7日先まで(今のサイトの「今週の周年」と同じ範囲)が周年の店。1店は1回だけ出る
async function loadWeek(pref, from) {
  const stores = await fetchStores(pref);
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

// 並び替えの種類。平均差枚は今までどおり。総差枚・勝率は classic.html と同じ範囲
// 総差枚: マイナスの日の値は会員だけ(無料はぼかし)。勝率: 全員に公開(day_win_stats)
const SORTS = [['avg', '平均差枚順'], ['total', '総差枚順'], ['win', '勝率順']];
const SORT_NOTE = { avg: '前回の平均差枚が多い順', total: '前回の総差枚が多い順', win: '前回の勝率が高い順' };
const sortValue = {
  avg: (t) => t.last?.avg_diff,
  total: (t) => t.total,
  win: (t) => t.winRate,
};

// 各店の「前回の日」の総差枚と勝率を付ける(日ごとに1回ずつ読む。読めない列は null のまま)
async function attachExtras(targets) {
  const dates = [...new Set(targets.map((t) => t.last?.date).filter(Boolean))];
  const byDate = new Map(await Promise.all(dates.map(async (d) => {
    const [totals, wins] = await Promise.all([fetchDayTotals(d), fetchDayWins(d)]);
    return [d, {
      totals: new Map(totals.map((r) => [r.slug, r.total_diff])),
      wins: new Map(wins.filter((r) => r.unit_count > 0).map((r) => [r.slug, r])),
    }];
  })));
  targets.forEach((t) => {
    const day = t.last && byDate.get(t.last.date);
    t.total = day?.totals.get(t.store.slug) ?? null;
    const w = day?.wins.get(t.store.slug);
    t.winRate = w ? w.win_count / w.unit_count : null;
    t.winText = w ? `${Math.round((w.win_count / w.unit_count) * 100)}%(${w.win_count}/${w.unit_count}台)` : '';
  });
}

// 値のある店を値の大きい順、値の無い店は後ろ(元の順を保つ)
function sortTargets(targets, key) {
  const get = sortValue[key];
  return targets.map((t, i) => [t, i]).sort(([a, i], [b, j]) => {
    const va = get(a), vb = get(b);
    if (va == null && vb == null) return i - j;
    if (va == null) return 1;
    if (vb == null) return -1;
    return vb - va || i - j;
  }).map(([t]) => t);
}

// 総差枚・勝率の1行(並び替えがその項目のときだけカードの下に出す)
function extraLine(t, key) {
  if (key === 'total') {
    if (t.total != null) return `総差枚 <b class="recent-num"><span class="${t.total >= 0 ? 'plus' : 'minus'}">${t.total >= 0 ? '+' : ''}${t.total.toLocaleString()}枚</span></b>`;
    return member || !t.last ? '総差枚 <b class="recent-num">データなし</b>' : '総差枚 <b class="recent-num"><span class="locked minus">-█,███</span>枚</b>(会員で表示)';
  }
  return `勝率 <b class="recent-num">${t.winText || 'データなし'}</b>`;
}

function toCard(t, index, ranked, pref, date, numbers, sortKey = 'avg') {
  const number = numbers[t.store.slug];
  return {
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: t.anniv ? 'anniv' : 'event',
    title: t.anniv ? `${dayLabel(date)} 周年` : t.patterns.join('・'),
    chips: t.anniv ? t.patterns : [],
    name: t.store.name,
    area: t.store.ward,
    // 値が無い店には順位の札を付けない
    rank: sortValue[sortKey](t) != null ? `${pref}${index + 1}位/${ranked}店` : '',
    lastLabel: lastLabelFor(t),
    last: t.last,
    recent: t.recent,
    summary: sortKey === 'avg' ? '' : extraLine(t, sortKey),
    compact: true,
  };
}

// list の中身を描く関数を返す。後から呼んだ分が勝つ
// load で対象の店を読み、heading で見出し、empty で0店のときの文を作る
function storeList(list, { load, heading, empty, after, sortable }) {
  const storeNumbers = fetchStoreNumbers();
  let seq = 0;
  return async function render(pref, date) {
    const mine = ++seq;
    list.innerHTML = '<p class="state">読み込み中...</p>';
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
    const show = (key) => {
      const sorted = key === 'avg' ? targets : sortTargets(targets, key);
      const ranked = sorted.filter((t) => sortValue[key](t) != null).length;
      cardsBox.innerHTML = '';
      moreList(cardsBox, sorted.map((t, i) => toCard(t, i, ranked, pref, t.date || date, numbers, key)), storeCard);
      const note = list.querySelector('.sort-note');
      if (note) note.textContent = `${pref}・${SORT_NOTE[key]}`;
    };
    if (sortable) {
      list.insertAdjacentHTML('beforeend', `<div class="chips chips--three" role="group" aria-label="並び替え">${
        SORTS.map(([key, label], i) => `<button type="button" data-sort="${key}" aria-pressed="${i === 0}">${label}</button>`).join('')}</div>`);
      let current = 'avg';
      let extrasReady;
      list.querySelector('.chips').addEventListener('click', async (event) => {
        const button = event.target.closest('button[data-sort]');
        if (!button || button.dataset.sort === current) return;
        const key = button.dataset.sort;
        current = key;
        list.querySelectorAll('.chips button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
        if (key !== 'avg') {
          extrasReady ??= attachExtras(targets).catch((error) => { console.warn(error); });
          await extrasReady;
          if (mine !== seq || current !== key) return;
        }
        show(key);
      });
    }
    list.append(cardsBox);
    show('avg');
    after?.(list, targets, pref, date, numbers);
  };
}

// その日の強さランク: 対象の店の直近の記録(card の recent と同じ)をまとめて、プラスだった割合で決める
export const groupGrade = (targets) => recentGrade(targets.flatMap((t) => t.recent || []));

// 一覧の上に出す要約: 周年の店数・特定日の店数・その日のランク(判定できる時だけ)
function daySummary(targets) {
  const grade = groupGrade(targets);
  const items = [
    ['周年', `${targets.filter((t) => t.anniv).length}<small>店</small>`],
    ['特定', `${targets.filter((t) => t.patterns.length).length}<small>店</small>`],
    ...(grade ? [['強さランク', `<span class="grade grade--${grade}" aria-label="強さランク${grade}">${grade}</span>`]] : []),
  ];
  return `<dl class="day-summary" style="--cols:${items.length}">${items.map(([label, html]) => `<div><dt>${label}</dt><dd>${html}</dd></div>`).join('')}</dl>`;
}

// 特定日の中身(0のつく日・10日など)ごとの店数。多い順
function patternBreakdown(targets) {
  const counts = new Map();
  targets.forEach((t) => t.patterns.forEach((p) => counts.set(p, (counts.get(p) || 0) + 1)));
  return [...counts].sort((a, b) => b[1] - a[1]).map(([p, n]) => `${escapeHtml(p)} ${n}店`).join('・');
}

export const dayList = (list) => storeList(list, {
  load: loadDay,
  sortable: true,
  heading: (pref, date, targets) => `${daySummary(targets)}
      <div class="list-band"><h2 class="list-title">${dayLabel(date)} 狙うならここ!</h2><p class="list-sub sort-note">${pref}・前回の平均差枚が多い順</p>${
  patternBreakdown(targets) ? `<p class="list-sub">特定: ${patternBreakdown(targets)}</p>` : ''}</div>`,
  empty: (pref, date) => `${pref}の${dayLabel(date)}に周年日・特定日の店はありません`,
});

// 今週(今日から7日先まで)の周年の店を、前回の平均差枚が多い順に。上の枠に共有画像(無料で見える数字だけ)を出す
export const weekList = (list) => storeList(list, {
  load: loadWeek,
  heading: (pref, date) => `<h2 class="list-title">今週の周年ランキング</h2>
      <p class="list-sub">${pref}・${dayLabel(date)}〜${dayLabel(weekEnd(date))}・前回の平均差枚が多い順</p>
      <div class="share"></div>`,
  empty: (pref) => `${pref}の今週に周年日の店はありません`,
  after: (box, targets, pref, from) => {
    const rows = targets.filter((t) => t.last?.avg_diff != null)
      .map((t) => ({ name: t.store.name, date: t.date, avg: t.last.avg_diff }));
    showShare(box.querySelector('.share'), rows, { pref, from, to: weekEnd(from) });
  },
});

