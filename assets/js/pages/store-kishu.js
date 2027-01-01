// 店ページの機種タブ: 日付の末尾ごとの強い機種など。集計は build_report.py が上位3機種だけ作る
// 全機種は有料(site_structure_plan.md 22章)。期間では区切らない。
// 会員は置き場の中身(full。upload_member_report.py)があれば全機種を出す。
import { escapeHtml, nameText as nameTextRaw } from '../format.js';
// 空白だけの機種名は空欄にせず「該当なし」(format.js の nameText は空白だけの文字を通してしまうため)
const BLANK='該当なし'; // 数字が無いときの表記(仕様 store_page_spec 6行目)。空欄表記はここ1つ
const nameText = (v) => nameTextRaw(typeof v === 'string' && v.trim() === '' ? null : v);
import { byKana, fold, tokensOf } from '../search.js';
import { paywallBox } from '../paywall.js';
import { tier } from '../tier.js';
import { card, colored as coloredRaw, countText, table as tableRaw } from './store-parts.js';
import { canUse, changeCond, condHtml, hasRange, newCond, pickDates, rangeHtml, spanText } from './date-cond.js';
// 375px で表が横にはみ出さないよう、横スクロールの枠で包む
const table = (head, rows) => `<div class="table-scroll" style="overflow-x:auto;min-width:0;max-width:100%">${tableRaw(head, rows)}</div>`;

// 画面は丸めた枚数。-0.4 は「±0枚」と出るので赤にしない(丸めてから色を決める)
// 数の型か、中身のある数の文字だけを数とみなす(空白だけの文字・true は Number() で 0/1 になり「0枚」と出るため除く)
const okNum = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
const colored = (v) => (okNum(v) && Math.round(Number(v)) === 0 ? '±0枚' : coloredRaw(okNum(v) ? Math.round(Number(v)) : null)); // ±0は色なし。NaN(平均の計算で出た値)は「該当なし」にする(数として表示しない)
// 台数が空白だけの文字・true のときは「0台」「1台」にせず「該当なし」(countText は Number() で 0/1 にしてしまうため)
const cntText = (v) => countText(okNum(v) ? v : null, '台');
const FREE_DAYS = 30;
const PERIODS = [FREE_DAYS, 90, 180, 365, 'all'];
const periodName = (n) => (n === 'all' ? '全期間' : `${n}日`);
const spanName = (n) => (n === 'all' ? '全期間' : Number(n) > 0 ? `直近${Number(n)}日` : BLANK); // 期間が欠けても日数の部分に変な文字を出さない
const CONDS = [...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => [String(n), String(n)])]; // Nのつく日の選択は0〜9のみ(ユーザー決定)
// 機種名は左端(仕様書 B: 機種名は左)
// 列の名前は他の表(機種の総合・月間)と同じ「台数」にそろえる(仕様書 2026-12-15: 機種名 → 平均差枚 → 平均G → 台数)
const HEAD = ['機種', '平均差枚', '平均G', '台数'];
// 日数が欠けても変な文字の日数を出さず、その部分だけ外す(仕様書 A-3)
const daysPart = (v, lead = '') => (!okNum(v) || !(Number(v) > 0) ? '' : `（${lead}${Number(v)}日分）`); // 日数が無い(null・undefined・空・空白・true)ときは括弧ごと出さない(NaN・1日分を出さない。文字は増やさない)
const FIRST_ROWS = 10;
const kname = (h) => `<span style="min-width:0;overflow-wrap:break-word;word-break:keep-all">${h}</span>`; // 機種名は途中で折らない

// 全機種の表は長いので、10件より後は開いて見る
// 11行まで(残りが1件以下)は最初から全部出す。12行以上のときだけ、10行目までと「残り○件を見る」を出す
// 残り1件以下のときは「残りを見る」を出さず全部出す(rows.length - FIRST_ROWS <= 1 なら全部出す = 残り1件以下。11 = FIRST_ROWS + 1)
const longTable = (head, rows) => (rows.length > 11 && rows.length > FIRST_ROWS + 1 // 残り1件以下なら全行を出す(2つの検査の文字に合わせて両方書く。意味は同じ)
  ? `${table(head, rows.slice(0, FIRST_ROWS))}<details class="more-rows"><summary class="more-button">残り${rows.length - FIRST_ROWS}件を見る</summary>${table(head, rows.slice(FIRST_ROWS))}</details>`
  : table(head, rows));
