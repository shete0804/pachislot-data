// 店ページの特定日タブ: 傾向の傾向(有料)。過去データの検証(docs/trend_of_trend_result.txt)で差が出た2つだけ。
//   変化: 直近90日の特定日のプラス率が、その前の9か月から20ポイント以上動いた(検証では変化の約44%が次の1か月も続いた)
//   ずらし: 周年日の翌日も強い(検証では周年の翌日は普通の日より約+10ポイント)
//   癖の変化: 強い曜日が変わった・強くなった機種(habit_change.py。検証 docs/habit_change_result.txt)
// 作り方は build_trend_change.py。無料は件数だけ(change_count/<店番号>.json = [件数])。数字と中身は会員だけ。
import { paywallBox } from '../paywall.js';
import { escapeHtml, signedMai } from '../format.js';
import { card, locked, table } from './store-parts.js';

const TITLE = '🔄 傾向の傾向';
const pct = (v) => `${Math.round(v * 100)}%`;
const pt = (v) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)}pt`;
const cls = (v) => (v >= 0 ? 'plus' : 'minus');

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
      `${pct(c.recent)}<small>(${c.recent_n}日)</small>`,
      `${pct(c.before)}<small>(${c.before_n}日)</small>`,
      `<span class="${cls(c.diff)}">${pt(c.diff)}</span>`,
    ]])}`);
  }
  if (full.next) {
    const n = full.next;
    parts.push(`<h3 class="data-sub">周年の翌日も強い</h3>${table(['周年の翌日', '周年当日', '店の普通の日'], [[
      `${n.next_plus}/${n.years}年プラス`,
      `${n.anniv_plus}/${n.years}年プラス`,
      pct(n.base),
    ]])}`);
  }
  if (full.weekday) {
    const w = full.weekday;
    const row = (day, recent, before, n1, n2) => [`${day}曜`, `${pct(recent)}${n1 ? `<small>(${n1}日)</small>` : ''}`, `${pct(before)}${n2 ? `<small>(${n2}日)</small>` : ''}`];
    parts.push(`<h3 class="data-sub">強い曜日が変わった</h3>${table(['曜日(プラス率)', '直近90日', 'その前9か月'], [
      row(`${w.now}`, w.now_recent, w.now_before, w.recent_n, w.before_n),
      row(`${w.was}`, w.was_recent, w.was_before, 0, 0),
    ])}`);
  }
  if (full.machine?.length) {
    parts.push(`<h3 class="data-sub">強くなった機種</h3>${table(['機種(平均差枚)', '直近90日', 'その前9か月', '変化'], full.machine.map((m) => [
      escapeHtml(m.name),
      `${signedMai(m.recent)}<small>(${m.recent_n}日)</small>`,
      `${signedMai(m.before)}<small>(${m.before_n}日)</small>`,
      `<span class="${cls(m.diff)}">${signedMai(m.diff)}</span>`,
    ]))}`);
  }
  return card('event', 'trend-change', TITLE, parts.join(''));
}
