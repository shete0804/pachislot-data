// 店ページの台番号タブ: 台番号の末尾×日付末尾(会員向け)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days = {日付: {units}} を受け取って描くだけで、ここではデータを読まない。会員確認の後ろで呼ぶ。
// 11×11 の表はスマホに入らないので、日付の条件をボタンで選び、台番号の末尾の11行を出す。
import { paywallBox } from '../paywall.js';
import { escapeHtml, signedMai } from '../format.js';
import { matchingPatterns } from '../events.js';
import { hasNoDiff } from './store-day-machines.js';
import { card, diffLine, locked, rateLine, statBars, table } from './store-parts.js';
import { TAB_NAMES } from './store-units-total.js';
import { TAIL_ORDER, tailLabel } from './store-day-chart.js';

export const PERIOD = 30;

// 会員向けのファイル(build_tail_matrix_member.py)を tailMatrix に渡す形 {日付: {tails}} に直す。形が崩れていれば null
export function tailDays(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  for (const [date, tails] of Object.entries(raw)) {
    if (/^\d{4}-\d\d-\d\d$/.test(date) && Array.isArray(tails) && tails.length === 11
      && tails.every((c) => Array.isArray(c) && c.length === 3 && c.every(Number.isFinite))) out[date] = { tails };
  }
  return Object.keys(out).length ? out : null;
}
// 'z' はゾロ目(日付は11日と22日、台番は下2桁が同じ数字)。末尾の数字の行・日にも重ねて入れる
export const CONDS = [...TAIL_ORDER];
const TITLE = TAB_NAMES.tailMatrix;
const HEAD = ['台番号の末尾', '平均差枚', '勝率'];

const dayConds = (iso) => {
  const d = Number(iso.slice(8, 10));
  return d === 11 || d === 22 ? [String(d % 10), 'z'] : [String(d % 10)];
};
export const unitTails = (unit) => {
  const s = String(unit ?? '');
  if (!/\d$/.test(s)) return []; // 台番が欠けた台(空・undefined)で「d」「空」の末尾行を作らない(店ページの他の末尾表と同じ)
  return /(\d)\1$/.test(s) ? [s.slice(-1), 'z'] : [s.slice(-1)];
};

// cells[日付の条件][台番号の末尾] = {sum, n, wins}。最新の日を含む「データのある日」30日分。
// 差枚の無い日は足さない
// eventDays(店の特定日の表記)を渡すと、cells['s'] に「特定日に当たる日」の集計も入る(仕様書 A-4)
export function tailMatrix(days, eventDays = '', period = PERIOD) {
  const cells = Object.fromEntries([...CONDS, 's'].map((c) => [c,
    Object.fromEntries(CONDS.map((t) => [t, { sum: 0, n: 0, wins: 0 }]))]));
  for (const date of Object.keys(days).sort().slice(period === 'all' ? 0 : -period)) {
    const tails = days[date]?.tails; // 会員向けの日別の集計済み(build_tail_matrix_member.py)。あれば台は見ない
    if (Array.isArray(tails)) {
      const [y, m, d] = date.split('-').map(Number);
      const conds = dayConds(date);
      if (eventDays && matchingPatterns(eventDays, new Date(y, m - 1, d)).length) conds.push('s');
      for (const c of conds) {
        CONDS.forEach((t, i) => {
          const [sum, n, wins] = tails[i] ?? [];
          if (!cells[c]?.[t] || !Number.isFinite(sum) || !Number.isFinite(n) || !n) return;
          cells[c][t].sum += sum;
          cells[c][t].n += n;
          cells[c][t].wins += Number.isFinite(wins) ? wins : 0;
        });
      }
      continue;
    }
    const units = Array.isArray(days[date]?.units) ? days[date].units : []; // units が欠けた日で落ちない
    if (!units.length || hasNoDiff(units)) continue;
    for (const u of units) {
      if (u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff))) continue; // 数でない差枚で平均が NaN にならないように
      const [y, m, d] = date.split('-').map(Number);
      const conds = dayConds(date);
      if (eventDays && matchingPatterns(eventDays, new Date(y, m - 1, d)).length) conds.push('s');
      for (const c of conds) {
        for (const t of unitTails(u.unit)) {
          const cell = cells[c]?.[t];
          if (!cell) continue; // 台番の末尾が数字でない台で落ちない(store-units-total.js と同じ扱い)
          cell.sum += Number(u.diff);
          cell.n += 1;
          if (Number(u.diff) > 0) cell.wins += 1;
        }
      }
    }
  }
  return cells;
}

