// 店ページの台番号タブ: 凹み台リスト(有料)。最新の日まで、同じ機種のまま負けが3日以上続き、合計が -3000枚以下の台。
// 機種が変わった日(入替)で数えるのをやめ、前の機種の分は足さない。作り方は build_dent_units.py。
// 無料は台数だけ(dent_count/<店番号>.json = [台数])。台番と数字は会員だけ。
import { paywallBox } from '../paywall.js';
import { escapeHtml, nameText, signedMai } from '../format.js';
import { card, countText, locked, table } from './store-parts.js';
import { TAB_NAMES } from './store-units-total.js';

const TITLE = TAB_NAMES.dent;
const md = (iso) => (/^\d{4}-\d{1,2}-\d{1,2}/.test(String(iso ?? '')) ? String(iso).slice(5).split('-').map(Number).join('/') : '該当なし'); // 日付が欠けても落ちない・NaNを出さない

export async function fetchDentCount(number) {
  try {
    const response = await fetch(new URL(`../../dent_count/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 会員でない人の表示。台数は本当の値、台番と数字はダミー
export function lockedDentCard(counts) {
  const [count] = counts || [0];
  if (!count) return '';
  const dummy = [1, 2, 3].map(() => [locked('█', '番', ''), locked('█', '日', ''), locked('-████', '枚', 'minus'), locked('██████', '', '')]);
  return card('data', 'dent-units', TITLE,
    `<p class="state">負けが続いている台が${count}台あります</p>`
    + table(['台番', '連続負け', '合計差枚', '機種'], dummy)
    + paywallBox('凹み台の台番を見る'));
}

// 会員の表示。full = member_out/dent/<店番号>.json(build_dent_units.py)
export function dentCard(full) {
  if (!full?.list?.length) return '';
  // 仕様書 A-6: 表だけでなくグラフでも見られるよう、合計差枚の下に棒を付ける(.unit-bar は台番の表と同じ。長さは最大絶対値との割合)
  const maxAbs = Math.max(1, ...full.list.map((u) => Math.abs(Number(u.total)) || 0));
  const bar = (v) => (Number.isFinite(Number(v)) && v !== null && v !== ''
    ? `<i class="unit-bar${Number(v) < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(Number(v))) / maxAbs}%"></b></i>` : '');
  const rows = full.list.map((u) => [
    nameText(u.unit), // 台番が欠けても「undefined」を出さない(他の表と同じ「該当なし」)
    `${countText(u.days, '日')}${u.from ? `<small>${md(u.from)}〜</small>` : ''}`,
    `${Number.isFinite(Number(u.total)) && u.total != null && u.total !== '' ? `<span class="minus">${signedMai(u.total)}</span>` : signedMai(u.total)}${bar(u.total)}<small>最新 ${signedMai(u.last)}</small>`,
    u.machine ? escapeHtml(u.machine) : '該当なし', // 機種名が欠けても空欄にしない
  ]);
  const more = full.count > full.list.length ? `<p class="state">ほか${full.count - full.list.length}台</p>` : '';
  return card('data', 'dent-units', TITLE,
    (full.asof ? `<p class="state">${md(full.asof)}まで</p>` : '') + table(['台番', '連続負け', '合計差枚', '機種'], rows) + more);
}
