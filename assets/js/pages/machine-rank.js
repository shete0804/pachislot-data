// 機種別・シリーズ別の「強い店」の順位の表示(ランキングの機種別・シリーズ別と、機種ページ k/ で共通)。
// 公開ファイル(v2_build/series.py が作る v2/assets/rank/<県>.json)には上位5店だけ(機種・シリーズの無料は5店・2026-12-10 ユーザー決定)。4位以下は会員の置き場
import { fetchMemberRank } from '../api.js';
import { member } from '../auth.js';
import { barHtml, barPeak, diffNumberHtml, moreList, storeCard } from '../components.js';
import { escapeHtml } from '../format.js';
import { paywallBox } from '../paywall.js';
import { byKana, fold, tokensOf } from '../search.js';
import { once } from './cache.js';
import { fillTop3, top3Slot } from './top3-slot.js';

export const FREE_TOP = 3; // 3位以内のカードに付ける有料3項目の枠を出す順位(他のランキングの無料も3位まで)
export const MACHINE_FREE = 5; // 機種・シリーズの順位で無料で見せる店数(v2_build/series.py の FREE と同じ)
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

// 機種・シリーズを選ぶ一覧用: あいうえお順に並べ、入力した語(空白区切り)がすべて含まれるものだけ返す。選択中(selected)は常に残す
// 並びは店を探すと同じ byKana(読みの鍵つき。同じ読みのときだけ localeCompare 'ja')。絞り込みは fold/tokensOf(かな/カナ・全半角を同一視)
export const filterMachineNames = (names, text = '', selected = '') => {
  const tokens = tokensOf(text);
  return [...names].sort((a, b) => byKana(a, b) || a.localeCompare(b, 'ja'))
    .filter((n) => n === selected || tokens.every((t) => fold(n).includes(t)));
};

// 機種・シリーズを選ぶ一覧の上に置く絞り込み入力欄(class kishu-filter)。label は「機種」「シリーズ」
export const kishuFilterHtml = (label, id = 'pick-filter') => `<input type="search" class="filter kishu-filter" id="${id}" aria-label="${label}名で絞り込む" placeholder="${label}名で絞り込む(あいうえお順)" autocomplete="off" enterkeyhint="done">`;

export const pageHref = (pages, key) => (pages[key] ? new URL(`k/${pages[key]}/`, V2_URL).href : '');

/**
 * list に、その県のその機種(シリーズ)の順位を出す。
 * ctx: { data(rank/<県>.json), prefNo, pref, key('m:名前' か 's:名前'), name, storeOf(店番号→{name, ward}), current() }
 * 順位に出せる店が無ければ false を返す(list には何も書かない)
 */