const condLabel = (c) => (c === 'z' ? 'ゾロ目' : c === 's' ? '特定日' : c);

// セルの色の濃淡で描くヒートマップ(SVG)。all=tailMatrix の結果、cols=日付末尾の列、cond=選択中の列
export function tailHeatmap(all, cols, cond) {
  // 色の濃さのヒートマップ(SVG)。行=台番号の末尾、列=日付末尾。赤=プラス、青=マイナス、濃いほど絶対値が大きい
  const avgOf = (c) => (c.n ? Math.round(c.sum / c.n) || 0 : null);
  const max = Math.max(1, ...cols.flatMap((k) => CONDS.map((t) => Math.abs(avgOf(all[k][t]) ?? 0))));
  const LW = 40, HH = 22, CW = 26, RH = 26;
  const W = LW + CW * cols.length, H = HH + RH * CONDS.length;
  let g = '';
  cols.forEach((k, i) => {
    const x = LW + i * CW;
    g += `<text x="${x + CW / 2}" y="15" text-anchor="middle" font-size="10" font-weight="bold" fill="#333" data-tail-cond="${k}" style="cursor:pointer">${k === 'z' ? 'ゾロ' : k === 's' ? '特定' : k}</text>`;
  });
  CONDS.forEach((t, j) => {
    const y = HH + j * RH;
    g += `<text x="${LW - 4}" y="${y + 16}" text-anchor="end" font-size="10" font-weight="bold" fill="#333">${t === 'z' ? 'ゾロ' : `末尾${t}`}</text>`;
    cols.forEach((k, i) => {
      const x = LW + i * CW, c = all[k][t], v = avgOf(c);
      if (v === null) {
        g += `<g><title>該当なし</title><rect x="${x}" y="${y}" width="${CW}" height="${RH}" fill="#eee" stroke="#fff"/><text x="${x + CW / 2}" y="${y + 16}" text-anchor="middle" font-size="8" fill="#777">－</text></g>`; // 26px の枠に「該当なし」(4字)は入らず隣へはみ出す。枠内は「－」、語は title で「該当なし」
        return;
      }
      const alpha = 0.12 + 0.88 * (Math.abs(v) / max);
      const fill = v >= 0 ? '217,83,79' : '47,111,219';
      const num = `${v > 0 ? '+' : ''}${v}`;
      const label = `${condLabel(k)}の日×末尾${t === 'z' ? 'ゾロ目' : t}: 平均差枚${signedMai(v)} 勝率${Math.round((100 * c.wins) / c.n)}%(${c.wins}勝/${c.n}台)`; // 他の表と同じ「n%(n勝/n台)」にそろえる
      g += `<g><title>${escapeHtml(label)}</title><rect x="${x}" y="${y}" width="${CW}" height="${RH}" fill="rgba(${fill},${alpha.toFixed(2)})" stroke="#fff"/><text x="${x + CW / 2}" y="${y + 16}" text-anchor="middle" font-size="${num.length >= 5 ? 7 : 9}"${num.length >= 5 ? ` textLength="${CW - 3}" lengthAdjust="spacingAndGlyphs"` : ''} fill="${alpha > 0.55 ? '#fff' : '#222'}">${num}</text></g>`; // 5字以上は枠の幅に収めて隣と重ならないようにする
    });
  });
  const sel = cols.indexOf(cond);
  if (sel >= 0) g += `<rect x="${LW + sel * CW}" y="${HH - 2}" width="${CW}" height="${RH * CONDS.length + 2}" fill="none" stroke="#222" stroke-width="2"/>`;
  return `<svg class="tail-matrix-chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="台番号の末尾×日付末尾の平均差枚ヒートマップ" style="display:block;max-width:100%;height:auto">${g}</svg>`;
}

// 色の濃淡の凡例(青=マイナス → 白 → 赤=プラス)。background のグラデーションで描く
export const tailHeatLegend = () => '<div class="tail-heat-legend" style="display:flex;align-items:center;gap:6px;font-size:11px;margin:4px 0"><span>マイナス</span>'
  + '<span style="flex:1;height:10px;border-radius:5px;background:linear-gradient(to right,rgba(47,111,219,1),rgba(47,111,219,.12),rgba(217,83,79,.12),rgba(217,83,79,1))"></span><span>プラス</span></div>';