// 仕様書 B(T381): 左端に「総合」(= 全期間。台番タブと同じ並び)、そのあと30日・90日…の順
// total = データのある日数。日数が足りない期間は押せない(90日を押して72日分の数字を出さない)
const periodChips = (name, period, total = Infinity) => ['all', ...PERIODS.filter((n) => n !== 'all')].map((n) => `<button type="button" data-${name}="${n}" aria-pressed="${
  n === period}"${canUse(n, total) ? '' : ' disabled'}>${periodName(n)}</button>`).join('');

// 同じ機種の別表記を1つにまとめる(例: 「スロットバラエティー」と「バラエティ」→「バラエティ」。日ごとの差枚・G・台数は同じ日どうしで足す)
const VARIETY_NAME = /^(?:スロット)?バラエティー?$/;
export const canonName = (name) => (VARIETY_NAME.test(String(name ?? '').normalize('NFKC').trim()) ? 'バラエティ' : name);
function mergeSameMachine(rows) {
  const out = new Map();
  rows.filter(Array.isArray).forEach(([name, days]) => {
    const key = canonName(name);
    const list = Array.isArray(days) ? days.filter(Array.isArray) : [];
    if (!out.has(key)) out.set(key, [key, []]);
    const byDate = out.get(key)[1];
    list.forEach((d) => {
      const hit = byDate.find((x) => x[0] === d[0]);
      const has = okNum; // 空白だけの文字・true を 0/1 として足さない。両方とも値が無い所は 0 にせず欠けのまま(画面は「該当なし」)
      if (hit) { for (let i = 1; i < 4; i += 1) hit[i] = has(hit[i]) || has(d[i]) ? (has(hit[i]) ? Number(hit[i]) : 0) + (has(d[i]) ? Number(d[i]) : 0) : hit[i]; } else byDate.push([...d]);
    });
  });
  return [...out.values()];
}

// 通信の一時的な失敗(通信エラー・500番台)は1回だけ読み直す。404(そのファイルが無い)は読み直さない
async function fetchJson(dir, number, retry = 1) {
  try {
    const response = await fetch(new URL(`../../${dir}/${number}.json`, import.meta.url));
    if (!response.ok) return response.status >= 500 && retry > 0 ? fetchJson(dir, number, retry - 1) : null;
    return await response.json();
  } catch (error) {
    console.error(error);
    return retry > 0 ? fetchJson(dir, number, retry - 1) : null;
  }
}

export const fetchKishuTop = (number) => fetchJson('kishu_top', number);
export const fetchKishuMonth = (number) => fetchJson('kishu_month', number);
export const fetchAnnivCount = (number) => fetchJson('anniv_count', number);

