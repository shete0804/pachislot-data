// 機種別・シリーズ別の「強い店」の順位の表示(ランキングの機種別・シリーズ別と、機種ページ k/ で共通)。
// 公開ファイル(v2_build/series.py が作る v2/assets/rank/<県>.json)には上位3店だけ。4位以下は会員の置き場
import { fetchMemberRank } from '../api.js';
import { member } from '../auth.js';
import { diffNumberHtml, moreList, storeCard } from '../components.js';
import { escapeHtml } from '../format.js';
import { paywallBox } from '../paywall.js';
import { once } from './cache.js';
import { fillTop3, top3Slot } from './top3-slot.js';

export const FREE_TOP = 3; // 無料で見せる順位
const V2_URL = new URL('../../../', import.meta.url);
const RANK_URL = new URL('../../rank/', import.meta.url);

export const storeHref = (number) => (number ? new URL(`s/${number}/`, V2_URL).href : '');

export const loadRank = (prefNo) => once(`rank:${prefNo}`, async () => {
  const res = await fetch(new URL(`${prefNo}.json`, RANK_URL));
  if (!res.ok) throw new Error(`rank: ${res.status}`);
  return res.json();
});

// 機種ページの専用URL(v2_build/kishu_pages.py が作る対応表。無ければ null)
export const loadPages = () => once('kishu-pages', async () => {
  const res = await fetch(new URL('../../kishu_pages.json', import.meta.url));
  return res.ok ? res.json() : {};
}).catch(() => ({}));

export const pageHref = (pages, key) => (pages[key] ? new URL(`k/${pages[key]}/`, V2_URL).href : '');

/**
 * list に、その県のその機種(シリーズ)の順位を出す。
 * ctx: { data(rank/<県>.json), prefNo, pref, key('m:名前' か 's:名前'), name, storeOf(店番号→{name, ward}), current() }
 * 順位に出せる店が無ければ false を返す(list には何も書かない)
 */
export async function renderRankList(list, ctx) {
  const { data, prefNo, pref, key, name, storeOf, current, pages = {} } = ctx;
  const [count, top] = data.items[key] || [0, []];
  if (!count) return false;
  const full = member ? (await once(`member-rank:${prefNo}`, () => fetchMemberRank(prefNo)))?.items[key] : null;
  if (!current()) return true;
  const card = ([no, avg, rate, units, days], i) => storeCard({
    href: storeHref(no),
    kind: 'data',
    title: `第${i + 1}位`,
    name: storeOf(no)?.name || '',
    area: storeOf(no)?.ward || '',
    figure: `<div class="card__figure">${diffNumberHtml(avg)} <span class="pill">勝率 ${rate}%</span> <span class="pill">延べ${units.toLocaleString('ja-JP')}台</span>${days ? ` <span class="pill">${days}日</span>` : ''}</div>`,
    extra: i < FREE_TOP ? top3Slot(no) : '',
  });
  const find = new URL('stores/', V2_URL);
  find.search = new URLSearchParams({ by: key.startsWith('s:') ? 'series' : 'machine', m: name });
  const own = ctx.showPageLink ? pageHref(pages, key) : '';
  list.innerHTML = `<h2 class="list-title">${escapeHtml(name)}の強い店</h2>
    <p class="list-sub">${escapeHtml(pref)}・直近30日・平均差枚と勝率が高い順(台数と日数が少ない店は下げた順)</p>
    <a class="day-link" href="${escapeHtml(find.href)}">置いている店をすべて見る →</a>${
  own ? `<a class="day-link" href="${escapeHtml(own)}">この${key.startsWith('s:') ? 'シリーズ' : '機種'}の専用ページ →</a>` : ''}`;
  if (full) {
    moreList(list, full.map((row, i) => [row, i]), ([row, i]) => card(row, i));
  } else {
    list.insertAdjacentHTML('beforeend', `<div class="card-grid">${top.map(card).join('')}</div>${
      !member && count > top.length ? paywallBox(`4位以下(残り${count - top.length}店)の順位を見る`, '有料限定') : ''}`);
  }
  fillTop3(list, current);
  return true;
}
