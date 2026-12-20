// ① 今日の候補3店: 現在地から近くて、今日が周年日・特定日で、直近の勝率が高い店を3つ。1店目は無料、2・3店目は会員。
// 現在地は端末の中だけで距離を測るのに使い、送らない・保存しない(店の読み込みは店名と日付だけで行う)
import { fetchAllStores, fetchStoreNumbers } from './api.js';
import { member } from './auth.js';
import { periodText, storeCard } from './components.js';
import { rankByLast } from './daylist.js';
import { isAnniversary, lastLabelFor, matchingPatterns, pastAnniversaryDates, pastPatternDates, patternsForDate } from './events.js';
import { dayLabel, nameText } from './format.js';
import { currentPosition, distanceKm, kmText, nearRowHtml, nearStat } from './geo.js';
import { once } from './pages/cache.js';
import { mask, paywallBox } from './paywall.js';
import { winScore } from './rank.js';

const V2_URL = new URL('../', import.meta.url);
const RADII = [15, 40, 100]; // 近い所から順に広げる(km)。3店そろったところで止める
const PICK = 3;

// 今日が周年日・特定日の店(位置が分かる店だけ)
function todayTargets(stores, today) {
  const annivDates = pastAnniversaryDates(today);
  const datePatterns = patternsForDate(today); // 店の event_days では絞らない(全店を、今日に当たる条件の直近6回で集計)
  return stores
    .filter((s) => s.lat != null && s.lng != null && s.lat !== '' && s.lng !== '' && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng)))
    .map((store) => ({ store, anniv: isAnniversary(store, today), patterns: isAnniversary(store, today) ? matchingPatterns(store.event_days, today) : datePatterns }))
    .map((t) => ({ ...t, pastDates: t.anniv ? annivDates : pastPatternDates(t.patterns, today, 6) }));
}

// 差枚が取れていない日(null・空・NaN)は日数に入れない(カードの「n%(n勝/n日)」と同じ数え方)
const valuedDays = (t) => t.recent.filter((r) => r.avg_diff != null && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff)));
const winsOf = (t) => valuedDays(t).filter((r) => Number(r.avg_diff) > 0).length;
// 直近の勝率の「確かな下限」(回数が少ない店が勝率100%で上に来ないように)。データ抜けの店は候補にしない
const scoreOf = (t) => winScore({ total_days: valuedDays(t).length, win_days: winsOf(t) });
const avgOf = (t) => { const v = valuedDays(t); return v.length ? v.reduce((sum, r) => sum + Number(r.avg_diff), 0) / v.length : 0; };
// データ抜け(t.gap.hasGap: 途中が抜けている店)だけ外す。回数が3〜4回だけで抜けが無い店は入れる
const gradable = (t) => !(t.gap && t.gap.hasGap) && valuedDays(t).length > 0;

// here の近くから半径を広げて、候補を最大3店返す。{ picks, radius }
// cache: 読み込み済みの店(slug→店)。距離を変えても読み直さず、範囲内から選び直す
export async function choosePicks(stores, here, today, fixedRadius, cache = new Map()) {
  const near = todayTargets(stores, today)
    .map((t) => ({ ...t, km: distanceKm(here.lat, here.lng, t.store.lat, t.store.lng) }))
    .sort((a, b) => a.km - b.km);
  const done = cache;
  let picks = [];
  const radii = fixedRadius ? [fixedRadius] : RADII; // 距離を選んだときは、その範囲だけ
  let radius = radii.at(-1);
  for (radius of radii) {
    const fresh = near.filter((t) => t.km <= radius && !done.has(t.store.slug));
    if (fresh.length) await rankByLast(fresh, today);
    fresh.forEach((t) => done.set(t.store.slug, t));
    picks = [...done.values()].filter((t) => t.km <= radius && gradable(t));
    if (picks.length >= PICK) break;
  }
  picks = picks.map((t) => ({ ...t, km: near.find((n) => n.store.slug === t.store.slug).km }));
  // 勝率の確かな下限が同じ店(6勝/6日が何店も並ぶ)は、平均差枚が高い方を上にする。距離で決めると、範囲を広げても近い店が1位のままになる
  picks.sort((a, b) => scoreOf(b) - scoreOf(a) || avgOf(b) - avgOf(a) || a.km - b.km);
  return { picks: picks.slice(0, PICK), radius };
}

