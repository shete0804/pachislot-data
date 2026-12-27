// 店ページの特定日タブ: 特定日の本物度。登録された特定日が、その店の他の日より本当に強いかの判定。
// 判定は無料(real_days/index.json の p)。根拠の数字(プラス率・他の日との差・日数)は会員だけ(build_real_days.py の member_out/real)。
// 回数が少ない特定日・日数が少ない店は判定せず、枠を出さない。
import { escapeHtml, nameText, pctText, ptText } from '../format.js';
import { paywallBox } from '../paywall.js';
import { realBadge } from '../real.js';
import { baseNote, card, locked, statBars, table } from './store-parts.js';

const TITLE = '✅ 特定日の本物度';
const HEAD = ['特定日', '判定', '勝率','他の日との差', '日数'];
const pct = pctText;
const pt = ptText;

// 会員でない人の表示。特定日の名前と判定は本当の値、根拠の数字はダミー
// 勝率は「n%(n勝/n日)」(仕様書 A-2)。勝ち日数は 勝率×日数。値が無ければ「該当なし」だけ
const rateText = (rate, n) => (Number.isFinite(Number(rate)) && rate !== null && rate !== '' && Number(n) > 0
  ? `${pct(rate)}<small>(${Math.round(Number(rate) * Number(n))}勝/${n}日)</small>` : pct(rate));

// real = real_days/index.json の店ぶん {v, p}
export function lockedRealCard(real) {
  const labels = Object.keys(real?.p || {});
  if (!labels.length) return '';
  const rows = labels.map((label) => [escapeHtml(label), realBadge(real.p[label]),
    locked('██%(██勝/██日)', '', ''), locked('+██pt', '', ''), locked('██', '日', '')]); // 勝率は会員表示と同じ「n%(n勝/n日)」の形(仕様書 A-2)
  return card('event', 'real-days', TITLE, table(HEAD, rows) + paywallBox('根拠の数字を見る'));
}

// 会員の表示。full = member_out/real/<店番号>.json
export function realCard(full) {
  if (!full?.items?.length) return '';
  const ok = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  const rows = full.items.map((r) => ({ name: `${nameText(r.label)} ${realBadge(r.verdict)}`,
    // 値が無いときは色を付けず「該当なし」だけ(null >= 0 が真で緑になるのを防ぐ)
    sub: `他の日との差 ${pt(r.lift) === '該当なし' ? '該当なし' : `<span class="${Number(r.lift) >= 0 ? 'plus' : 'minus'}">${pt(r.lift)}</span>`}`,
    lines: [ok(r.rate) ? { kind: 'rate', v: Number(r.rate) * 100, text: rateText(r.rate, r.n) } : { kind: 'rate', v: null }] }));
  return card('event', 'real-days', TITLE,
    `${statBars(rows, { stack: true })}<p class="data-note">${baseNote(full.days, full.base, full.wins) || '該当なし'}</p>`);
}
