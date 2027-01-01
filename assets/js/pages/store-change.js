// 店ページの特定日タブ: 傾向の傾向(有料)。過去データの検証(docs/trend_of_trend_result.txt)で差が出た2つだけ。
//   変化: 直近90日の特定日のプラス率が、その前の9か月から20ポイント以上動いた(検証では変化の約44%が次の1か月も続いた)
//   ずらし: 周年日の翌日も強い(検証では周年の翌日は普通の日より約+10ポイント)
//   癖の変化: 強い曜日が変わった・強くなった機種(habit_change.py。検証 docs/habit_change_result.txt)
// 作り方は build_trend_change.py。無料は件数だけ(change_count/<店番号>.json = [件数])。数字と中身は会員だけ。
import { paywallBox } from '../paywall.js';
import { escapeHtml, nameText, pctText, ptText, signedMai } from '../format.js';
import { card, locked, table } from './store-parts.js';

const TITLE = '🔄 傾向の傾向';
const pct = pctText;
const pt = ptText;
// 値が無い・非数のときは色を付けない(null >= 0 が真で、「該当なし」が緑になるのを防ぐ)
const cls = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? '' : Number(v) === 0 ? '' : Number(v) > 0 ? 'plus' : 'minus'); // ちょうど0は色を付けない(「±0」が緑になるのを防ぐ)
// 日数・年数が欠けたとき「(undefined日)」と出さず、括弧ごと外す
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const nDays = (v) => (num(v) === null ? '' : `<small>(${num(v)}日)</small>`);
// 勝率は「60%(3勝/5日)」の形(仕様書 A-2)。日数が無いときは % だけ。勝日数 = 勝率×日数
const rateDays = (rate, n) => (num(rate) === null || num(n) === null || num(n) <= 0 ? pct(rate)
  : `${pct(rate)}<small>(${Math.round(num(rate) * num(n))}勝/${num(n)}日)</small>`);
const fraction = (a, b) => (num(a) === null || num(b) === null || num(b) <= 0 ? '該当なし' : `${num(a)}/${num(b)}年プラス`);

export async function fetchChangeCount(number) {
  try {
    const response = await fetch(new URL(`../../change_count/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 会員でない人の表示。件数は本当の値、中身はダミー
export function lockedChangeCard(counts) {
  const [count] = counts || [0];
  if (!count) return '';
  const dummy = [locked('██%', '', ''), locked('██%', '', ''), locked('+██pt', '', '')];
  return card('event', 'trend-change', TITLE,
    `<p class="state">最近の傾向に変化があります(${count}件)</p>`
    + table(['直近90日', 'その前9か月', '変化'], [dummy])
    + paywallBox('変化の中身を見る'));
}

// 会員の表示。full = member_out/change/<店番号>.json(build_trend_change.py)
export function changeCard(full) {
  if (!full || !(full.change || full.next || full.weekday || full.machine?.length)) return '';
  const parts = [];
  if (full.change) {
    const c = full.change;
    parts.push(`<h3 class="data-sub">特定日の強さが変わった</h3>${table(['直近90日', 'その前9か月', '変化'], [[
      rateDays(c.recent, c.recent_n),
      rateDays(c.before, c.before_n),
      `<span class="${cls(c.diff)}">${pt(c.diff)}</span>`,
    ]])}`);
  }
  if (full.next) {
    const n = full.next;
    parts.push(`<h3 class="data-sub">周年の翌日も強い</h3>${table(['周年の翌日', '周年当日', '店の普通の日'], [[
      fraction(n.next_plus, n.years),
      fraction(n.anniv_plus, n.years),
      pct(n.base),
    ]])}`);
  }
  if (full.weekday) {
    const w = full.weekday;
    const row = (day, recent, before, n1, n2) => [day == null || day === '' ? '該当なし' : `${escapeHtml(String(day))}曜日`, rateDays(recent, n1 || null), rateDays(before, n2 || null)]; // 日数が文字・非数でも「(NaN日)」にしない
    parts.push(`<h3 class="data-sub">強い曜日が変わった</h3>${table(['曜日(勝率)', '直近90日', 'その前9か月'], [
      row(w.now, w.now_recent, w.now_before, w.recent_n, w.before_n),
      row(w.was, w.was_recent, w.was_before, 0, 0),
    ])}`);
  }
  if (full.machine?.length) {
    parts.push(`<h3 class="data-sub">強くなった機種</h3>${table(['機種(平均差枚)', '直近90日', 'その前9か月', '変化'], full.machine.map((m) => [
      `<span style="min-width:0;overflow-wrap:break-word;word-break:keep-all">${nameText(m.name)}</span>`, // 機種名が欠けても空欄にしない・途中で折らない
      `${signedMai(m.recent)}${nDays(m.recent_n)}`,
      `${signedMai(m.before)}${nDays(m.before_n)}`,
      `<span class="${cls(m.diff)}">${signedMai(m.diff)}</span>`,
    ]))}`);
  }
  return card('event', 'trend-change', TITLE, parts.join(''));
}