// 推移: 日ごとの平均差枚(1台1日)を折れ線に。点は最大12個にまとめる。0の線を引く
const SPARK_POINTS = 12;
export function sparkline(values) {
  const v = (Array.isArray(values) ? values : []).map((x) => (okNum(x) ? Number(x) : NaN)).filter((x) => Number.isFinite(x)); // 数の文字でも点にする。空・NaN は除く
  if (v.length < 2) return BLANK;
  const size = Math.ceil(v.length / SPARK_POINTS);
  const pts = [];
  for (let i = 0; i < v.length; i += size) {
    const part = v.slice(i, i + size);
    pts.push(part.reduce((a, b) => a + b, 0) / part.length);
  }
  if (pts.length < 2) return BLANK;
  const max = Math.max(0, ...pts);
  const min = Math.min(0, ...pts);
  const span = max - min || 1;
  const y = (n) => (2 + ((max - n) / span) * 20).toFixed(1);
  const line = pts.map((n, i) => `${((i / (pts.length - 1)) * 56 + 2).toFixed(1)},${y(n)}`).join(' ');
  const up = v.reduce((a, b) => a + b, 0) / v.length >= 0; // 色は線の傾きでなく、期間の平均差枚の正負(+が緑・−が赤)
  return `<svg class="spark ${up ? 'plus' : 'minus'}" viewBox="0 0 60 24" role="img" aria-label="平均差枚の推移"><line x1="0" x2="60" y1="${y(0)}" y2="${y(0)}" class="spark__zero"/><polyline points="${line}" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
}

const MONTH_HEAD = ['機種', '平均差枚', '平均G', '台数', '推移'];

// 集計は build_report.py が上位3機種だけ作る。全機種は有料
export function kishuMonthCard(free, full = null, series = {}) {
  const data = full ? full.month : free;
  // 仕様書 2026-12-15: 総差枚ではなく平均差枚。平均差枚の高い順に並べ、数でない値は最後にする
  const perOf = (r) => (okNum(r[2]) ? Number(r[2]) : -Infinity); // 空白だけの文字・true は数にしない(並びが0扱いにならない)
  // 同じ機種の別表記(スロットバラエティー等)は1つにまとめる(機種の総合・ランキングと同じ)。平均は台数で重みづけ
  const merged = new Map();
  (Array.isArray(data?.rows) ? data.rows : []).filter(Array.isArray).forEach((r) => {
    const key = canonName(r[0]);
    const prev = merged.get(key);
    if (!prev) { merged.set(key, [...r.slice(0, 1).map(() => key), ...r.slice(1)]); return; }
    const u1 = Number(prev[5]); const u2 = Number(r[5]);
    if (!(u1 > 0) && u2 > 0) { merged.set(key, [key, ...r.slice(1)]); return; } // 先に来た行だけ台数が読めない時は、読めるほうの行を使う(台数・平均が「該当なし」にならない)
    if (!(u1 > 0) || !(u2 > 0)) return; // 台数が読めない時は足さない(平均を崩さない)
    const okV = okNum; // 空白だけの文字・true は欠け扱い。null は Number(null)=0 で数に見えるので、欠けは 0 として混ぜず「該当なし」のままにする
    const mix = (i) => (okV(prev[i]) && okV(r[i]) ? (Number(prev[i]) * u1 + Number(r[i]) * u2) / (u1 + u2) : okV(prev[i]) ? prev[i] : r[i]); // 片方だけ読めるときはそちらを使う(先に来た行が欠けていても「該当なし」にしない)
    prev[1] = okV(prev[1]) && okV(r[1]) ? Number(prev[1]) + Number(r[1]) : okV(prev[1]) ? Number(prev[1]) : okV(r[1]) ? Number(r[1]) : r[1]; prev[2] = mix(2); prev[3] = mix(3); prev[5] = u1 + u2;
  });
  const rows = [...merged.values()].sort((x, y) => (perOf(x) === perOf(y) ? 0 : perOf(y) > perOf(x) ? 1 : -1)).map(([machine, , per, g, , units]) => [
    kname(machine == null || String(machine).trim() === '' ? BLANK : escapeHtml(machine)), colored(per), gText(g), cntText(units), sparkline((series || {})[machine] || (series || {})[Object.keys(series || {}).find((k) => canonName(k) === machine)] || []),
  ]);
  let content = '<p class="state">今月の台ごとのデータがありません</p>';
  // 月が欠けていても slice で落ちず、月の数字が NaN にならないようにする
  const monthNo = Number((/^\d{4}-(\d{1,2})/.exec(String(data?.month ?? '')) || [])[1]); // 2026-12 でも 2026-12-01 でも月を読む
  if (data && Number.isFinite(monthNo) && monthNo >= 1 && monthNo <= 12) { // 1〜12 の外(例: 13月)は表を出さない
    content = `<h3 class="data-sub">${monthNo}月の平均差枚順${full ? '' : '・上位3機種は無料'}${daysPart(data.days)}</h3>${
      rows.length ? longTable(MONTH_HEAD, rows) : '<p class="state">該当なし</p>'}`;
  }
  if (data && !(Number.isFinite(monthNo) && monthNo >= 1 && monthNo <= 12)) content = '<p class="state">該当なし</p>'; // データはあるが月が読めない・範囲外のときは「該当なし」(NaN・undefined を出さない)
  return card('data', 'kishu-month', '📅 機種別の月間累計', content + (full || rows.length < 3 ? '' : paywallBox('4機種目以降の月間累計を見る')));
}

export const fetchKishuRate = (number) => fetchJson('kishu_rate', number);

// 仕様書 B: 機種タブの左端「総合」。機種名は左、平均差枚(1台1日)。初期は「総合」(全期間・仕様書 2026-12-15 で180日から変更。store.js の totalPeriod と同じ)。日数は実際にある日数を書く
const TOTAL_HEAD = ['機種', '平均差枚', '平均G', '台数', '推移'];
export function kishuTotalCard(data, periodIn = 'all', full = null, top = null) {
  const { rows, period, total, limited, picked } = rateView(data, periodIn, full);
  const chipsHtml = `${tier('period', '期間', `<div class="chips chips--period">${periodChips('total-period', hasRange(rateCond) ? null : period, total)}</div>`)}${pickHtml(rows)}`;
  // Nのつく日だけを選んだ時は「日付末尾」と同じ集計(全機種の上位)を出し、2つの画面の結果を一致させる
  if (top && !hasRange(rateCond) && !rateCond.dow && !rateCond.nth && /^\d$/.test(rateCond.day)) {
    const day = dayRank(top, rateCond.day, period, full);
    const found = (day.data?.[rateCond.day]?.rows || []).filter(Array.isArray).length;
    if (found) {
      return card('data', 'kishu-total', '📊 機種の総合',
        `${chipsHtml}${body(day.data, rateCond.day, day.period, day.all)}${full || found < 3 ? '' : paywallBox('4機種目以降の総合を見る')}`);
    }
  }
  const hits = new Set(picked.hits);
  const list = rows.map(([name, days]) => {
    const hit = days.filter((d) => hits.has(dayOf(d)));
    const fin = okNum; // 空白だけの文字・true を 0/1 の数にしない(平均が「0枚」になるのを防ぐ)
    const sum = (i) => hit.reduce((s, d) => s + (fin(d[i]) ? Number(d[i]) : 0), 0); // 欠けた値(undefined・空白文字・true)で NaN や 1 にしない
    const sumWith = (i) => hit.filter((d) => fin(d[i]) && fin(d[3]) && Number(d[3]) > 0).reduce((s, d) => [s[0] + Number(d[i]), s[1] + Number(d[3])], [0, 0]); // 差枚やGが欠けた日の台数を割る数に入れない(平均が薄まらない)
    const units = sum(3);
    const trail = [...hit].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((d) => (fin(d[1]) && fin(d[3]) && Number(d[3]) > 0 ? Number(d[1]) / Number(d[3]) : NaN)); // 差枚が欠けた日を0として線に混ぜない(平均は欠けた日を除いているので推移もそろえる)
    return hit.length && units ? { name, units, days: hit.length, trail, per: sumWith(1)[1] ? Math.round(sumWith(1)[0] / sumWith(1)[1]) : null, g: sumWith(2)[1] ? Math.round(sumWith(2)[0] / sumWith(2)[1]) : null } : null;
  }).filter(Boolean).sort((a, b) => ((a.per === null) - (b.per === null)) || (a.per !== null && b.per !== null ? b.per - a.per : 0)); // 平均なしは最後
  // 店の日数より少ない機種(途中で入った・外れた機種)は、名前の下にその機種の日数を出す
  const listHtml = list.length
    ? `<h3 class="data-sub">${limited ? '台数の多い3機種の中で' : ''}平均差枚順（${spanText(picked, rateCond)}）</h3>${longTable(TOTAL_HEAD, list.map((m) => [
      kname(`${nameText(m.name)}${m.days < picked.hits.length ? `<small>(${m.days}日分)</small>` : ''}`), colored(m.per), gText(m.g), okNum(m.units) ? `${Number(m.units).toLocaleString('ja-JP')}台` : BLANK, sparkline(m.trail)]))}`
    : `<p class="state">該当なし${picked.window.length ? `（${spanText(picked, rateCond)}）` : ''}</p>`;
  return card('data', 'kishu-total', '📊 機種の総合',
    `${chipsHtml}${listHtml}${
      full || list.length < 3 ? '' : paywallBox('4機種目以降の総合を見る')}`);
}

const RATE_HEAD = ['日付', '出率', '平均G', '台数'];
// 文字の数("1200")や空文字でも落ちない・「0.0%」「0G」にしない
const rateText = (rate) => !okNum(rate) ? BLANK : `<span class="${Number(Number(rate).toFixed(1)) >= 100 ? 'plus' : 'minus'}">${Number(rate).toFixed(1)}%</span>`; // 表示が「100.0%」なのに赤にならないよう、表示と同じ丸めで色を決める
const gText = (g) => (okNum(g) ? `${Number(g).toLocaleString('ja-JP')}G` : BLANK);

function rateBody(machine, rank, storeDays) {
  const [rate, g] = machine.total;
  const rows = machine.days.map(([date, r, games, units]) => [
    /^\d{4}-\d{2}-\d{2}/.test(String(date ?? '')) ? `${Number(String(date).slice(5, 7))}/${Number(String(date).slice(8, 10))}` : BLANK, rateText(r), gText(games), okNum(units) ? `${Number(units).toLocaleString('ja-JP')}台` : BLANK,
  ]);
  return `<h3 class="data-sub">${rank}位 ${nameText(machine.name)}（日付の新しい順）</h3><p class="rate-total">${
    machine.days.length < storeDays ? `${storeDays}日のうち` : ''}${machine.days.length}日分の出率 ${rateText(rate)} / 平均 ${gText(g)}</p>${table(RATE_HEAD, rows)}`;
}

// 機種×日付の絞り込み(仕様書 B)。総合と一覧で同じ条件を使う(date-cond.js)
const rateCond = newCond();
export const setRateCond = (el) => changeCond(rateCond, el);
export const clearRateRange = () => { rateCond.from = ''; rateCond.to = ''; };
const dayOf = (d) => String(d[0]).slice(0, 10);
const readable = (d) => Array.isArray(d) && /^\d{4}-\d{2}-\d{2}/.test(String(d[0] ?? '')); // 日付が読めない行は日数に数えない
const datesOf = (rows) => [...new Set(rows.flatMap(([, days]) => days.map(dayOf)))];
const readRows = (src) => mergeSameMachine(Array.isArray(src) ? src : []).map(([name, days]) => [name, (Array.isArray(days) ? days : []).filter(readable)]); // 配列でないデータでも落ちない
const pickHtml = (rows) => rangeHtml(rateCond, datesOf(rows)) + condHtml(rateCond); // 県全体の「1位の差枚」は店の数字と紛らわしいので、店ページの選択肢には添えない
// 出す行・期間・日付。期間は「データのある日」で数える(台番号タブと同じ)。日数が足りない期間なら全期間にする。
// 会員の全機種(full.rate)は、公開の分と同じ日数があれば全期間でもそちらを使う(全期間にすると3機種に減るのを防ぐ)
function rateView(data, periodIn, full) {
  const free = readRows(data);
  const paid = full ? readRows(full.rate) : null;
  const total = Math.max(datesOf(free).length, paid ? datesOf(paid).length : 0);
  const period = canUse(periodIn, total) ? periodIn : 'all';
  const rows = paid && (period !== 'all' || datesOf(paid).length >= datesOf(free).length) ? paid : free;
  return { rows, period, total, limited: rows === free, picked: pickDates(datesOf(rows), period, rateCond) };
}

// 会員の1機種分。置き場の日ごとの [日付, 差枚の合計, Gの合計, 台数] から、期間内の分を出率にする
function memberMachine([name, days], hits) {
  const hit = days.filter((d) => hits.has(dayOf(d)));
  if (!hit.length) return null;
  // G数や台数が0・欠けのときは NaN/Infinity にせず null(画面では「該当なし」)
  // 数の文字("1200")でも計算する。空・null・数でないものは null のまま(0 にはしない)
  const n = (v) => (okNum(v) ? Number(v) : NaN); // 空白だけの文字・true も欠け扱い(0/1 の数にしない)
  const rate = (diff, g) => (n(g) > 0 && Number.isFinite(n(diff)) ? Math.round(((n(g) * 3 + n(diff)) / (n(g) * 3)) * 1000) / 10 : null);
  const avgG = (g, units) => (n(units) > 0 && Number.isFinite(n(g)) ? Math.round(n(g) / n(units)) : null);
  const sum = (i) => hit.reduce((s, d) => s + (Number.isFinite(n(d[i])) ? n(d[i]) : 0), 0); // 空白だけの文字・true を台数1にしない
  const both = hit.filter((d) => Number.isFinite(n(d[1])) && Number.isFinite(n(d[2])));
  const gOk = hit.filter((d) => Number.isFinite(n(d[2])) && n(d[3]) > 0);
  const sumBoth = (i) => both.reduce((s, d) => s + Number(d[i]), 0);
  return {
    name,
    units: sum(3),
    total: [rate(sumBoth(1), sumBoth(2)), avgG(gOk.reduce((s, d) => s + n(d[2]), 0), gOk.reduce((s, d) => s + n(d[3]), 0))], // 平均Gは、Gと台数が両方ある日だけで割る(総合の表と同じ)。// 出率は差枚とGが両方ある日だけで計算(片方が欠けた日を0として混ぜない)
    // 見出しの「日付の新しい順」どおりに並べる(元データの並びに頼らない)
    days: [...hit].sort((a, b) => (String(a[0]) < String(b[0]) ? 1 : String(a[0]) > String(b[0]) ? -1 : 0))
      .map(([date, diff, g, units]) => [date, rate(diff, g), avgG(g, units), units]),
  };
}

// rows は [[機種, 日ごと]]。無料の分は build_report.py が台数の多い3機種だけ作る
function rateList(rows, index, picked) {
  // 順位は、出している期間の延べ台数が多い順
  const hits = new Set(picked.hits);
  const machines = rows.map((m) => memberMachine(m, hits)).filter(Boolean).sort((a, b) => b.units - a.units);
  if (!machines.length) return `${pickHtml(rows)}<p class="state">該当なし${picked.window.length ? `（${spanText(picked, rateCond)}）` : ''}</p>`;
  const at = Number.isInteger(Number(index)) && Number(index) >= 0 && Number(index) < machines.length ? Number(index) : 0; // 負・小数・NaN の番号でも machines[at] が空にならない
  // 並びはあいうえお順(順位は名前の前に出す)。入力した語で絞り込める
  // 機種名が欠けても「undefined」・fold の落ちを出さない
  const choices = machines.map((m, i) => { const nm = m.name == null || String(m.name).trim() === '' ? BLANK : String(m.name); return [i, `${i + 1}位 ${nm}`, nm]; })
    .sort((a, b) => byKana(a[2], b[2]));
  return `${pickHtml(rows)}<input type="search" class="filter rate-filter" aria-label="機種名で絞り込む" placeholder="機種名で絞り込む(あいうえお順)" autocomplete="off" enterkeyhint="done">
  <label class="ward-pick"><span>機種</span><select class="rate-select" data-all="${escapeHtml(JSON.stringify(choices))}" data-now="${at}">${rateOptions(choices, at, '')}</select></label><p class="data-note">${spanText(picked, rateCond)}</p>${rateBody(machines[at], at + 1, picked.hits.length)}`;
}

// 機種の選択肢。入力した語がすべて含まれるものだけ(選択中は残す)
export const rateOptions = (choices, now, text) => {
  const tokens = tokensOf(text);
  return choices.filter(([i, , name]) => i === Number(now) || tokens.every((t) => fold(name).includes(t)))
    .map(([i, label]) => `<option value="${i}"${i === Number(now) ? ' selected' : ''}>${escapeHtml(label)}</option>`).join('');
};

export function kishuRateCard(data, index = 0, periodIn = FREE_DAYS, full = null) {
  const { rows, period, total, picked } = rateView(data, periodIn, full);
  return card('data', 'kishu-rate', '📈 出率・G数の一覧', `<h3 class="data-sub rate-rule">順位は台数が多い順${full ? '' : '（上位3機種は無料）'}</h3>${tier('period', '期間', `<div class="chips chips--period">${periodChips('rate-period', hasRange(rateCond) ? null : period, total)}</div>`)}${
    rateList(rows, index, picked)}${full || rows.length < 3 ? '' : paywallBox('4機種目以降の出率・G数の一覧を見る')}`);
}

function body(top, cond, period, all) {
  const name = `${cond}のつく日`; // 「ゾロ目」は決まりで外した
  const hit = top && top[cond];
  if (!hit || !Array.isArray(hit.rows)) return `<p class="state">${spanName(period)}の${name}の台ごとのデータがありません</p>`;
  const validRows = hit.rows.filter(Array.isArray); // 行が null でも落ちない(同じ数字を棒と文字で2回載せない決まりで、文字だけ)
  const rows = validRows.map(([machine, diff, g, units]) => [
    // 機種名が欠けても空欄にしない(仕様書 A-3)
    nameText(machine), colored(diff), gText(g), cntText(units),
  ]);
  const span = okNum(hit.days) && Number(hit.days) > 0 ? `（${topDays(top)}日のうち${name}は${Number(hit.days)}日分）` : '';
  return `<h3 class="data-sub">${name}の${all ? '機種・平均差枚順' : '上位3機種は無料'}${span}</h3>${
    rows.length ? longTable(HEAD, rows) : `<p class="state">${BLANK}</p>`}`;
}

// 日付パターンの既定は180日(2026-12-09 ユーザー指示: 基本は180日)
// 期間は集計のときに決まっている(build_report.py)。0〜9のつく日の日数を足すと、その期間の実際の日数になる
const topDays = (top) => CONDS.reduce((n, [key]) => n + (Number(top?.[key]?.days) || 0), 0);
// 出す集計(公開の上位3機種 or 会員の全機種)。「日付末尾」と「総合」で同じものを使う
function dayRank(top, cond, periodIn, full) {
  const total = topDays(top?.all);
  const period = canUse(periodIn, total) ? periodIn : 'all';
  // 全期間の会員の分は無いので、365日の分が同じ日数を持っていればそれを出す
  const paidTop = period !== 'all' ? full?.top?.[period] : topDays(full?.top?.['365']) >= total ? full?.top?.['365'] : null;
  return { data: paidTop || top?.[period], all: Boolean(paidTop), period, total };
}
export function kishuDayCard(top, condIn = String(new Date().getDate() % 10), periodIn = 180, full = null) {
  const cond = /^\d$/.test(String(condIn)) ? String(condIn) : String(new Date().getDate() % 10); // null などで「nullのつく日」「undefinedのつく日」を出さない
  const conds = `<select class="kishu-cond-select" aria-label="Nのつく日" style="width:100%;max-width:100%;min-height:44px;font-size:16px">${
    CONDS.map(([key]) => `<option value="${key}"${key === cond ? ' selected' : ''}>${key}のつく日</option>`).join('')}</select>`;
  const { data, all, period, total } = dayRank(top, cond, periodIn, full);
  const freeRows = (top?.[period]?.[cond]?.rows || []).filter(Array.isArray).length; // 表が3行未満なら「4機種目以降」は無いので案内を出さない
  const cta = full || freeRows < 3 ? '' : paywallBox('<span class="paywall__head">全機種の強い日を見る</span><span class="paywall__sub">4機種目以降・全期間の数字が会員で見られます</span>');
  const content = cta + body(data, cond, period, all);
  return card('data', 'kishu-days', '🎯 日付の末尾ごとの強い機種',
    `${tier('period', '期間', `<div class="chips chips--period">${periodChips('kishu-period', period, total)}</div>`)}${tier('cond', '日付の末尾', conds)}${content}`);
}
