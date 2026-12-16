// 店ページの狙い目タブ: 周年日の機種と台番末尾の成績(会員向け)。
// annivCard は days = {周年の日付: {machines, units}} を受け取って描くだけで、ここではデータを読まない。会員確認の後ろで呼ぶ。
// machines は machine_days の行、units は台番号ファイルの台(無い年は省く)。
import { escapeHtml, nameText, slashDate } from '../format.js';
import { paywallBox } from '../paywall.js';
import { hasNoDiff } from './store-day-machines.js';
import { unitTails } from './store-tail-matrix.js';
import { card, colored, locked, table } from './store-parts.js';

const MIN_UNITS = 3;
// 勝率は「n%(n勝/n台)」の形(台数ベースなので分母は台)
const rateText = (r) => (r.n > 0 && Number.isFinite(r.rate) ? `${r.rate}%<small>(${r.wins}勝/${r.n}台)</small>` : '該当なし'); // 台数0で「NaN%」にしない
const FIRST_MACHINES = 10;
const TITLE = '🎯 周年日の機種・末尾';
const MACHINE_HEAD = ['機種', '回数', '平均差枚', '勝率']; // 仕様書 B: 機種名は左
const TAIL_HEAD = ['台番末尾', '平均差枚', '勝率'];

// 仕様書 A-6: 表だけでなくグラフでも見られるよう、平均差枚の下に棒を付ける(.unit-bar は台番の表と同じ)
const tailBar = (v, max) => `<i class="unit-bar${v < 0 ? ' is-minus' : ''}"><b style="width:${(100 * Math.abs(v)) / max}%"></b></i>`;

// 台数で重みをつけた平均。平均差枚が高い順
const ranked = (map) => [...map]
  .map(([name, s]) => ({ name, avg: Math.round(s.sum / s.n) || 0, rate: s.n > 0 ? Math.round((100 * s.wins) / s.n) : null, wins: s.wins, n: s.n, times: s.dates.size }))
  .sort((a, b) => b.avg - a.avg || b.times - a.times);

function add(map, key, date, sum, n, wins) {
  const s = map.get(key) || { sum: 0, n: 0, wins: 0, dates: new Set() };
  s.sum += sum;
  s.n += n;
  s.wins += wins;
  s.dates.add(date);
  map.set(key, s);
}

export function annivStats(days) {
  const machines = new Map();
  const tails = new Map();
  for (const [date, day] of Object.entries(days)) {
    const rows = (day.machines || []).filter((m) => !m.is_variety && Number(m.unit_count) >= MIN_UNITS && m.avg_diff != null && m.avg_diff !== '' && Number.isFinite(Number(m.avg_diff))); // 非数の差枚を混ぜて平均が NaN→「+0枚」にならないようにする(仕様書 A-3)
    // 全部±1以内の日は枚数が無い
    if (rows.some((m) => Math.abs(m.avg_diff) > 1)) {
      for (const m of rows) add(machines, m.machine_name, date, Number(m.avg_diff) * Number(m.unit_count), Number(m.unit_count), Number.isFinite(Number(m.win_count)) && m.win_count !== null && m.win_count !== '' ? Number(m.win_count) : NaN); // 勝ち台数が無い行を「0勝」にして勝率0%と見せない(NaN→表は「該当なし」)。台数が文字("05"になる)でも・勝ち台数が文字でも足し算が文字つなぎにならない
    }
    if (!day.units || hasNoDiff(day.units)) continue;
    for (const u of day.units) {
      if (u.diff == null || u.diff === '' || !Number.isFinite(Number(u.diff))) continue;
      for (const t of unitTails(u.unit)) add(tails, t, date, Number(u.diff), 1, Number(u.diff) > 0 ? 1 : 0); // 文字の差枚でも足し算が文字つなぎにならない
    }
  }
  return { machines: ranked(machines), tails: ranked(tails) };
}

