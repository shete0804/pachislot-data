// 店ページの台番・末尾タブ: 台番末尾×日付末尾(会員向け)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days = {日付: {units}} を受け取って描くだけで、ここではデータを読まない。会員確認の後ろで呼ぶ。
// 11×11 の表はスマホに入らないので、日付の条件をボタンで選び、台番末尾の11行を出す。
import { paywallBox } from '../paywall.js';
import { escapeHtml, signedMai } from '../format.js';
import { matchingPatterns } from '../events.js';
import { hasNoDiff } from './store-day-machines.js';
import { card, colored, locked, table } from './store-parts.js';

export const PERIOD = 30;
// 'z' はゾロ目(日付は11日と22日、台番は下2桁が同じ数字)。末尾の数字の行・日にも重ねて入れる
export const CONDS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'z'];
const TITLE = '🔢 台番末尾×日付末尾';
const HEAD = ['台番末尾', '平均差枚', '勝率'];

const dayConds = (iso) => {
  const d = Number(iso.slice(8, 10));
  return d === 11 || d === 22 ? [String(d % 10), 'z'] : [String(d % 10)];
};
export const unitTails = (unit) => {
  const s = String(unit);
  return /(\d)\1$/.test(s) ? [s.slice(-1), 'z'] : [s.slice(-1)];
};

// cells[日付の条件][台番末尾] = {sum, n, wins}。最新の日を含む「データのある日」30日分。
// 差枚の無い日は足さない
// eventDays(店の特定日の表記)を渡すと、cells['s'] に「特定日に当たる日」の集計も入る(仕様書 A-4)
export function tailMatrix(days, eventDays = '', period = PERIOD) {
  const cells = Object.fromEntries([...CONDS, 's'].map((c) => [c,
    Object.fromEntries(CONDS.map((t) => [t, { sum: 0, n: 0, wins: 0 }]))]));
  for (const date of Object.keys(days).sort().slice(period === 'all' ? 0 : -period)) {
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

export function tailMatrixCard(days, cond, eventDays = '', period = PERIOD) {
  const rows = Object.entries(tailMatrix(days, eventDays, period)[cond])
    .filter(([, c]) => c.n)
    .map(([tail, c]) => ({ tail, avg: Math.round(c.sum / c.n) || 0, ...c }))
    .sort((a, b) => b.avg - a.avg || b.n - a.n)
    ;
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.avg)));
  // インラインSVG。中心線(x=100)から左がマイナス(青)、右がプラス(赤)。長さは最大絶対値に対する割合
  const bar = (r) => {
    const w = (Math.abs(r.avg) / max) * 100;
    const plus = r.avg >= 0;
    const x = plus ? 100 : 100 - w;
    const color = plus ? '#d9534f' : '#2f6fdb';
    return `<svg viewBox="0 0 200 14" width="100%" height="14" preserveAspectRatio="none" role="img" aria-label="平均差枚 ${signedMai(r.avg)}" style="display:block"><rect x="${x}" y="1" width="${w}" height="12" rx="2" fill="${color}"/><line x1="100" y1="0" x2="100" y2="14" stroke="#999" stroke-width="1" vector-effect="non-scaling-stroke"/></svg>`;
  };
  const graph = `<div class="tail-graph" style="display:flex;flex-direction:column;gap:8px">${rows.map((r) => `
    <div style="display:flex;align-items:center;gap:8px">
      <div style="flex:0 0 3.5em;font-weight:bold">${r.tail === 'z' ? 'ゾロ目' : `末尾${r.tail}`}</div>
      <div style="flex:1;min-width:0">
        ${bar(r)}
        <div style="font-size:12px;line-height:1.3">${colored(r.avg)} <small>勝率${Math.round((100 * r.wins) / r.n)}%(${r.wins}勝/${r.n}台)</small></div>
      </div>
    </div>`).join('')}</div>`;
  const chips = `<div class="chips chips--conds chips--tails">${(eventDays ? [...CONDS, 's'] : CONDS)
    .map((c) => `<button type="button" data-tail-cond="${c}" aria-pressed="${c === cond}">${condLabel(c)}</button>`)
    .join('')}</div>`;
  const when = cond === 'z' ? 'ゾロ目の日' : cond === 's' ? `特定日(${escapeHtml(eventDays)})` : `${cond}のつく日`;
  // 仕様書 A-7: 日数は実際に集計に使った日数を書く(差枚の無い日は数えない。PERIOD に満たなければ「N日分」)
  const used = Object.keys(days).sort().slice(period === 'all' ? 0 : -period).filter((d) => Array.isArray(days[d]?.units) && days[d].units.length > 0 && !hasNoDiff(days[d].units)).length; // 集計側と同じ数え方(units が欠けた日は数えない)
  const span = period === 'all' ? `総合・実際の${used}日分` : used >= period ? `直近${period}日` : `${used}日分`;
  // 仕様書 C: 左端に「総合」(手元にある全日数)、30日なども選べる
  const periodChips = `<div class="chips chips--tails">${[['all', '総合'], [PERIOD, `${PERIOD}日`]]
    .map(([v, l]) => `<button type="button" data-tail-period="${v}" aria-pressed="${String(v) === String(period)}">${l}</button>`).join('')}</div>`;
  return card('data', 'tail-matrix', `${TITLE}(平均差枚が高い順)`,
    `${periodChips}<p>日付の末尾</p>${chips}<p>${when}・${span}</p>` + (rows.length
      ? graph
      : '<p class="state">この条件のデータがありません</p>'));
}

// host の中にカードを描き、日付の条件の切替をつなぐ(host には1回だけ呼ぶ)。最初は今日の末尾
// eventDays = 店の event_days(「特定日」ボタン用。空なら出さない)
export function mountTailMatrix(host, days, cond = String(new Date().getDate() % 10), eventDays = '') {
  const state = { cond, period: 'all' };
  const draw = () => { host.innerHTML = tailMatrixCard(days, state.cond, eventDays, state.period); };
  host.addEventListener('click', (e) => {
    const button = e.target.closest('[data-tail-cond]');
    if (button) { state.cond = button.dataset.tailCond; draw(); return; }
    const pb = e.target.closest('[data-tail-period]');
    if (pb) { state.period = pb.dataset.tailPeriod === 'all' ? 'all' : Number(pb.dataset.tailPeriod); draw(); }
  });
  draw();
}

// 会員でない人の表示。台番も数字も実データを使わない
export const lockedTailMatrixCard = () => card('data', 'tail-matrix', TITLE,
  table(HEAD, [1, 2, 3].map(() => [locked('█', '', ''), locked('+███', '枚'), locked('██', '%', '')]))
  + paywallBox('台番末尾×日付末尾の成績を見る'));
