// 店×日のまとめ(無料・手順4): 最高台・最低台・同じ機種の台の揃い方。
// その日の事実だけ(他の日と混ぜる分析は有料)。units を受け取って描くだけ。
import { escapeHtml } from '../format.js';
import { byMachine, hasNoDiff } from './store-day-machines.js';
import { card, colored } from './store-parts.js';

const unitNo = (u) => (u?.unit == null || u.unit === '' || !Number.isFinite(Number(u.unit)) ? Infinity : Number(u.unit));
const MIN_UNITS = 3; // 揃い方を言えるのは3台以上の機種だけ

// 全台プラス / 全台マイナス / ばらつく
export function evenness(diffs) {
  if (diffs.every((v) => v > 0)) return '全台プラス';
  if (diffs.every((v) => v === 0)) return '全台±0'; // 全台0を「全台マイナス」と言わない
  if (diffs.every((v) => v <= 0)) return '全台マイナス';
  return 'ばらつく';
}

const MIN_TAIL_UNITS = 2; // 末尾の強さを言えるのは2台以上ある末尾だけ

// 末尾(台番の1の位)ごとの平均差枚。いちばん強い末尾といちばん弱い末尾を返す。比べられなければ null
export function tailStrength(withDiff) {
  const groups = new Map();
  for (const u of withDiff) {
    const tail = String(u.unit ?? '').slice(-1);
    if (!/^\d$/.test(tail)) continue; // 台番が欠けた台を「末尾d」「末尾」にしない
    if (!groups.has(tail)) groups.set(tail, []);
    groups.get(tail).push(u.diff);
  }
  const list = [...groups]
    .filter(([, diffs]) => diffs.length >= MIN_TAIL_UNITS)
    .map(([tail, diffs]) => ({ tail, n: diffs.length, avg: Math.round(diffs.reduce((s, v) => s + v, 0) / diffs.length) }))
    .sort((a, b) => b.avg - a.avg || Number(a.tail) - Number(b.tail));
  if (list.length < 2) return null;
  return { best: list[0], worst: list[list.length - 1] };
}

const NO_VALUE = '－'; // 差枚が無い時は NaN・空欄でなく「－」を出す(仕様書 2026-12-14)
const noValueCard = () => card('data', 'summary', '📝 この日のまとめ', `<ul class="day-chips day-chips--wrap"><li><b>最高台</b> ${NO_VALUE}</li><li><b>最低台</b> ${NO_VALUE}</li></ul>`);
export function summaryCard(units) {
  if (!units?.length) return '';
  // 空文字・NaN・文字の差枚は最高台・最低台・末尾の平均に混ぜない(並べ替えが NaN で崩れる)
  const withDiff = units.filter((u) => u.diff != null && u.diff !== '' && Number.isFinite(Number(u.diff))).map((u) => ({ ...u, diff: Number(u.diff) }));
  // 差枚が無い日(数字が1つも無い・全台が差枚なし扱い)は、カードを消さず「－」を出す(空欄にしない)
  if (!withDiff.length || hasNoDiff(units)) return noValueCard();
  const sorted = [...withDiff].sort((a, b) => b.diff - a.diff || unitNo(a) - unitNo(b) || 0); // 台番が欠けた台は末尾へ。Infinity 同士の引き算(NaN)で並びが崩れない
  const top = sorted[0];
  const low = sorted[sorted.length - 1];
  const unitLine = (name, u) => `<li><b>${name}</b> ${u.unit == null || u.unit === '' ? '該当なし' : `${escapeHtml(String(u.unit))}番`} ${u.machine == null || u.machine === '' ? '該当なし' : escapeHtml(String(u.machine))} ${colored(u.diff)}</li>`; // 台番・機種名が欠けても「undefined番」・空欄にしない

  const even = byMachine(units)
    .filter((m) => m.units >= MIN_UNITS)
    .map((m) => {
      // 機種名が null・空文字の台は byMachine で '' にまとめてあるので、同じ見方で拾う(拾えないと 0台 なのに「全台プラス」になる)
      const diffs = withDiff.filter((u) => (u.machine == null || u.machine === '' ? '' : u.machine) === m.machine).map((u) => u.diff);
      if (!diffs.length) return '';
      return `<li>${m.machine == null || m.machine === '' ? '該当なし' : escapeHtml(m.machine)}(${diffs.length}台): ${evenness(diffs)}</li>`;
    })
    .filter(Boolean);
  const evenHtml = even.length
    ? `<h3 class="data-sub">同じ機種の揃い方(${MIN_UNITS}台以上)</h3><ul class="day-chips day-chips--wrap">${even.join('')}</ul>` : '';

  const tails = tailStrength(withDiff);
  const tailLine = (name, t) => `<li><b>${name}</b> 末尾${t.tail}(${t.n}台)</li>`; // 平均差枚は下の「台番号の末尾の表」にあるので、同じ数字を2回載せない
  const tailHtml = tails
    ? `<h3 class="data-sub">末尾の強さ(${MIN_TAIL_UNITS}台以上の末尾)</h3><ul class="day-chips day-chips--wrap">${tailLine('最強', tails.best)}${tailLine('最弱', tails.worst)}</ul>` : '';

  return card('data', 'summary', '📝 この日のまとめ',
    `<ul class="day-chips day-chips--wrap">${unitLine('最高台', top)}${withDiff.length > 1 ? unitLine('最低台', low) : ''}</ul>${tailHtml}${evenHtml}`);
}
