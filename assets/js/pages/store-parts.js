// 店ページの出玉データで共通に使う部品
import { realTag, signedMai, toISODate } from '../format.js';
import { tier } from '../tier.js';

export const locked = (dummy, unit, sign = 'plus') => `<span class="locked ${sign}">${dummy}</span>${unit}`;
export const lockedMai = () => locked('+███', '枚');
export const round1 = (v) => Math.round(v * 10) / 10;
// 根拠カードの注: 日数か店の勝率が無いとき「過去undefined日」「勝率該当なし」と出さず、無い部分は文から外す
// 勝ち日数は元データの値(wins)があればそれを使う。無ければ 勝率(3桁丸め)×日数 から戻す(下の注を参照)
export const baseNote = (days, base, wins) => {
  const d = days !== null && days !== undefined && days !== '' && Number.isFinite(Number(days)) ? `過去${Number(days)}日` : '';
  // 仕様書 A-2: 勝率は「n%(n勝/n日)」。日数が分かるときは勝ち日数(勝率×日数)も添える。日数が無ければ勝率だけ
  const rateOk = base !== null && base !== undefined && base !== '' && Number.isFinite(Number(base));
  const daysOk = d !== '' && Number(days) > 0;
  // 元データに wins が無いとき(build_*.py は base=round(勝率,3) だけを出す)は、勝率×日数から戻す。
  // 3桁丸めの誤差は最大 0.0005×日数。日数が1000日未満なら 0.5 未満なので四捨五入で勝ち日数が一つに決まる。
  // 1000日以上は決まらない(1ずれうる)ので戻さず、従来どおり勝率だけを出す
  const given = wins !== null && wins !== undefined && wins !== '' && Number.isInteger(Number(wins)) && Number(wins) >= 0 && Number(wins) <= Number(days);
  const derivable = rateOk && daysOk && Number.isInteger(Number(days)) && Number(days) < 1000;
  const winCount = given ? Number(wins) : (derivable ? Math.round(Number(base) * Number(days)) : null);
  const winsOk = winCount !== null && winCount >= 0 && winCount <= Number(days);
  const b = rateOk ? `店の全日の勝率${Math.round(Number(base) * 100)}%${daysOk && winsOk ? `(${winCount}勝/${Number(days)}日)` : ''}` : '';
  return [d, b].filter(Boolean).join('・');
};
// 日数・台数・回数が欠けたとき「undefined日」「NaN台」と出さず「該当なし」(仕様書 A-3)
export const countText = (v, unit) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '該当なし' : `${Number(v).toLocaleString('ja-JP')}${unit}`); // 千以上は桁区切り(機種の総合・出率の表の「1,200台」と同じ書き方)
export const value = (r) => {
  const v = r.avg_diff ?? r.real_avg_diff;
  return v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
};
export const average = (values) => (values.length ? values.reduce((s, v) => s + Number(v), 0) / values.length : null); // 文字の数でも文字つなぎにならない・空なら NaN でなく null
// 値が無い・数でないときは色を付けず「該当なし」だけ(以前は null が緑の「該当なし」、NaN が赤の「該当なし」になった)
export const colored = (v) => (v == null || v === '' || !Number.isFinite(Number(v))
  ? '該当なし' : `<span class="${Number(v) >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`);
// 値が無い日は、まだ取れていない日
// マイナスの日は実差枚の札を付ける
export const dayValue = (r) => (value(r) == null ? '該当なし' : colored(value(r)) + realTag(value(r)));
// 平均差枚。1日でも値が欠けていたら、偏るので出さない
export function avgHtml(recs) {
  const values = recs.map(value);
  return !values.length || values.includes(null) ? '該当なし' : colored(round1(average(values)));
}

export const toDate = (iso) => {
  const [y, m, d] = String(iso ?? '').split('-').map(Number); // 日付が欠けても落ちない(Invalid Date になり、どの集計にも当たらない)
  return new Date(y, m - 1, d);
};
export const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return toISODate(d);
};

// 店ページの集計期間。基本は直近180日(2026-12-09 ユーザー指示)。タブで切り替える
export const SPANS = [30, 90, 180, 365, 'all'];
export const DEFAULT_SPAN = 180;
export const toSpan = (v) => (v === 'all' ? v : Number(v));
export const spanName = (n) => (n === 'all' ? '全期間' : `${n}日`);
export const spanLabel = (n) => (n === 'all' ? '全期間' : `直近${n}日`);
// 仕様書 A-7: 見出しの期間は実際の日数。選んだ期間より少ないときは「N日分」(例: 直近180日 → 4日分)
export const spanLabelActual = (n, count) => (n !== 'all' && count < n ? `${count}日分` : spanLabel(n));
// T1015: 「直近N日」は今日を含めてちょうどN日。daysAgo(n)から数えるとN+1日になる(>= で比べるため n-1 日前を始まりにする)
export const sinceOf =(n) => (n === 'all' ? '' : daysAgo(n - 1));
export const spanTabs = (current) => tier('period', '期間', `<div class="chips chips--period" role="group" aria-label="集計期間">${SPANS
  .map((n) => `<button type="button" data-span="${n}" aria-pressed="${n === current}">${spanName(n)}</button>`).join('')}</div>`);
