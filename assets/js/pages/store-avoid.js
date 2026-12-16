// 店ページの特定日タブ: 避けた方がいい日(有料)。他の日よりプラス率がはっきり低く、前半・後半の両方で低い日(第N曜日・N日・Nのつく日)。
// 見つけ方は find_avoid_days.py(回数が少ない店は判定しない。無い店はファイルが無く、枠を出さない)。
// 無料は件数だけ(avoid_count/<店番号>.json = [件数])。日の名前と数字は会員だけ。
import { escapeHtml, nameText, pctText, ptText } from '../format.js';
import { paywallBox } from '../paywall.js';
import { baseNote, card, locked, table } from './store-parts.js';

const TITLE = '⚠️ 避けた方がいい日';
const HEAD = ['日', '勝率', '前半→後半', '他の日との差', '日数']; // 日の名前は左端(他の表と同じ。名前の列は左)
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
  const dummy = [locked('██████', '', ''), locked('██%', '', ''), locked('██→██%', '', ''), locked('-██pt', '', 'minus'), locked('██', '日', '')];
  return card('event', 'avoid-days', TITLE,
    `<p class="state">過去の回収が強かった日が${count}件あります</p>`
    + table(HEAD, Array.from({ length: count }, () => dummy))
    + paywallBox('避けた方がいい日を見る'));
}

// 前半→後半の勝率。どちらかが無い・非数なら「0→0%」「NaN→NaN%」にせず「該当なし」(仕様書 A-3)
const halves = (h1, h2) => ([h1, h2].every((v) => v != null && v !== '' && Number.isFinite(Number(v)))
  ? `${Math.round(h1 * 100)}→${Math.round(h2 * 100)}%` : '該当なし');
// 勝率は「60%(3勝/5日)」の形(仕様書 A-2)。勝日数 = 勝率×日数(整数に丸める)。日数・勝率が欠けたら % だけ/該当なし
const rateWithWins = (r) => {
  const ok = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  if (!ok(r.rate) || !ok(r.n) || Number(r.n) <= 0) return pct(r.rate);
  return `${pct(r.rate)}<small>(${Math.round(Number(r.rate) * Number(r.n))}勝/${Number(r.n)}日)</small>`; // 他の表と同じ「n%<small>(n勝/n日)</small>」にそろえる(375pxで括弧が小さく折り返せる)
};
const row = (r) => [
  `${nameText(r.label)}${r.reg ? '<small>登録された特定日</small>' : ''}`,
  rateWithWins(r),
  halves(r.h1, r.h2),
  `<span class="${r.lift == null || r.lift === '' || !Number.isFinite(Number(r.lift)) ? '' : Number(r.lift) < 0 ? 'minus' : Number(r.lift) > 0 ? 'plus' : ''}">${pt(r.lift)}</span>`,
  r.n == null || r.n === '' || !Number.isFinite(Number(r.n)) ? '該当なし' : `${Number(r.n)}日`, // 日数が欠けても「undefined日」にしない
];

// 会員の表示。full = member_out/avoid/<店番号>.json(build_avoid_days.py)
export function avoidCard(full) {
  if (!full?.avoid?.length) return '';
  return card('event', 'avoid-days', TITLE,
    `${table(HEAD, full.avoid.map(row))}<p class="data-note">${baseNote(full.days, full.base, full.wins) || '該当なし'}</p>`);
}