// 昨年(今年-1年)の周年日の数字。台数で重みをつけた平均差枚と勝率。取れない(日が無い・差枚が全部±1以内)ときは null。
// 平均G は会員ファイルに無いので、日の中に avg_g があれば出し、無ければ「該当なし」にする
export function lastYearAnniv(days, year = new Date().getFullYear() - 1) {
  const date = Object.keys(days || {}).filter((d) => String(d).slice(0, 4) === String(year)).sort().pop();
  if (!date) return null;
  const day = days[date];
  const rows = (day.machines || []).filter((m) => !m.is_variety && Number(m.unit_count) > 0 && m.avg_diff != null && m.avg_diff !== '' && Number.isFinite(Number(m.avg_diff)));
  if (!rows.length || !rows.some((m) => Math.abs(m.avg_diff) > 1)) return null;
  const n = rows.reduce((t, m) => t + Number(m.unit_count), 0);
  const hasWins = rows.every((m) => m.win_count != null && m.win_count !== '' && Number.isFinite(Number(m.win_count))); // 勝ち台数が無いとき0%にしない
  const wins = hasWins ? rows.reduce((t, m) => t + Number(m.win_count), 0) : NaN;
  const sum = rows.reduce((t, m) => t + Number(m.avg_diff) * Number(m.unit_count), 0);
  const g = Number(day.avg_g);
  return { date, n, wins, avg: Math.round(sum / n) || 0, rate: Math.round((100 * wins) / n), g: day.avg_g != null && day.avg_g !== '' && Number.isFinite(g) && g > 0 ? g : null };
}

function lastYearPart(days) {
  const t = `<h3 class="data-sub">昨年の周年日</h3>`;
  const y = lastYearAnniv(days);
  if (!y) return `${t}<p class="state">昨年の周年日のデータがありません</p>`; // 他の「〜のデータがありません」と言い方をそろえる
  const g = y.g == null ? '該当なし' : `${y.g.toLocaleString('ja-JP')}G`;
  return `${t}${table(['年', '平均G', '平均差枚', '勝率'], [[`${Number(String(y.date).slice(0, 4))}年`, g, colored(y.avg), rateText(y)]])}`;
}

export function annivCard(days) {
  const { machines, tails } = annivStats(days);
  const part = (title, head, rows) => (rows.length ? `<h3 class="data-sub">${title}</h3>${table(head, rows)}` : '');
  const tailMax = Math.max(1, ...tails.map((r) => Math.abs(r.avg)));
  const machineRows = machines.map((r) => [nameText(r.name), `${r.times}回`, colored(r.avg), rateText(r)]);
  const rest = machineRows.slice(FIRST_MACHINES);
  return card('anniv', 'anniv-machines', TITLE,
    lastYearPart(days)
    + (part('機種(平均差枚が高い順)', MACHINE_HEAD, machineRows.slice(0, FIRST_MACHINES))
    + (rest.length
      ? `<details><summary class="more-button">残り${rest.length}件を見る</summary>${table(MACHINE_HEAD, rest)}</details>` : '')
    + part('台番末尾(平均差枚が高い順)', TAIL_HEAD, tails.map((r) => [
      r.name === 'z' ? 'ゾロ目' : r.name, `${colored(r.avg)}${tailBar(r.avg, tailMax)}`, rateText(r)]))
    || '<p class="state">周年日の機種・末尾のデータがありません</p>'));
}

// 会員向けファイル(member_out/anniv/<店番号>.json。build_anniv_member.py)を annivCard の形に直す。
// 機種は [機種, 台数, 勝ち台数, 平均差枚]、台は [台番号, 差枚]。ファイルが無い・形が崩れていても落とさず null
export function annivDays(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const days = {};
  for (const [date, day] of Object.entries(raw)) {
    if (!day || typeof day !== 'object') continue;
    days[date] = {
      machines: (Array.isArray(day.machines) ? day.machines : []).filter(Array.isArray)
        .map(([machine_name, unit_count, win_count, avg_diff]) => ({ machine_name, unit_count, win_count, avg_diff })),
      units: Array.isArray(day.units) ? day.units.filter(Array.isArray).map(([unit, diff]) => ({ unit, diff })) : undefined,
    };
  }
  return Object.keys(days).length ? days : null;
}

// 会員でない人の表示。counts = [機種の回数, 台番号の回数](build_report.py)。データが無い店は枠を出さない
export function lockedAnnivCard(counts) {
  const [machine, unit] = counts || [0, 0];
  if (!machine && !unit) return '';
  const part = (title, times, head, row) => (times
    ? `<h3 class="data-sub">${title}(周年日${times}回分)</h3>${table(head, [row, row, row])}` : '');
  return card('anniv', 'anniv-machines', TITLE,
    part('機種', machine, MACHINE_HEAD, [locked('██████', '', ''), locked('█', '回', ''), locked('+███', '枚'), locked('██', '%', '')])
    + part('台番末尾', unit, TAIL_HEAD, [locked('█', '', ''), locked('+███', '枚'), locked('██', '%', '')])
    + paywallBox('周年日に強い機種・末尾を見る'));
}
