// 店ページの台番号タブ: 凹み台リスト(有料)。最新の日まで、同じ機種のまま負けが3日以上続き、合計が -3000枚以下の台。
// 機種が変わった日(入替)で数えるのをやめ、前の機種の分は足さない。作り方は build_dent_units.py。
// 無料は台数だけ(dent_count/<店番号>.json = [台数])。台番と数字は会員だけ。
import { paywallBox } from '../paywall.js';
import { nameText, signedMai } from '../format.js';
import { card, countText, diffLine, foldBars, locked, table } from './store-parts.js';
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
  const rows = full.list.map((u) => ({ name: `<b>${nameText(u.unit)}番</b> <span style="min-width:0;overflow-wrap:break-word;word-break:keep-all">${nameText(u.machine)}</span>`,
    sub: `連続負け ${countText(u.days, '日')}${u.from ? `(${md(u.from)}〜)` : ''} 最新 ${signedMai(u.last)}`,
    lines: [diffLine(u.total)] }));
  const more = full.count > full.list.length ? `<p class="state">ほか${full.count - full.list.length}台</p>` : '';
  return card('data', 'dent-units', TITLE,
    (full.asof ? `<p class="state">${md(full.asof)}まで</p>` : '') + `<h3 class="data-sub">合計差枚</h3>${foldBars(rows, { stack: true })}` + more);
}
