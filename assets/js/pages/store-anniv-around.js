// 店ページの周年日タブ: 周年の前日・当日・翌日の成績(有料)。作り方は build_anniv_around.py。
// 無料は取れた年数だけ(anniv_around_count/<店番号>.json = [年数])。数字は会員だけ。マイナスの日は「-」で枚数が無いので、平均差枚はプラスの日だけ。
import { pctText } from '../format.js';
import { paywallBox } from '../paywall.js';
import { card, colored, locked, table } from './store-parts.js';

const TITLE = '📅 周年の前日・翌日';
const LABELS = ['前日', '周年当日', '翌日'];
const HEAD = ['', ...LABELS];
const pct = pctText;
const shortDate = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso ?? '')) // 日付が欠けても落ちない・「NaN/NaN/NaN」にしない(仕様書 A-3)
  ? `${Number(String(iso).slice(0, 4))}年` : '該当なし'); // 周年は日付でなく年を表示(月日は書かない)

export async function fetchAnnivAroundCount(number) {
  try {
    const response = await fetch(new URL(`../../anniv_around_count/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 会員でない人の表示。年数は本当の値、成績はダミー
export function lockedAnnivAroundCard(counts) {
  const [years] = counts || [0];
  if (!years) return '';
  const row = (label, dummy, unit = '') => [label, ...Array(3).fill(locked(dummy, unit, ''))];
  return card('anniv', 'anniv-around', TITLE,
    `<p class="state">周年の前後1日ずつの成績(${years}年分)</p>`
    + table(HEAD, [row('プラスだった年', '█/█', '年'), row('勝率', '██', '%'), row('店の普通の日', '██', '%'), row('プラス日の平均', '+███', '枚')])
    + paywallBox('周年の前日・翌日を見る'));
}

const cell = (d) => (d?.plus ? colored(d.avg) : '該当なし'); // d が欠けても落ちない

// 会員の表示。full = member_out/anniv_around/<店番号>.json(build_anniv_around.py)
export function annivAroundCard(full) {
  if (!full?.rows?.length) return '';
  // 年数・配列が欠けても「undefined年」「NaN%」にせず「該当なし」(仕様書 A-3)
  const ok = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  const three = (a) => LABELS.map((_, i) => (Array.isArray(a) ? a[i] : null)); // 配列が3つ未満でも列がずれない・空欄にならない
  const plus = three(full.plus);
  const avg = three(full.avg);
  const summary = [
    ['プラスだった年', ...plus.map((n) => (ok(n) && Number(full.years) > 0 ? `${Number(n)}/${Number(full.years)}年` : '該当なし'))],
    ['勝率', ...plus.map((n) => (ok(n) && Number(full.years) > 0 ? `${pct(n / full.years)}<small>(${Number(n)}勝/${Number(full.years)}日)</small>` : '該当なし'))], // 仕様書 A-2: 勝率は他の表と同じ「n%(n勝/n日)」(周年当日は1年に1日)
    ['店の普通の日', pct(full.base), pct(full.base), pct(full.base)],
    ['プラス日の平均', ...avg.map((a) => (!ok(a) ? '該当なし' : colored(a)))],
  ];
  const years = full.rows.map((r) => [shortDate(r?.date), ...LABELS.map((_, i) => cell(Array.isArray(r?.days) ? r.days[i] : null))]); // 3列そろえる(足りない列を空欄にしない)
  return card('anniv', 'anniv-around', TITLE,
    `${table(HEAD, summary)}`
    + `<h3 class="data-sub">年ごと</h3>${table(['年', ...LABELS], years)}`);
}
