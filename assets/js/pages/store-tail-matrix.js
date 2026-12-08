// 店ページの台番・末尾タブ: 台番末尾×日付末尾(会員向け)。台番号ファイル(kishu/<店キー>/<ISO週>.json.gz)の
// days = {日付: {units}} を受け取って描くだけで、ここではデータを読まない。会員確認の後ろで呼ぶ。
// 11×11 の表はスマホに入らないので、日付の条件をボタンで選び、台番末尾の11行を出す。
import { paywallBox } from '../paywall.js';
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
export function tailMatrix(days) {
  const cells = Object.fromEntries(CONDS.map((c) => [c,
    Object.fromEntries(CONDS.map((t) => [t, { sum: 0, n: 0, wins: 0 }]))]));
  for (const date of Object.keys(days).sort().slice(-PERIOD)) {
    const { units } = days[date];
    if (hasNoDiff(units)) continue;
    for (const u of units) {
      if (u.diff == null) continue;
      for (const c of dayConds(date)) {
        for (const t of unitTails(u.unit)) {
          const cell = cells[c][t];
          cell.sum += u.diff;
          cell.n += 1;
          if (u.diff > 0) cell.wins += 1;
        }
      }
    }
  }
  return cells;
}

const condLabel = (c) => (c === 'z' ? 'ゾロ目' : c);

export function tailMatrixCard(days, cond) {
  const rows = Object.entries(tailMatrix(days)[cond])
    .filter(([, c]) => c.n)
    .map(([tail, c]) => ({ tail, avg: Math.round(c.sum / c.n) || 0, ...c }))
    .sort((a, b) => b.avg - a.avg || b.n - a.n)
    .map((r) => [
      condLabel(r.tail),
      colored(r.avg),
      `${Math.round((100 * r.wins) / r.n)}%<br><small>${r.wins}/${r.n}台</small>`,
    ]);
  const chips = `<div class="chips chips--conds chips--tails">${CONDS
    .map((c) => `<button type="button" data-tail-cond="${c}" aria-pressed="${c === cond}">${condLabel(c)}</button>`)
    .join('')}</div>`;
  const when = cond === 'z' ? 'ゾロ目の日' : `${cond}のつく日`;
  return card('data', 'tail-matrix', `${TITLE}(平均差枚が高い順)`,
    `<p>日付の末尾</p>${chips}<p>${when}・直近${PERIOD}日</p>` + (rows.length
      ? table(HEAD, rows)
      : '<p class="state">この条件のデータがありません</p>'));
}

// host の中にカードを描き、日付の条件の切替をつなぐ(host には1回だけ呼ぶ)。最初は今日の末尾
export function mountTailMatrix(host, days, cond = String(new Date().getDate() % 10)) {
  host.addEventListener('click', (e) => {
    const button = e.target.closest('[data-tail-cond]');
    if (button) host.innerHTML = tailMatrixCard(days, button.dataset.tailCond);
  });
  host.innerHTML = tailMatrixCard(days, cond);
}

// 会員でない人の表示。台番も数字も実データを使わない
export const lockedTailMatrixCard = () => card('data', 'tail-matrix', TITLE,
  table(HEAD, [1, 2, 3].map(() => [locked('█', '', ''), locked('+███', '枚'), locked('██', '%', '')]))
  + paywallBox('台番末尾×日付末尾の成績を見る'));