export function tailMatrixCard(days, cond, eventDays = '', period = PERIOD) {
  const all = tailMatrix(days, eventDays, period);
  const DATE_CONDS = CONDS.filter((c) => c !== 'z'); // 日付の選択(列・ボタン)に「ゾロ目」は出さない(ユーザー決定)。行の台番号の末尾は従来どおり
  const cols = eventDays ? [...DATE_CONDS, 's'] : DATE_CONDS;
  if (cond === 'z' || !cols.includes(String(cond))) cond = DATE_CONDS[0]; // 範囲外・特定日なしで 's' が来ても all[cond] が undefined で落ちない
  cond = String(cond);
  const rows = Object.entries(all[cond]).filter(([, c]) => c.n);
  const graph = tailHeatmap(all, cols, cond);
  const chips = `<select class="tail-cond-select" aria-label="Nのつく日" style="width:100%;max-width:100%;min-height:44px;font-size:16px">${cols
    .map((c) => `<option value="${c}"${c === cond ? ' selected' : ''}>${c === 's' ? '★ 特定日' : `${c}のつく日`}</option>`)
    .join('')}</select>`;
  const when = cond === 'z' ? 'ゾロ目の日' : cond === 's' ? `特定日(${escapeHtml(eventDays)})` : `${cond}のつく日`;
  // 仕様書 A-7: 日数は実際に集計に使った日数を書く(差枚の無い日は数えない。PERIOD に満たなければ「N日分」)
  const used = Object.keys(days).sort().slice(period === 'all' ? 0 : -period).filter((d) => Array.isArray(days[d]?.tails) || (Array.isArray(days[d]?.units) && days[d].units.length > 0 && !hasNoDiff(days[d].units))).length; // 集計側と同じ数え方(units が欠けた日は数えない)
  // 読める台ごとのデータが30日以下の店は「総合」と「30日」が同じ中身になるので、ボタンを出さず日付を書く
  const dates = Object.keys(days).sort();
  const short = dates.length <= PERIOD;
  const md = (iso) => iso.slice(5).split('-').map(Number).join('/');
  const span = short ? `直近${used}日分` : period === 'all' ? `総合・${used}日分` : used >= period ? `直近${period}日` : `${used}日分`;
  // 仕様書 C: 左端に「総合」(手元にある全日数)、30日なども選べる
  const periodChips = short ? `<p>いま読める台ごとのデータは${md(dates[0])}〜${md(dates[dates.length - 1])}の${dates.length}日分だけです</p>` : `<div class="chips chips--tails">${[['all', '総合'], [PERIOD, `${PERIOD}日`]]
    .map(([v, l]) => `<button type="button" data-tail-period="${v}" aria-pressed="${String(v) === String(period)}">${l}</button>`).join('')}</div>`;
  return card('data', 'tail-matrix', TITLE,
    `${periodChips}${chips}<p>${when}・${span}</p>` + (rows.length
      ? `${graph}${tailHeatLegend()}<h3 class="data-sub">${when}の台番号の末尾</h3>${statBars(CONDS.filter((t) => all[cond][t].n).map((t) => {
        const c = all[cond][t];
        return { name: tailLabel(t), lines: [diffLine(Math.round(c.sum / c.n) || 0), rateLine(c.wins, c.n, '台')] };
      }))}`
      : '<p class="state">該当なし(この条件の日はありません)</p>'));
}

// host の中にカードを描き、日付の条件の切替をつなぐ(host には1回だけ呼ぶ)。最初は今日の末尾
// eventDays = 店の event_days(「特定日」ボタン用。空なら出さない)
export function mountTailMatrix(host, days, cond = String(new Date().getDate() % 10), eventDays = '') {
  const state = { cond, period: 'all' };
  const draw = () => { host.innerHTML = tailMatrixCard(days, state.cond, eventDays, state.period); };
  host.addEventListener('change', (e) => {
    if (e.target.matches('.tail-cond-select')) { state.cond = e.target.value; draw(); }
  });
  host.addEventListener('click', (e) => {
    const svgCond = e.target.closest('text[data-tail-cond]'); // ヒートマップ見出しの数字を押しても切り替わる
    if (svgCond) { state.cond = svgCond.dataset.tailCond; draw(); return; }
    const pb = e.target.closest('[data-tail-period]');
    if (pb) { state.period = pb.dataset.tailPeriod === 'all' ? 'all' : Number(pb.dataset.tailPeriod); draw(); }
  });
  draw();
}

// 会員でない人の表示。台番も数字も実データを使わない
export const lockedTailMatrixCard = () => card('data', 'tail-matrix', TITLE,
  table(HEAD, [1, 2, 3].map(() => [locked('█', '', ''), locked('+███', '枚'), locked('██', '%', '')]))
  + paywallBox('末尾×日付の成績を見る'));