// 回数のある行は「勝率が先・サンプルは下」: 「勝率n%」の下に小さく「n%(n勝/n日)」の形の分母
export const plusOf = (wins, total) => (Number(total) > 0 && wins !== null && wins !== undefined && wins !== '' && Number.isFinite(Number(wins)) && Number.isFinite(Number(total)) // 勝ち日数が欠けても「NaN%」「undefined勝」にしない
  ? `${Math.round((100 * wins) / total)}%<small>(${wins}勝/${total}日)</small>` : '該当なし');

export const eventPatterns =(store) => (store.event_days || '')
  .split(/[、,]/).map((p) => p.trim()).filter((p) => p && p !== '情報募集中');

export const card = (kind, id, title, body) => `
  <section class="card" id="${id}">
    <div class="card__band card__band--${kind}">${title}</div>
    <div class="card__body">${body}</div>
  </section>`;

// 最後の列が「勝率」の表は、その列を広くして「33%(1勝/3日)」を1行に収める
export const table = (head, rows) => `
  <table class="data-table${head[head.length - 1] === '勝率' ? ' data-table--rate' : ''}" style="overflow-wrap:break-word;word-break:keep-all">
    <thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((cells) => `<tr>${cells.map((c) => `<td style="min-width:0;max-width:100%">${c == null || c === '' || (typeof c === 'number' && !Number.isFinite(c)) ? '該当なし' : c}</td>`).join('')}</tr>`).join('')}</tbody>
  </table>`;

// 表の代わりの棒グラフ(末尾・狙い目・台番号・優秀回数で共通)。数字は棒の右に1回だけ書く
// rows = [{name(HTML), sub(HTML), lines:[{kind:'rate'|'diff'|'count', v, text(HTML)}]}]。rate は0〜100、diff は真ん中が0の左右の棒
const STAT_NAMES = { rate: '勝率', diff: '平均差枚', count: '回数' };
const isNum = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
export const rateLine = (wins, n, unit = '日') => (Number(n) > 0 && isNum(wins)
  ? { kind: 'rate', v: (100 * wins) / n, text: `${Math.round((100 * wins) / n)}%<small>(${wins}勝/${n}${unit})</small>` } : { kind: 'rate', v: null });
export const diffLine = (v, text = colored(v)) => ({ kind: 'diff', v: isNum(v) ? Number(v) : null, text });
export function statBars(rows, { stack = false, legend = true, names = {}, max: given = {} } = {}) {
  const max = { ...given, rate: 100 };
  rows.forEach((r) => r.lines.forEach((l) => { if (isNum(l.v) && l.kind !== 'rate' && !given[l.kind]) max[l.kind] = Math.max(max[l.kind] || 1, Math.abs(l.v)); }));
  const line = (l) => {
    if (!isNum(l.v)) return `<div class="stat-line"><i class="stat-track stat-track--${l.kind}"></i><em>該当なし</em></div>`;
    const pct = Math.min(100, (100 * Math.abs(l.v)) / max[l.kind]);
    const width = Number(l.v) === 0 ? 0 : Math.max(l.kind === 'diff' ? pct / 2 : pct, 1);
    const cls = l.kind === 'diff' ? ` class="${l.v < 0 ? 'is-minus' : 'is-plus'}"` : '';
    return `<div class="stat-line"><i class="stat-track stat-track--${l.kind}"><b${cls} style="width:${width.toFixed(1)}%"></b></i><em>${l.text}</em></div>`;
  };
  const kinds = [...new Set(rows.flatMap((r) => r.lines.map((l) => l.kind)))];
  return `${legend && kinds.length > 1 ? `<p class="stat-legend">${kinds.map((k) => `<span class="stat-key stat-key--${k}">${names[k] || STAT_NAMES[k]}</span>`).join('')}</p>` : ''}<ul class="stat-bars${stack ? ' stat-bars--stack' : ''}${kinds.includes('rate') ? '' : ' stat-bars--short'}">${
    rows.map((r) => `<li><div class="stat-name">${r.name}${r.sub ? `<small>${r.sub}</small>` : ''}</div><div class="stat-lines">${r.lines.map(line).join('')}</div></li>`).join('')}</ul>`;
}
// 長い一覧は最初の first 件だけ出し、残りは開閉に入れる(残り1件以下なら全部出す)。棒の長さの基準は一覧全体でそろえる
export function foldBars(rows, opt = {}, first = 10) {
  const max = {};
  rows.forEach((r) => r.lines.forEach((l) => { if (isNum(l.v)) max[l.kind] = Math.max(max[l.kind] || 1, Math.abs(l.v)); }));
  const o = { ...opt, max };
  return rows.length - first <= 1 ? statBars(rows, o)
    : `${statBars(rows.slice(0, first), o)}<details class="more-rows"><summary class="more-button">残り${rows.length - first}件を見る</summary>${statBars(rows.slice(first), { ...o, legend: false })}</details>`;
}
