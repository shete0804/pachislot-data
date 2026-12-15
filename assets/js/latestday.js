// ①今日・明日の「昨日」タブ: 公開データがあるいちばん新しい日に、県内で出た店を平均差枚が多い順に出す
// (みんレポの新着・スロマップの昨日の差枚にあたる。無料で全店。並べ替え・ほかの日は ④ランキングの日別)
import { fetchDayAll, fetchLatestDate, fetchStoreNumbers, fetchStores } from './api.js';
import { diffNumberHtml, moreList, storeCard } from './components.js';
import { dayLabel, escapeHtml, toISODate } from './format.js';
import { loadClosedSlugs } from './daylist.js';

const V2_URL = new URL('../../', import.meta.url);

const parseDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

// 同じ読み込みを繰り返さない(県を切り替えても最新日と全店の日別は1回だけ。失敗は覚えない)
const memo = new Map();
function once(key, load) {
  if (!memo.has(key)) memo.set(key, load().catch((error) => { memo.delete(key); throw error; }));
  return memo.get(key);
}

const card = (row, store, rank, numbers) => {
  const number = numbers[store.slug];
  const g = row.avg_g == null || row.avg_g === '' || !Number.isFinite(Number(row.avg_g)) ? '該当なし' : `${Number(row.avg_g).toLocaleString('ja-JP')}G`;
  return storeCard({
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: 'data',
    title: rank ? `第${rank}位` : '該当なし',
    name: store.name,
    area: store.ward,
    // 今日・明日のカードと同じ低いカード(左に店名・エリア、右に差枚)
    compact: true,
    figure: `${diffNumberHtml(row.avg_diff)}<span class="pill pill--data">平均G ${g}</span>`,
  });
};

// list の中身を描く関数 render(pref) を返す。後から呼んだ分が勝つ
export function latestDayList(list) {
  const numbersPromise = fetchStoreNumbers();
  let seq = 0;
  return async function render(pref) {
    const mine = ++seq;
    list.innerHTML = '<p class="state">読み込み中…</p>';
    let date;
    let rows;
    let stores;
    try {
      date = await once('latest', fetchLatestDate);
      [rows, stores] = await Promise.all([
        once(`day:${date}`, () => fetchDayAll(date)),
        once(`stores:${pref}`, async () => {
          const [all, closed] = await Promise.all([fetchStores(pref), loadClosedSlugs()]);
          return all.filter((s) => !closed.has(s.slug)); // 閉店の店は出さない
        }),
      ]);
    } catch (error) {
      console.error(error);
      if (mine !== seq) return;
      list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
      document.getElementById('retry').addEventListener('click', () => render(pref));
      return;
    }
    const numbers = await numbersPromise;
    if (mine !== seq) return; // 読み込み中に県を切り替えた

    if (!date) { // 最新日が取れないとき「NaN/NaN」にせず、空と同じ文言
      list.innerHTML = `<p class="state">${escapeHtml(pref)}のデータがありません</p>`;
      return;
    }
    const when = parseDate(date);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    // 昨日のデータが間に合っていない日は「最新」と正直に出す
    const label = toISODate(yesterday) === date ? `昨日 ${dayLabel(when)}` : `最新 ${dayLabel(when)}`;
    const bySlug = new Map(stores.map((s) => [s.slug, s]));
    const items = rows.filter((r) => bySlug.has(r.slug)).map((r) => ({ row: r, store: bySlug.get(r.slug) }));
    const rankUrl = new URL('ranking/', V2_URL);
    rankUrl.hash = `day/diff/${date}`;
    const more = `<a class="day-link" href="${escapeHtml(rankUrl.href)}">市区での絞り込み・勝率順・ほかの日は日別ランキング</a>`;
    if (!items.length) {
      list.innerHTML = `<h2 class="list-title">${label}の出た店</h2><p class="state">${escapeHtml(pref)}の${label}のデータがありません</p>${more}`;
      return;
    }
    // 値がある店を平均差枚の多い順。値が無い店(マイナスの日)は後ろ。同じ値は店名順
    const has = (item) => item.row.avg_diff != null && item.row.avg_diff !== '' && Number.isFinite(Number(item.row.avg_diff)); // NaN は「値なし」と同じ扱い(並びが崩れない)
    const value = (item) => (has(item) ? Number(item.row.avg_diff) : -Number.MAX_VALUE);
    items.sort((a, b) => value(b) - value(a) || String(a.store.name ?? '').localeCompare(String(b.store.name ?? ''), 'ja'));
    items.forEach((item, i) => { item.rank = has(item) ? i + 1 : 0; });
    list.innerHTML = `<h2 class="list-title">${label}の出た店</h2>
      <p class="list-sub">${escapeHtml(pref)}・${items.length}店・平均差枚が多い順</p>${more}`;
    moreList(list, items, (item) => card(item.row, item.store, item.rank, numbers));
  };
}
