// 店ページの特定日タブ: 避けた方がいい日(有料)。他の日よりプラス率がはっきり低く、前半・後半の両方で低い日(第N曜日・N日・Nのつく日)。
// 見つけ方は find_avoid_days.py(回数が少ない店は判定しない。無い店はファイルが無く、枠を出さない)。
// 無料は件数だけ(avoid_count/<店番号>.json = [件数])。日の名前と数字は会員だけ。
import { nameText, pctText, ptText } from '../format.js';
import { paywallBox } from '../paywall.js';
import { baseNote, card, locked, rateLine, statBars, table } from './store-parts.js';

const TITLE = '⚠️ 避けた方がいい日';
const HEAD = ['日', '勝率', '前半→後半', '他の日との差', '日数']; // 日の名前は左端(他の表と同じ。名前の列は左)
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

const ok = (v) => v != null && v !== '' && Number.isFinite(Number(v));
// 前半→後半の勝率。どちらかが無い・非数なら「0→0%」「非数→非数」にせず出さない
const halves = (h1, h2) => ([h1, h2].every(ok) ? `前半${Math.round(h1 * 100)}%→後半${Math.round(h2 * 100)}%` : '');
// 1日分の勝率の棒。勝ち日数 = 勝率×日数(整数に丸める)
const bar = (r) => ({ name: `${nameText(r.label)}${r.reg ? ' <small>登録された特定日</small>' : ''}`,
  sub: [`他の日との差 <span class="${!ok(r.lift) || Number(r.lift) === 0 ? '' : Number(r.lift) < 0 ? 'minus' : 'plus'}">${pt(r.lift)}</span>`, halves(r.h1, r.h2)].filter(Boolean).join(' '),
  lines: [!ok(r.rate) ? { kind: 'rate', v: null } : ok(r.n) && Number(r.n) > 0
    ? { ...rateLine(Math.round(Number(r.rate) * Number(r.n)), Number(r.n)), v: Number(r.rate) * 100 } : { kind: 'rate', v: Number(r.rate) * 100, text: pctText(r.rate) }] });

// 会員の表示。full = member_out/avoid/<店番号>.json(build_avoid_days.py)
export function avoidCard(full) {
  const rows = Array.isArray(full?.avoid) ? full.avoid.filter((r) => r && typeof r === 'object') : []; // 中身が null だけの配列で、棒の無い枠を出さない
  if (!rows.length) return '';
  return card('event', 'avoid-days', TITLE,
    `${statBars(rows.map(bar), { stack: true })}<p class="data-note">${baseNote(full.days, full.base, full.wins) || '該当なし'}</p>`);
}
