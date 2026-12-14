// 店ページの特定日タブ: 避けた方がいい日(有料)。他の日よりプラス率がはっきり低く、前半・後半の両方で低い日(第N曜日・N日・Nのつく日)。
// 見つけ方は find_avoid_days.py(回数が少ない店は判定しない。無い店はファイルが無く、枠を出さない)。
// 無料は件数だけ(avoid_count/<店番号>.json = [件数])。日の名前と数字は会員だけ。
import { escapeHtml, pctText, ptText } from '../format.js';
import { paywallBox } from '../paywall.js';
import { card, locked, table } from './store-parts.js';

const TITLE = '⚠️ 避けた方がいい日';
const HEAD = ['勝率','前半→後半', '他の日との差', '日数', '日'];
const pct = pctText;
const pt = ptText;

export async function fetchAvoidCount(number) {
  try {
    const response = await fetch(new URL(`../../avoid_count/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 会員でない人の表示。件数は本当の値、日の名前と数字はダミー
export function lockedAvoidCard(counts) {
  const [count] = counts || [0];
  if (!count) return '';
  const dummy = [locked('██%', '', ''), locked('██→██%', '', ''), locked('-██pt', '', 'minus'), locked('██', '日', ''), locked('██████', '', '')];
  return card('event', 'avoid-days', TITLE,
    `<p class="state">過去の回収が強かった日が${count}件あります</p>`
    + table(HEAD, Array.from({ length: count }, () => dummy))
    + paywallBox('避けた方がいい日を見る'));
}

// 前半→後半の勝率。どちらかが無い・非数なら「0→0%」「NaN→NaN%」にせず「該当なし」(仕様書 A-3)
const halves = (h1, h2) => ([h1, h2].every((v) => v != null && v !== '' && Number.isFinite(Number(v)))
  ? `${Math.round(h1 * 100)}→${Math.round(h2 * 100)}%` : '該当なし');
const row = (r) => [
  pct(r.rate),
  halves(r.h1, r.h2),
  `<span class="minus">${pt(r.lift)}</span>`,
  `${r.n}日`,
  `${escapeHtml(r.label)}${r.reg ? '<small>登録された特定日</small>' : ''}`,
];

// 会員の表示。full = member_out/avoid/<店番号>.json(build_avoid_days.py)
export function avoidCard(full) {
  if (!full?.avoid?.length) return '';
  return card('event', 'avoid-days', TITLE,
    `${table(HEAD, full.avoid.map(row))}<p class="data-note">過去${full.days}日・店の全日の勝率${pct(full.base)}</p>`);
}
