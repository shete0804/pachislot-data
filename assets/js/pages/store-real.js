// 店ページの特定日タブ: 特定日の本物度。登録された特定日が、その店の他の日より本当に強いかの判定。
// 判定は無料(real_days/index.json の p)。根拠の数字(プラス率・他の日との差・日数)は会員だけ(build_real_days.py の member_out/real)。
// 回数が少ない特定日・日数が少ない店は判定せず、枠を出さない。
import { escapeHtml } from '../format.js';
import { paywallBox } from '../paywall.js';
import { realBadge } from '../real.js';
import { card, locked, table } from './store-parts.js';

const TITLE = '✅ 特定日の本物度';
const HEAD = ['特定日', '判定', 'プラス率', '他の日との差', '日数'];
const pct = (v) => `${Math.round(v * 100)}%`;
const pt = (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}pt`;

// 会員でない人の表示。特定日の名前と判定は本当の値、根拠の数字はダミー
// real = real_days/index.json の店ぶん {v, p}
export function lockedRealCard(real) {
  const labels = Object.keys(real?.p || {});
  if (!labels.length) return '';
  const rows = labels.map((label) => [escapeHtml(label), realBadge(real.p[label]),
    locked('██%', '', ''), locked('+██pt', '', ''), locked('██', '日', '')]);
  return card('event', 'real-days', TITLE, table(HEAD, rows) + paywallBox('根拠の数字を見る'));
}

// 会員の表示。full = member_out/real/<店番号>.json
export function realCard(full) {
  if (!full?.items?.length) return '';
  const rows = full.items.map((r) => [escapeHtml(r.label), realBadge(r.verdict), pct(r.rate),
    `<span class="${r.lift >= 0 ? 'plus' : 'minus'}">${pt(r.lift)}</span>`, `${r.n}日`]);
  return card('event', 'real-days', TITLE,
    `${table(HEAD, rows)}<p class="data-note">過去${full.days}日・店の全日のプラス率${pct(full.base)}</p>`);
}
