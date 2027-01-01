// 店×日の台番号のグラフ(無料)。units を受け取って描くだけ(データは読まない)。
// 台番グラフ: 台番順に並べた差枚の棒(横にスクロール)。末尾グラフ: 末尾ごとの平均差枚の横棒。
import { hasNoDiff } from './store-day-machines.js';
import { card } from './store-parts.js';
import { escapeHtml, signedMai } from '../format.js';

// 末尾の並びは0〜9→ゾロ目の1つだけ。グラフ・表・プルダウンは全部これを使う
export const TAIL_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'z'];
export const tailLabel = (t) => (t === 'z' ? 'ゾロ目' : `末尾${t}`);
export const sortTails = (keys) => [...keys].sort((a, b) => TAIL_ORDER.indexOf(String(a)) - TAIL_ORDER.indexOf(String(b)));
const BAR_W = 16;
const CHART_H = 140;
const LABEL_H = 30; // 棒の下に書く台番号の高さ

// 台番の数。欠けている・数でない台は Infinity(末尾へ回す)
const unitNo = (u) => (u.unit == null || u.unit === '' || !Number.isFinite(Number(u.unit)) ? Infinity : Number(u.unit));

// 台番順(数字として小さい順)で、差枚がある台だけ
export function chartUnits(units) {
  if (hasNoDiff(units)) return [];
  return units.filter((u) => u.diff != null && u.diff !== '' && Number.isFinite(Number(u.diff))) // NaN・文字の差枚は棒にも平均にも混ぜない
    .map((u) => ({ ...u, diff: Number(u.diff) }))
    // 台番が欠けた・数でない台は末尾へ(先頭に来て「該当なし 〜 N」にならない。Infinity 同士の引き算 NaN も避ける)
    .sort((a, b) => { const na = unitNo(a); const nb = unitNo(b); return na === nb ? 0 : na < nb ? -1 : 1; });
}

export function unitChart(list) {
  if (!list.length) return '<p class="state">該当なし</p>'; // 台が無いとき list[0].unit で落ちない
  const max = Math.max(1, ...list.map((u) => Math.abs(u.diff)));
  const mid = CHART_H / 2;
  const width = list.length * BAR_W;
  // どの棒がどの台か分かるように、全部の棒の真下に台番号を書く(利用者の指摘 2027-01-01)
  const labels = list.map((u, i) => (u.unit == null || u.unit === '' ? ''
    : `<text class="chart-unit" transform="translate(${i * BAR_W + BAR_W / 2 + 3} ${CHART_H + 2}) rotate(-90)" text-anchor="end">${escapeHtml(String(u.unit))}</text>`)).join('');
  // 棒と下の番号を目で追える薄い線(1本ごと)
  const guides = list.map((u, i) => `<line class="chart-guide" x1="${i * BAR_W + BAR_W / 2}" x2="${i * BAR_W + BAR_W / 2}" y1="${CHART_H / 2}" y2="${CHART_H}"/>`).join('');
  const bars = list.map((u, i) => {
    const h = Math.max(1, Math.round((Math.abs(u.diff) / max) * (mid - 2)));
    const y = u.diff >= 0 ? mid - h : mid;
    const cls = u.diff >= 0 ? 'chart-bar--plus' : 'chart-bar--minus';
    return `<rect class="${cls}" x="${i * BAR_W + 2}" y="${y}" width="${BAR_W - 4}" height="${h}"><title>${u.unit == null || u.unit === '' ? '該当なし' : `${escapeHtml(String(u.unit))}番`} ${signedMai(u.diff)}</title></rect>`;
  }).join('');
  const unitName = (u) => (u?.unit == null || u.unit === '' ? '該当なし' : escapeHtml(String(u.unit))); // 台番が欠けても「undefined」を出さない
  // 台番が欠けた台は末尾に回してあるので、範囲の端は台番のある台から取る(「台番 1 〜 該当なし」にしない)
  const numbered = list.filter((u) => u.unit != null && u.unit !== '');
  const first = unitName(numbered[0] ?? list[0]);
  const last = unitName(numbered[numbered.length - 1] ?? list[list.length - 1]);
  return `<div class="day-chart" role="img" aria-label="台番別の差枚の棒グラフ、台番号の小さい順">
    <svg width="${width}" height="${CHART_H + LABEL_H}" viewBox="0 0 ${width} ${CHART_H + LABEL_H}">
      ${guides}${bars}<line class="chart-axis" x1="0" x2="${width}" y1="${mid}" y2="${mid}"/>${labels}
    </svg></div>
    <p class="chart-note">台番 ${first} 〜 ${last}(最大 ${signedMai(Math.max(...list.map((u) => Math.abs(u.diff))))})</p>`;
}

export function tailChart(list) {
  const groups = new Map();
  for (const u of list) {
    const tail = String(u.unit ?? '').slice(-1);
    if (!/^\d$/.test(tail)) continue; // 台番が欠けた台を「末尾d」「末尾」にしない(まとめカードと同じ)
    if (!groups.has(tail)) groups.set(tail, []);
    groups.get(tail).push(u.diff);
    if (/(\d)\1$/.test(String(u.unit))) { // 下2桁が同じ数字の台はゾロ目にも入れる
      if (!groups.has('z')) groups.set('z', []);
      groups.get('z').push(u.diff);
    }
  }
  const rows = sortTails(groups.keys()).map((tail) => { const v = groups.get(tail); return { tail, avg: Math.round(v.reduce((s, x) => s + x, 0) / v.length) }; });
  if (!rows.length) return '<h3 class="data-sub">末尾別の平均差枚</h3><p class="state">該当なし</p>'; // 台番が全部欠けたとき、見出しだけで中身が空欄にならない
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.avg)));
  const lines = rows.map((r) => {
    const pct = Math.max(1, Math.round((Math.abs(r.avg) / max) * 100));
    const cls = r.avg >= 0 ? 'plus' : 'minus';
    return `<li class="tail-row"><span class="tail-row__name">${tailLabel(r.tail)}</span>
      <span class="tail-row__track"><i class="tail-row__bar tail-row__bar--${cls}" style="width:${pct}%"></i></span>
      <span class="tail-row__num ${cls}">${signedMai(r.avg)}</span></li>`;
  }).join('');
  return `<h3 class="data-sub">末尾別の平均差枚</h3><ul class="tail-chart">${lines}</ul>`;
}

export function chartCard(units) {
  const list = chartUnits(units);
  if (!list.length) return '';
  // 末尾ごとの平均差枚は下の「台番号の末尾の表」に出すので、ここでは同じ数字を二重に載せない
  return card('data', 'charts', '📈 台番号のグラフ', `<h3 class="data-sub">台番別の差枚</h3>${unitChart(list)}`);
}
