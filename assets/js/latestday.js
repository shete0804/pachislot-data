// ①今日・明日の「昨日」タブ: 公開データがあるいちばん新しい日に、県内で出た店の一覧
// 今日・明日と同じ形(並び替え3つ+右上の大きい値)。右上は前回でなく、その日の差枚(勝率順ならその日の勝率)
import { fetchDayAll, fetchDayTotals, fetchDayWins, fetchLatestDate, fetchStoreNumbers, fetchStores } from './api.js';
import { barHtml, barPeak, diffNumberHtml, gaugeDiff, gaugeHead, gaugeRate, moreList, noDataBox, sortBtnCount, storeCard } from './components.js';
import { dayLabel, escapeHtml, toISODate } from './format.js';
import { loadClosedSlugs, sortTabsHtml } from './daylist.js';

const V2_URL = new URL('../../', import.meta.url);

const parseDate = (iso) => {
  const [y, m, d] = String(iso ?? '').split('-').map(Number); // 日付が文字でなくても落ちない(Invalid Date になり、下で「データがありません」)
  return new Date(y, m - 1, d);
};

// 同じ読み込みを繰り返さない(県を切り替えても最新日と全店の日別は1回だけ。失敗は覚えない)
const memo = new Map();
function once(key, load) {
  if (!memo.has(key)) memo.set(key, load().catch((error) => { memo.delete(key); throw error; }));
  return memo.get(key);
}

const okNum = (v) => v != null && v !== '' && Number.isFinite(Number(v));

// タブに出す日付(最新日が昨日なら「昨日」、違えば「最新」と実際の日付)。取れなければ null
export async function latestTabLabel() {
  const date = await once(`latest:${toISODate(new Date())}`, fetchLatestDate);
  if (!date) return null;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const when = parseDate(date);
  if (Number.isNaN(when.getTime())) return null; // 日付の形が崩れていてもタブに「最新 該当なし」を出さない(一覧側と同じ扱い)
  return { label: toISODate(y) === date ? '昨日' : '最新', day: dayLabel(when) };
}

// その日の3つの値(差枚・勝率・平均G)を、並び順の値は右上、残り2つは下のメーターで出す(今日・明日と同じ形)
const SORTS_DAY = [['avg', '差枚順'], ['total', '総差枚順'], ['win', '勝率順'], ['g', '平均G順']];
const SORT_LABEL = { avg: '差枚が多い順', total: '総差枚が多い順', win: '勝率が高い順', g: '平均Gが多い順' };
const gText = (v) => `${Math.round(Number(v)).toLocaleString('ja-JP')}G`;
const noneNum = '<span class="big-num" style="font-size:16px">該当なし</span>';
const gaugeG = (v) => `<div class="gauge">${gaugeHead('平均G', '')}<b class="gauge__num${okNum(v) ? '' : ' gauge__num--none'}">${okNum(v) ? gText(v) : '該当なし'}</b></div>`;
function figureOf(item, key, peak) {
  const { row } = item;
  if (key === 'total') {
    return `${item.total == null ? noneNum : diffNumberHtml(item.total)}<span class="pill pill--data">総差枚</span>${item.total == null ? '' : barHtml('diff', item.total, peak)}`;
  }
  if (key === 'win') {
    return item.win == null ? noneNum
      : `<span class="big-num">${Math.round(item.win * 100)}%</span><span class="pill pill--data">${item.winCount}勝/${item.unitCount}台</span>${barHtml('rate', item.win * 100)}`;
  }
  if (key === 'g') return `${okNum(row.avg_g) ? `<span class="big-num">${gText(row.avg_g)}</span>` : noneNum}<span class="pill pill--data">平均G</span>`;
  return `${okNum(row.avg_diff) ? diffNumberHtml(row.avg_diff) : noneNum}<span class="pill pill--data">差枚</span>${barHtml('diff', row.avg_diff, peak)}`;
}
function belowOf(item, key, peak) {
  const parts = [];
  if (key === 'total') parts.push(gaugeDiff('平均差枚', item.row.avg_diff, '', '該当なし', peak));
  else if (key !== 'avg') parts.push(gaugeDiff('差枚', item.row.avg_diff, '', '該当なし', peak));
  if (key !== 'win') parts.push(gaugeRate(item.win == null ? 0 : item.unitCount, item.winCount, '該当なし', '台'));
  if (key !== 'g') parts.push(gaugeG(item.row.avg_g));
  return `<div class="card__gauges">${parts.join('')}</div>`;
}
const card = (item, numbers, sortKey, pref, ranked, peak) => {
  const { store, rank } = item;
  const number = numbers[store.slug];
  return storeCard({
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: 'data',
    title: rank ? `${pref}${rank}位/${ranked}店` : '該当なし', // 今日・明日のカードと同じ「東京1位/50店」の書き方
    name: store.name,
    area: store.ward,
    compact: true,
    figure: figureOf(item, sortKey, peak),
    below: belowOf(item, sortKey, peak),
  });
};