export async function renderRankList(list, ctx) {
  const { data, prefNo, pref, key, name, storeOf, current, pages = {} } = ctx;
  const [count0, top0] = data?.items?.[key] || [0, []];
  const count = Number.isFinite(Number(count0)) ? Number(count0) : 0; // 件数が数でないとき「残りNaN店」にしない
  const top = (Array.isArray(top0) ? top0 : []).filter(Array.isArray); // 行が配列でない・欠けのとき分解で落とさない
  if (!count || !top.length) return false;
  const fullRaw = member ? (await once(`member-rank:${prefNo}`, () => fetchMemberRank(prefNo)))?.items?.[key] : null;
  const fullRows = Array.isArray(fullRaw) ? fullRaw.filter(Array.isArray) : [];
  const full = fullRows.length ? fullRows : null; // 会員の全順位が空・欠けのときは公開の上位店を出す(空白にしない)
  if (!current()) return true;
  const peak = barPeak((full || top.slice(0, MACHINE_FREE)).map((r) => r[1])); // 棒の端は一覧中の最大値(マイナス含む)を100%
  // 空文字・null・数でない値は null(Number('')=0 で「0%」「0勝」と出さない)
  const numOrNull = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
  const card = ([no, avg, rate0, units0, days0, wins0], i) => {
    const rate = numOrNull(rate0);
    const units = numOrNull(units0);
    const days = numOrNull(days0);
    const wins = numOrNull(wins0);
    // 勝ちは台日の数。分母 days が実日数で勝ち数より小さいときは、勝率から台日の分母を逆算して勝ち数が分母を超えないようにする
    const w = wins ?? (rate != null && units != null ? Math.round(rate * units / 100) : null);
    // 勝率と合う分母にする(勝ち÷分母 が表示の勝率%と一致する。days が実日数のままだと 20勝/28 で71% になり 36% と合わない)
    const den = w != null && rate != null && rate > 0 ? Math.max(w, Math.round(w * 100 / rate)) : (w != null && days != null ? Math.max(w, days) : days);
    return storeCard({
    href: storeHref(no),
    kind: 'data',
    title: `第${i + 1}位`,
    name: storeOf(no)?.name || '該当なし', // 店が引けなくてもカードの店名を空欄にしない(ics.js・他の表と同じ語。仕様書 A-3)
    area: storeOf(no)?.ward || '',
    // 勝率が先、その下に小さく「(◯勝/◯日)」(勝率は台ごとの勝ち負けで、分母 days は延べ台日。表示は「日」)。平均差枚はそのあと
    figure: `<div class="card__figure" style="overflow-wrap:anywhere;min-width:0"><div class="rank-rate">勝率 <b class="recent-num">${rate != null ? `${Math.round(rate)}%` : '該当なし'}</b>${days != null && (wins != null || (rate != null && units != null)) ? `<span class="rank-rate-sample">(${w.toLocaleString('ja-JP')}勝/${den.toLocaleString('ja-JP')}台日</span><span class="rank-rate-sample">)</span>` : ''}</div>${barHtml('rate', rate)}平均差枚 ${diffNumberHtml(avg)}${barHtml('diff', avg, peak)}</div>`,
    extra: i < FREE_TOP ? top3Slot(no) : '',
    });
  };
  const find = new URL('stores/', V2_URL);
  find.search = new URLSearchParams({ by: key.startsWith('s:') ? 'series' : 'machine', m: name });
  list.style.overflowWrap = 'anywhere'; // 375pxで長い機種名・店名が枠からはみ出さない(会員の全順位の一覧にも効く)
  // 機種ページ k/ 下の「〜のシリーズ全体の強い店 →」(v2_build/kishu_pages.py が作る)と同じ語。この画面の見出しは「〜の強い店」
  const own = ctx.showPageLink ? pageHref(pages, key) : '';
  // k/ ページ(showPageLink なし)は h1 が同じ文言なので h2 を出さない。ページに同じ文字の見出しが既にある時も出さない
  const headText = `${name}の強い店`;
  const dupHead = [...document.querySelectorAll('h1,h2,h3')].some((h) => !list.contains(h) && h.textContent.trim() === headText);
  list.innerHTML = `${ctx.showPageLink && !dupHead ? `<h2 class="list-title">${escapeHtml(name)}の強い店</h2>` : ''}
    <p class="list-sub">${escapeHtml(pref)}・直近30日・平均差枚と勝率が高い順</p>
    <a class="day-link" href="${escapeHtml(find.href)}">置いている店をすべて見る</a>${
  own ? `<a class="day-link" href="${escapeHtml(own)}">この${key.startsWith('s:') ? 'シリーズ' : '機種'}の専用ページ</a>` : ''}`;
  const h2 = list.querySelector('h2.list-title');
  if (h2) { h2.style.overflowWrap = 'anywhere'; h2.style.minWidth = '0'; }
  // kishuFree5: 上位5店(MACHINE_FREE)は無料で出し、6店目以降は会員のみ(非会員には鍵 paywallBox)
  if (full) {
    moreList(list, full.map((row, i) => [row, i]), ([row, i]) => card(row, i));
  } else {
    list.insertAdjacentHTML('beforeend', `<div class="card-grid" style="overflow-wrap:anywhere;min-width:0">${top.slice(0, MACHINE_FREE).map(card).join('')}</div>${
      !member && count > MACHINE_FREE ? paywallBox(`🔒 ${MACHINE_FREE + 1}位以下(残り${count - MACHINE_FREE}店)の順位を見る`, '有料限定') : ''}`);
  }
  fillTop3(list, current);
  return true;
}