function cardOf(t, index, today, numbers) {
  const number = numbers[t.store.slug];
  const unit = t.anniv ? '年' : '回';
  return {
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: t.anniv ? 'anniv' : 'event',
    title: t.anniv ? `${dayLabel(today)} 周年日` : ((t.patterns || []).join('・') || '特定日'), // 見出しを空欄にしない(今日・明日のカードと同じ)
    chips: t.anniv ? t.patterns : [],
    name: t.store.name,
    area: t.store.ward,
    rank: `候補${index + 1}・現在地から${kmText(t.km)}`,
    lastLabel: lastLabelFor(t),
    last: t.last,
    recent: t.recent,
    // 「n回中 n回プラス」は使わない(仕様 A-2: 勝率は「n%(n勝/n日)」にそろえる)。空にすると、ほかのカードと同じ「直近n年/回 平均…／勝率 n%(n勝/n日)」が出る
    summary: '',
    compact: true,
  };
}

const lockRow = (n) => `<span class="top3__row"><span class="top3__label">候補${n}</span>${mask('████████ ████ / █.█km / 勝率██%')}</span>`;
// 会員でない人には、2・3店目の店名も数字も出さない(ダミー値の黄色枠だけ)
const lockBox = (count) => paywallBox(
  Array.from({ length: count }, (_, i) => lockRow(i + 2)).join(''),
  count > 1 ? '候補2・3店は有料限定' : '候補2店は有料限定',
);

export function pickHtml(picks, radius, today, numbers, isMember) {
  if (!picks.length) return `<p class="state">${radius}km以内は該当なし</p>`;
  const shown = isMember ? picks : picks.slice(0, 1);
  // stores.js の「現在地から探す」と同じ1行(ランク・平均差枚・回数)。strengthGrade と同じ直近6回
  const rows = shown.map((t) => {
    const number = numbers[t.store.slug];
    return nearRowHtml({ href: number ? new URL(`s/${number}/`, V2_URL).href : '', name: nameText(t.store.name), km: t.km, stat: nearStat([...(t.recent || [])].sort((a, b) => String(b.date).localeCompare(String(a.date)))) });
  }).join('');
  const lock = !isMember && picks.length > 1 ? lockBox(picks.length - 1) : '';
  return `<div class="near-list">${rows}</div>${lock}`;
}

const KM_CHOICES = [5, 10, 15, 30, 50, 100];
const kmSelectHtml = (km) => `<label class="pick3__km">現在地から <select class="pick3__select" aria-label="距離">${KM_CHOICES.map((k) => `<option value="${k}"${k === km ? ' selected' : ''}>${k}km</option>`).join('')}</select></label>`;

// 入れ物 box に「現在地から探す」ボタンと結果を出す
export function pickThreeView(box, getDate = () => new Date()) {
  box.innerHTML = `<button type="button" class="more-button pick3__go">📍 現在地から探す</button>
    <div class="pick3__out" aria-live="polite"></div>`;
  const button = box.querySelector('.pick3__go');
  const out = box.querySelector('.pick3__out');
  let seq = 0;

  button.addEventListener('click', async () => {
    const mine = ++seq;
    out.innerHTML = '<p class="state">現在地を確認中…</p>';
    let here;
    let cache = new Map();
    let cacheKey = 0;
    try {
      const c = await currentPosition();
      here = { lat: c.latitude, lng: c.longitude };
    } catch {
      if (mine === seq) out.innerHTML = '<p class="state">現在地を取得できませんでした(端末の位置情報の許可を確認してください)</p>';
      return;
    }
    // 距離のプルダウン(初期15km)を出し、変えるたびにその範囲で探し直す
    out.innerHTML = `${kmSelectHtml(15)}<div class="pick3__list"></div>`;
    const list = out.querySelector('.pick3__list');
    const run = async (km) => {
      const my = ++seq;
      list.innerHTML = '<p class="state">探しています…</p>';
      try {
        const picked = getDate() || new Date();
        const day = new Date(picked.getFullYear(), picked.getMonth(), picked.getDate());
        if (day.getTime() !== cacheKey) { cache = new Map(); cacheKey = day.getTime(); } // 日付が変わったら選び直す
        const [stores, numbers] = await Promise.all([once('pick3-stores', fetchAllStores), fetchStoreNumbers()]);
        const { picks, radius } = await choosePicks(stores, here, day, km, cache);
        if (my !== seq) return;
        list.innerHTML = `<h3 class="pick3__title">${dayLabel(day)}の候補</h3>${pickHtml(picks, radius, day, numbers, member)}`;
      } catch (error) {
        console.error(error);
        if (my === seq) list.innerHTML = '<p class="state">読み込めませんでした</p>';
      }
    };
    out.querySelector('.pick3__select').addEventListener('change', (e) => run(Number(e.target.value)));
    run(15);
  });
}