// list の中身を描く関数 render(pref) を返す。後から呼んだ分が勝つ
export function latestDayList(list) {
  const numbersPromise = Promise.resolve().then(fetchStoreNumbers).catch(() => ({})); // 台番号は付随情報。失敗しても一覧は描く
  let seq = 0;
  return async function render(pref) {
    const mine = ++seq;
    list.innerHTML = '<p class="state">読み込み中…</p>';
    let date;
    let rows;
    let stores;
    let wins;
    let totals;
    try {
      date = await once(`latest:${toISODate(new Date())}`, fetchLatestDate);
      if (date) // 最新日が無いとき、日付 null で日別を読みにいかない(下の「データがありません」を出す)
      [rows, stores, wins, totals] = await Promise.all([
        once(`day:${date}`, () => fetchDayAll(date)),
        once(`stores:${pref}`, async () => {
          const [all, closed] = await Promise.all([fetchStores(pref), loadClosedSlugs()]);
          return all.filter((s) => !closed.has(s.slug)); // 閉店の店は出さない
        }),
        once(`wins:${date}`, () => fetchDayWins(date)), // 失敗しても空配列(勝率は「該当なし」)
        once(`totals:${date}`, () => fetchDayTotals(date)), // 総差枚(失敗しても空配列。平均差枚×台数で補う)
      ]);
    } catch (error) {
      console.error(error);
      if (mine !== seq) return;
      list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
      document.getElementById('retry').addEventListener('click', () => render(pref));
      return;
    }
    const numbers = (await numbersPromise) ?? {};
    if (mine !== seq) return; // 読み込み中に県を切り替えた

    if (!date) { // 最新日が取れないとき「NaN/NaN」にせず、空と同じ文言
      list.innerHTML = `<p class="state">${escapeHtml(pref)}のデータがありません</p>`;
      return;
    }
    const when = parseDate(date);
    if (Number.isNaN(when.getTime())) { // 最新日の形が崩れていても「昨日 該当なし」と出さず、日が無いときと同じ文言にする(T778)
      list.innerHTML = `<p class="state">${escapeHtml(pref)}のデータがありません</p>`;
      return;
    }
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    // 昨日のデータが間に合っていない日は「最新」と正直に出す
    const label = toISODate(yesterday) === date ? `昨日 ${dayLabel(when)}` : `最新 ${dayLabel(when)}`;
    const bySlug = new Map(stores.map((s) => [s.slug, s]));
    const items = rows.filter((r) => bySlug.has(r.slug)).map((r) => ({ row: r, store: bySlug.get(r.slug) }));
    const inRows = new Set(rows.map((r) => r.slug));
    const missing = stores.filter((s) => !inRows.has(s.slug)); // その日の記録が無い店(未取得)は、並び替えを問わず「データなし」で下にまとめる
    if (!items.length) {
      list.innerHTML = `<h2 class="list-title">${label}の結果</h2><p class="state">${escapeHtml(pref)}の${label}のデータがありません</p>`;
      return;
    }
    // その日の勝率(台数ベース: 勝った台÷台数)。取れない店は「該当なし」
    const winBySlug = new Map(wins.map((w) => [w.slug, w]));
    items.forEach((item) => {
      const w = winBySlug.get(item.row.slug);
      const unit = Number(w?.unit_count);
      item.unitCount = unit;
      item.winCount = Number(w?.win_count);
      item.win = unit > 0 && Number.isFinite(item.winCount) && w?.win_count != null && w.win_count !== '' ? item.winCount / unit : null;
    });
    // 総差枚=店の全台の差枚合計(total_diff)。無ければ 平均差枚×台数。どちらも出せない店は値なし
    const totalBySlug = new Map((totals ?? []).map((t) => [t.slug, t.total_diff]));
    items.forEach((item) => {
      const t = totalBySlug.get(item.row.slug);
      const a = Number(item.row.avg_diff);
      item.total = okNum(t) ? Number(t) : (okNum(item.row.avg_diff) && item.unitCount > 0 ? Math.round(a * item.unitCount) : null);
    });
    // 値がある店を多い順。値が無い店(マイナスの日)は後ろ。同じ値は店名順
    const diff = (i) => (okNum(i.row.avg_diff) ? Number(i.row.avg_diff) : null); // NaN は「値なし」(並びが崩れない)
    const value = { avg: diff, total: (i) => i.total, win: (i) => i.win, g: (i) => (okNum(i.row.avg_g) ? Number(i.row.avg_g) : null) };
    const byName = (a, b) => String(a.store.name ?? '').localeCompare(String(b.store.name ?? ''), 'ja');
    list.innerHTML = `<div class="list-band list-band--small"><h2 class="list-title">${label}の結果</h2><p class="list-sub sort-note"></p></div>${sortTabsHtml(SORTS_DAY)}`;
    sortBtnCount(list, { avg: 1, total: 1, win: 1, g: 1 }, '日'); // 最新日1日ぶんの結果なので「(直近1日)」
    const cardsBox = document.createElement('div');
    list.append(cardsBox);
    const peaks = { avg: barPeak(items.map(diff)), total: barPeak(items.map((i) => i.total)) }; // 一覧の一番大きい数値(並び替えても変わらない)
    const show = (key) => {
      const peak = key === 'total' ? peaks.total : peaks.avg;
      const get = value[key];
      const sorted = [...items].sort((a, b) => {
        const va = get(a), vb = get(b);
        if (va == null && vb == null) return byName(a, b);
        if (va == null) return 1;
        if (vb == null) return -1;
        return vb - va || byName(a, b);
      });
      sorted.forEach((item, i) => { item.rank = get(item) != null ? i + 1 : 0; });
      list.querySelector('.sort-note').textContent = `${pref}・${items.length}店・${SORT_LABEL[key]}`;
      cardsBox.innerHTML = '';
      // 値のある店だけカードにする。値が無い店(差枚を公開しない店・まだ取れていない店)は、カードを並べず下に店名だけまとめる
      const withValue = sorted.filter((item) => get(item) != null);
      const noValue = sorted.filter((item) => get(item) == null);
      moreList(cardsBox, withValue, (item) => card(item, numbers, key, pref, withValue.length, peak));
      cardsBox.append(...noDataBox([
        ...noValue.map((i) => ({ name: i.store.name, noData: !okNum(i.row.avg_diff) })),
        ...missing.map((s) => ({ name: s.name, noData: true })),
      ]));
    };
    list.querySelector('.chips').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-sort]');
      if (!button || button.getAttribute('aria-pressed') === 'true') return;
      list.querySelectorAll('.chips button').forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
      show(button.dataset.sort);
    });
    show('avg');
  };
}
