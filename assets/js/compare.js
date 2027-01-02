// 2店比較(有料): お気に入りの2店を並べて、勝率・平均差枚・特定日・周年を比べる。
// 勝ち = その日の平均差枚が0以上(next-target.js と同じ)。会員の日別は負の日も実数で入っている。
// ここは計算と描画だけで、データは読まない(呼ぶ側が会員確認のあとで読んだ日別を渡す)。
import { matchingPatterns } from './events.js';
import { escapeHtml, nameText, toISODate, toMMDD } from './format.js';
import { paywallBox } from './paywall.js';
import { winStats } from './winrate.js';
import { colored, locked, round1, toDate } from './pages/store-parts.js';

const RECENT_DAYS = 90;
const MIN_COMPARE = 3; // どちらかが3回未満の行は、優劣の印を付けない
// 差枚を公開しない店は、日別の差枚が 0 で入っている(三木店は803日中360日)。勝ちか負けかも分からないので、
// 0の日が1割を超える店は勝率も平均差枚も出さない(平均Gだけ出す)
const ZERO_SHARE = 0.1;

// rows = [{date, avg_diff, avg_g}] → { n, wins, rate, avg, avgG }。値が無い日は数えない。noDiff の店は差枚を数えない
function aggregate(rows, noDiff) {
  // 数でない値(NaN・空文字・文字)は日に数えない。足し算が文字つなぎや NaN にならないよう Number で扱う
  const finite = (v) => v != null && v !== '' && Number.isFinite(Number(v));
  const valued = noDiff ? [] : rows.filter((r) => finite(r.avg_diff));
  const gs = rows.filter((r) => finite(r.avg_g) && Number(r.avg_g) > 0);
  // 勝率は共通の数え方(winrate.js): 差枚空・平均Gありは日数に入れ勝ちにしない。期間内に0以外の差枚が1日もなければ該当なし
  const ws = noDiff ? { days: 0, wins: 0, rate: null } : winStats(rows);
  const wins = ws.wins;
  return {
    n: ws.days,
    wins,
    rate: ws.rate == null ? null : Math.round(100 * ws.rate),
    avg: valued.length ? round1(valued.reduce((s, r) => s + Number(r.avg_diff), 0) / valued.length) : null, // 平均差枚は今までどおり
    avgG: gs.length ? Math.round(gs.reduce((s, r) => s + Number(r.avg_g), 0) / gs.length) : null,
  };
}

// days = その店の全期間の日別(新しい順でも可)。today = 今日の0時
export function compareStats(store, days, today) {
  const since = toISODate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - RECENT_DAYS));
  const past = days.filter((r) => r.date < toISODate(today));
  const hasEvent = (r) => matchingPatterns(store.event_days, toDate(r.date)).length > 0;
  const isAnniv = (r) => store.anniversary_date && store.anniversary_date === toMMDD(toDate(r.date));
  const valued = past.filter((r) => r.avg_diff != null && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff))); // aggregate と同じ「数の日だけ」(空文字・NaN を値ありに数えない)
  const noDiff = valued.filter((r) => Number(r.avg_diff) === 0).length > ZERO_SHARE * valued.length;
  return {
    all: aggregate(past, noDiff),
    recent: aggregate(past.filter((r) => r.date >= since), noDiff),
    event: aggregate(past.filter(hasEvent), noDiff),
    anniv: aggregate(past.filter(isAnniv), noDiff),
  };
}

const rateCell = (s) => (s.n && Number.isFinite(Number(s.rate)) ?`${s.rate}%<small>(${s.wins}勝/${s.n}日)</small>` : '該当なし');
const avgCell = (s) => (s.avg != null ? colored(s.avg) : '該当なし');
const gCell = (s) => (s.avgG && Number.isFinite(Number(s.avgG)) ? `${Number(s.avgG).toLocaleString('ja-JP')}G` : '該当なし');

// 優劣の印: 高い方のセルに cmp-best。どちらも3回以上で、値が違うときだけ
function pair(key, pick, render, sa, sb) {
  const a = sa[key];
  const b = sb[key];
  const ok = a.n >= MIN_COMPARE && b.n >= MIN_COMPARE && pick(a) != null && pick(b) != null && pick(a) !== pick(b);
  const mark = (x, y) => (ok && pick(x) > pick(y) ? ' class="cmp-best"' : '');
  return [`<td${mark(a, b)}>${render(a)}</td>`, `<td${mark(b, a)}>${render(b)}</td>`];
}

function section(title, head, rows) {
  const body = rows.map(([label, left, right]) => `<tr><th scope="row">${label}</th>${left}${right}</tr>`).join('');
  return `<h3 class="data-sub">${title}</h3>
    <table class="data-table cmp-table">
      <thead><tr><th></th>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

const entry = (store) => store.event_days && store.event_days !== '情報募集中' ? escapeHtml(store.event_days) : '該当なし'; // 語は「該当なし」にそろえる(仕様書 A-3)
const text = (a, b) => [`<td>${a}</td>`, `<td>${b}</td>`];
const annivText = (store) => { // 形が崩れた日付で「NaN/NaN」を出さない(T515)
  const [m, d] = String(store?.anniversary_date ?? '').split('-').map(Number);
  return Number.isFinite(m) && Number.isFinite(d) && m > 0 && d > 0 ? `${m}/${d}` : '該当なし';
};

// a, b = { store, stats }
export function compareHtml(a, b) {
  const head = [nameText(a.store?.name), nameText(b.store?.name)]; // 店名が欠けても表の見出しを空欄にしない(仕様書 A-3)
  const sa = a.stats;
  const sb = b.stats;
  const rate = (key) => ['勝率', ...pair(key, (s) => s.rate, rateCell, sa, sb)];
  const avg = (key) => ['平均差枚', ...pair(key, (s) => s.avg, avgCell, sa, sb)];
  return section('全期間', head, [rate('all'), avg('all'), ['平均G', ...text(gCell(sa.all), gCell(sb.all))]])
    + section(`直近${RECENT_DAYS}日`, head, [rate('recent'), avg('recent')])
    + section('特定日', head, [['登録', ...text(entry(a.store), entry(b.store))], rate('event'), avg('event')])
    + section('周年日', head, [['日付', ...text(annivText(a.store), annivText(b.store))], rate('anniv'), avg('anniv')]);
}

// 会員でない人の表示。ダミー値だけで、お気に入りの店名も出さない
export function lockedCompareHtml() {
  const row = (label, left, right) => [label, `<td>${left}</td>`, `<td>${right}</td>`];
  const dummy = (sign = 'plus') => [locked('██%', '', ''), locked(sign === 'plus' ? '+███' : '-███', '枚', sign)];
  const [rate1, avg1] = dummy();
  const [rate2, avg2] = dummy('minus');
  return section('全期間', ['店A', '店B'], [row('勝率', rate1, rate2), row('平均差枚', avg1, avg2)])
    + section('特定日・周年日', ['店A', '店B'], [row('勝率', rate2, rate1), row('平均差枚', avg2, avg1)])
    + paywallBox('2店の勝率・平均・特定日・周年を並べて見る');
}
