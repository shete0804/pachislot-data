// ④ ランキング: 直近30日(旧「総合」。画面では総合と呼ばない) / 直近7日の好調(直近7日と過去30日の差) / パターン別 / 日別(1日ぶんの全店) / 機種別 / シリーズ別
// 選んだ表示は #overall/win ・#trend ・#pattern/d7 ・#day/diff/2026-12-06 の形でURLに残し、市区は ?ward= に残す
// (店ページから戻っても同じ画面)
// 直近30日・直近7日の好調・パターン別: 無料は3位まで、4位以下は有料(会員は10店ずつ「もっと見る」)。
// カードの左に大きく出すのは並び順の根拠の数字(勝率順なら勝率、平均差枚順なら平均差枚、好調なら30日比)。日別は全店
import { once } from './cache.js';
import { loadDayAvg, optionLabel } from './day-avg.js';
import { filterMachineNames, kishuFilterHtml, loadPages, loadRank, renderRankList, storeHref, FREE_TOP, MACHINE_FREE } from './machine-rank.js';
import { fillTop3, top3Slot } from './top3-slot.js';
import { fetchAvgG, fetchDayAll, fetchMemberHole, fetchMemberPlus, fetchDayTotals, fetchDayWins, fetchLatestDate, fetchRanking, fetchStoreNumbers, fetchStores } from '../api.js';
import { showLoadError } from '../app-error.js';
import { member } from '../auth.js';
import { mask, paywallBox } from '../paywall.js';
import { barHtml, barPeak, diffNumberHtml, maiHtml, moreList, sortBtnCount, storeCard } from '../components.js';
import { SORT_LABELS, loadClosedSlugs, rankByLast, sortTargets, sortValue, weekList } from '../daylist.js';
import { pastPatternDates } from '../events.js';
import { dayLabel, escapeHtml, signedMai, toISODate } from '../format.js';
import { winScore } from '../rank.js';
import { fetchRealIndex, realBadge } from '../real.js';
import { loadIndex } from '../search.js';
import { tier } from '../tier.js';
import { daynavAction, daynavHtml, setDaynavState } from '../daynav.js';

const FREE_DAYS = 30; // 未課金で見られる期間の上限(日)。これを超える期間は黄色枠
const DAY_MIN = '2019-01-01'; // 今のサイトの日別ランキングと同じ下限

const parseDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const shiftDay = (iso, n) => {
  const d = parseDate(iso);
  return toISODate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
// 1年前の同じ日。2/29 は 2/28
const yearAgo = (iso) => {
  const d = parseDate(iso);
  const t = new Date(d.getFullYear() - 1, d.getMonth(), d.getDate());
  return toISODate(t.getMonth() === d.getMonth() ? t : new Date(d.getFullYear() - 1, d.getMonth() + 1, 0));
};

// データ抜け(途中が抜けている店。gap.js の findGap の結果 r.gap.hasGap)の店だけ外す。回数が少ないだけの店は残す
// 30日の数字が無い店(total_days が数でない・0以下)も外す。店ページは残す
const no30 = (r) => r.total_days == null || r.total_days === '' || !Number.isFinite(Number(r.total_days)) || Number(r.total_days) <= 0; // 30日の数字が無い店
const noGap = (rows) => rows.filter((r) => !(r.gap && r.gap.hasGap) && !no30(r));
// winScore が NaN(日数・勝ち日数が数でない)になる店は最後に回す(NaN だと並びが崩れる)
const scoreNum = (r) => { const s = winScore(r); return Number.isFinite(s) ? s : -Infinity; };
// 見出しは「勝率が高い順」なので、表示する勝率の高い順に並べる。同じ勝率のときだけ winScore(日数を考慮)で並べる。勝率なしは最後
const rawRate = (r) => (Number(r.total_days) > 0 && rateOf(r) != null ? Number(r.win_days) / Number(r.total_days) : -Infinity); // 日数が0・欠けは割らず最後
const byWin = (rows) => noGap(rows).sort((a, b) => {
  const ra = rawRate(a), rb = rawRate(b);
  if (ra !== rb) return rb > ra ? 1 : -1;
  return scoreNum(a) === scoreNum(b) ? 0 : scoreNum(b) > scoreNum(a) ? 1 : -1;
});
// 平均差枚順: サーバーの返す順に頼らず自分で並べる。値が無い・数でない店は最後(NaN で並びが崩れない)
const avgNum = (r) => (r.avg_diff == null || r.avg_diff === '' || !Number.isFinite(Number(r.avg_diff)) ? -Infinity : Number(r.avg_diff));
const byAvg = (rows) => noGap(rows).sort((a, b) => (avgNum(a) === avgNum(b) ? 0 : avgNum(b) > avgNum(a) ? 1 : -1));


// 直近差枚順: 最新日の平均差枚(recent_diff)の高い順。値が無い・数でない店は最後
const recentNum = (r) => (r.recent_diff == null || r.recent_diff === '' || !Number.isFinite(Number(r.recent_diff)) ? -Infinity : Number(r.recent_diff));
const byRecent = (rows) => noGap(rows).sort((a, b) => (recentNum(a) === recentNum(b) ? 0 : recentNum(b) > recentNum(a) ? 1 : -1));
const mdOf = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
// 札: 30日の範囲(今日から30日前まで。パターン別の日付表示と同じ数え方)
const rangePill = () => { const today = toISODate(new Date()); return `<span class="pill">${mdOf(shiftDay(today, -FREE_DAYS))}~${mdOf(today)}</span> `; };
const datePill = (iso) => (iso ? `<span class="pill">${mdOf(iso)}</span> ` : '');

const COLUMNS ='slug,avg_diff,avg_diff_positive,total_days,win_days';
let peak = 1000; // 棒の端: 表示中の一覧の最大値(マイナス含む)。一覧を出す前に更新する
const maiOf = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Math.round(Number(v))); // 数でない値は NaN にせず null(画面では「該当なし」)
// 日数・勝ち日数が欠けた/数でないときは数でない文字を勝率に出さず null(画面では「該当なし」)
const rateOf = (r) => (Number(r.total_days) > 0 && r.win_days != null && r.win_days !== '' && Number.isFinite(Number(r.win_days)) && Number.isFinite(Number(r.total_days)) && Number(r.win_days) <= Number(r.total_days) ? Math.round((100 * r.win_days) / r.total_days) : null); // 勝ち日数が null のときは勝率を出さない
// 補足(回数・日数)は名前の横にかっこで置く(縦を増やさない)。bar は components.js の barHtml(勝率の黒い線は左端0%だけ。50%の目印は付けない=card.css)
const lead = (label, big, sub, bar = '') => `<span class="lead-label">${label}${sub ? `<small class="lead-sub">(${sub})</small>` : ''}</span>${big}${bar}`;
const winUnit = (w, d) => (w == null || String(w).trim() === '' || d == null || String(d).trim() === '' || !Number.isFinite(Number(w)) || !Number.isFinite(Number(d)) || Number(d) <= 0 ? '該当なし' : `${w}勝/${d}${Number(w) > Number(d) ? '台日' : '日'}`); // 勝ちが分母を超える(台ごとの勝ちと店日の混在)ときは単位を台日にする
const winLead = (r) => lead('勝率', rateOf(r) == null ? '<span class="big-num" style="font-size:16px">該当なし</span>' : `<span class="big-num">${rateOf(r)}%</span>`, winUnit(r.win_days, r.total_days), Number(r.total_days) > 0 && rateOf(r) != null ? barHtml('rate', (100 * r.win_days) / r.total_days) : ''); // 値なし・日数0は目盛りを出さない(daylist.js 213行と同じ)。仕様書 A-2: 「n%(n勝/n日)」の形にそろえる
const avgLead = (r) => lead('平均差枚', diffNumberHtml(maiOf(r.avg_diff)), Number(r.total_days) > 0 && r.total_days != null && r.total_days !== '' ? `${r.total_days}日` : '該当なし', barHtml('diff', maiOf(r.avg_diff), peak)); // 日数が欠けても「undefined日」を出さない
const recentLead = (r) => lead('直近差枚', diffNumberHtml(maiOf(r.recent_diff)), '', barHtml('diff', maiOf(r.recent_diff), peak));
// 左に出していない方の数字を札にする
const winPill = (r) => `<span class="pill">勝率 ${rateOf(r) == null ? '該当なし' : `${rateOf(r)}%(${winUnit(r.win_days, r.total_days)})`}</span>`;
const avgPill = (r) => `<span class="pill">平均差枚 ${maiHtml(maiOf(r.avg_diff))}</span>`;
const plusPill = (r) => `<span class="pill">プラス日の平均 ${maiHtml(maiOf(r.avg_diff_positive))}</span>`;

const PATTERNS = [
  ...Array.from({ length: 10 }, (_, n) => ({ key: `d${n}`, label: `${n}の日`, text: `${n}のつく日`, title: `${n}のつく日` })),
  // 毎月何日(5日なら5日だけ)。サーバーの matches_event_day は「N日」(1〜31)をそのまま受ける(server/schema.sql:113)
  ...Array.from({ length: 31 }, (_, i) => ({ key: `m${i + 1}`, label: `${i + 1}日`, text: `${i + 1}日`, title: `${i + 1}日` })),
];
// パターン別は date.js(日付条件で探す)と同じ計算: 閉店を除く → 直近6回の日(今日より前) → rankByLast → sortTargets('avg')
// 1位の数字は condition_tops(day-avg.js)のプルダウンと同じ集まり。ここで別の1位は計算しない
async function loadPattern(pattern) {
  try {
    return await loadPatternRaw(pattern);
  } catch (error) {
    console.error('日付パターン別の読み込みに失敗', error);
    throw error;
  }
}
async function loadPatternRaw(pattern) {
  const [stores, closed] = await Promise.all([loadPrefStores(pref()), loadClosedSlugs()]);
  const now = new Date();
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const pastDates = pastPatternDates([pattern.text], base, 6);
  const targets = stores.filter((s) => !closed.has(s.slug)).map((store) => ({ store, slug: store.slug, anniv: false, next: base, patterns: [pattern.text], pastDates }));
  // 計算は rankByLast(targets) と同じ(date.js と同じ集まり)。分けて呼ぶだけで、別の順位は作らない
  // 全店いっぺんに取ると通信が詰まって止まるので、40店ずつ3組まで同時に取る。全体で40秒返らなければ失敗にする(読み込み中のまま止めない)
  const rankBatch = (targets) => rankByLast(targets); // 1組ぶん(date.js と同じ計算)
  const BATCH = 40;
  const batches = [];
  for (let i = 0; i < targets.length; i += BATCH) batches.push(targets.slice(i, i + BATCH));
  const work = (async () => {
    let next = 0;
    await Promise.all(Array.from({ length: 3 }, async () => {
      while (next < batches.length) await rankBatch(batches[next++]);
    }));
  })();
  work.catch(() => {}); // 時間切れで先に抜けたあとの失敗を未処理にしない
  let timer;
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('pattern timeout')), 40000); });
  try { await Promise.race([work, limit]); } finally { clearTimeout(timer); }
  // 回数・平均・勝率は、差枚のある日(t.recent)から出す。これを avgLead / winPill が読む
  for (const t of targets) {
    const v = (t.recent || []).map((r) => (r.avg_diff == null || r.avg_diff === '' ? NaN : Number(r.avg_diff))).filter(Number.isFinite); // 数でない日は日数に数えない(0日なら rateOf が null → 該当なし)
    t.total_days = v.length;
    t.win_days = v.filter((x) => x > 0).length;
    t.avg_diff = sortValue.avg(t);
  }
  return { rows: targets };
}

// 県で絞って取る(全県いっぺんだと時間切れになる)
const pref = () => document.getElementById('pref').value;
// 空の結果は覚えない(失敗の空配列が10分残って空白のままになるのを防ぐ)。空なら失敗扱いにして再読み込みへ回す
const loadOverall = () => {
  const key = `overall:${pref()}`;
  try { // 前に保存された空の結果が残っていたら捨てる
    const saved = JSON.parse(sessionStorage.getItem(`rank-cache:${key}`));
    if (saved && Array.isArray(saved.value) && !saved.value.length) sessionStorage.removeItem(`rank-cache:${key}`);
  } catch { /* 読めなければそのまま */ }
  return once(key, async () => {
    const rows = await fetchRanking('get_overall_ranking', { period_days: 30, target_pref: pref() }, COLUMNS);
    if (Array.isArray(rows) && !rows.length) throw new Error('empty ranking');
    return rows;
  }, { persist: true });
};

// 表示1つぶん。load() は { rows(順位順にする前), days }、order(rows) は県・市区で絞ったあとの順位、
// card(row) は店カードの { lead(左の大きい数字), figure(右の札) }。日別(daily)は renderDay で出す
// 総差枚: 店全体の差枚合計(total_diff)。無ければ 平均差枚×台数。どちらも出せない行は null(値なし)
function options_total(r) {
  if (r.total_diff != null && r.total_diff !== '' && Number.isFinite(Number(r.total_diff))) return Number(r.total_diff);
  const a = Number(r.avg_diff);
  const u = Number(r.unit_count);
  return r.avg_diff != null && r.avg_diff !== '' && Number.isFinite(a) && u > 0 ? Math.round(a * u) : null;
}

const TABS = [
  {
    key: 'overall',
    label: '直近30日',
    group: 'period',
    className: 'chips--flex',
    options: [
      { key: 'win', label: SORT_LABELS.win.tab, text: '勝率が高い順', order: byWin, lead: winLead, pills: (r) => `${plusPill(r)} ${avgPill(r)}` },
      { key: 'avg', label: SORT_LABELS.avg.tab, text: '平均差枚が高い順', order: byAvg, lead: avgLead, pills: (r) => `${rangePill()}${winPill(r)} ${plusPill(r)}` },
      // 直近差枚順: 最新日の店ごとの平均差枚(fetchDayAll の avg_diff)が高い順。値の無い店は最後
      { key: 'recent', label: '直近差枚順', text: '最新日の平均差枚が高い順', recent: true, order: byRecent, lead: recentLead, pills: (r) => `${datePill(r.recent_date)}${winPill(r)} ${avgPill(r)}` },
      // 勝率が高いのに平均Gが少ない(競争相手が少なそうな)店。順位は v2_build/hole_rank.py
      { key: 'hole', label: '穴場', hole: true },
    ],
    preferred: () => 'win',
    view: (option) => ({
      load: async () => {
        if (!option.recent) return { rows: await loadOverall() };
        // 最新日の店ごとの平均差枚を重ねる(取れない・無い店は recent_diff なしで最後)
        const [rows, latest] = await Promise.all([loadOverall(), once('latest', fetchLatestDate)]);
        // 最新日が取れない・その日の行が配列でないときは、全店「値なし」(該当なし)で最後に並べる(落とさない)
        const day = latest ? await once(`day:${latest}`, () => fetchDayAll(latest)) : [];
        const diffOf = new Map((Array.isArray(day) ? day : []).map((d) => [d.slug, d.avg_diff]));
        return { rows: rows.map((r) => ({ ...r, recent_diff: diffOf.get(r.slug), recent_date: latest })) };
      },
      order: option.order,
      title: '直近30日ランキング',
      sub: option.text, // 「直近30日」は見出しと並び替えボタン下の(直近30日)にあるので重ねない
      card: (r) => ({ lead: option.lead(r), figure: option.pills(r) }),
    }),
  },
  {
    key: 'trend',
    label: '直近7日の好調',
    group: 'period',
    view: () => ({
      load: async () => ({ rows: await once(`trend:${pref()}`, () => fetchRanking('get_recent_trend_ranking', { short_days: 7, long_days: 30, target_pref: pref() }, 'slug,avg_short,avg_long,diff'), { persist: true }) }),
      // サーバーの順に頼らず、30日比(diff)の大きい順に自分で並べる。値が無い・数でない店は最後(NaN で並びが崩れない)
      order: (rows) => {
        const n = (r) => (r.diff == null || r.diff === '' || !Number.isFinite(Number(r.diff)) ? -Infinity : Number(r.diff));
        // 30日の数字(avg_long)が無い店は外す
        return rows.filter((r) => r.avg_long != null && r.avg_long !== '' && Number.isFinite(Number(r.avg_long))).sort((a, b) => (n(a) === n(b) ? 0 : n(b) > n(a) ? 1 : -1));
      },
      title: '直近7日の好調の店',
      sub: '直近7日の平均差枚が過去30日より伸びた順',
      card: (r) => ({
        lead: lead('30日比', diffNumberHtml(maiOf(r.diff)), '直近7日', barHtml('diff', maiOf(r.diff), peak)),
        figure: `<span class="pill">7日平均 ${maiHtml(maiOf(r.avg_short))}</span> <span class="pill">30日平均 ${maiHtml(maiOf(r.avg_long))}</span>`,
      }),
    }),
  },
  {
    key: 'pattern',
    label: '日付パターン別',
    options: PATTERNS,
    preferred: () => `d${new Date().getDate() % 10}`,
    view: (pattern) => ({
      load: () => once(`pattern:${pattern.key}:${pref()}`, () => loadPattern(pattern)),
      order: (rows) => sortTargets(rows, 'avg').filter((t) => sortValue.avg(t) != null), // date.js と同じ並び。値の無い店(抜け・記録なし)は順位に入れない
      head: (rows) => `直近${Math.max(0, ...rows.map((t) => t.total_days || 0))}回平均`, // 回数は差枚のある日の数 N
      cond: pattern.text,
      title: `${pattern.title}の強い店`,
      sub: '平均差枚が高い順',
      card: (r) => ({ lead: avgLead(r), figure: winPill(r) }),
    }),
  },
  {
    key: 'day',
    label: '日別',
    group: 'period',
    className: 'chips--flex',
    options: [
      { key: 'diff', label: '差枚順', text: '差枚が高い順', value: (r) => r.avg_diff },
      { key: 'rate', label: SORT_LABELS.win.tab, text: '勝率が高い順', value: (r) => r.win_rate, optional: true },
      { key: 'g', label: '平均G順', text: '平均Gが多い順', value: (r) => r.avg_g },
      // 総差枚=店全体の差枚合計(total_diff)。無ければ 平均差枚×台数 で出す。どちらも無い行は値なし(順位を付けない)
      { key: 'total', label: '総差枚順', text: '総差枚が多い順', optional: true, value: (r) => options_total(r) },
    ],
    preferred: () => 'diff',
    daily: true,
  },
  { key: 'machine', label: '機種別', pick: '機種' },
  { key: 'series', label: 'シリーズ別', pick: 'シリーズ' },
  { key: 'week', label: '今週の周年', week: true },
];

// 「種類」の段。期間の3つ(直近30日・直近7日・日別)はどれも店全体の順位なので、まとめて「店全体」にする
const KINDS = [['all', '店全体'], ...TABS.filter((t) => !t.group).map((t) => [t.key, t.label])];
const PERIOD_KEYS = TABS.filter((t) => t.group === 'period').map((t) => t.key);

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
app.insertAdjacentHTML('beforeend', `
  <div class="tiers">
    ${tier('period', '期間', `<div class="sub-tabs sub-tabs--flex" role="tablist" data-tier="period">${TABS.filter((t) => t.group === 'period').map((t) => `<button type="button" role="tab" data-key="${t.key}">${t.label}</button>`).join('')}</div>`)}
    ${tier('kind', '種類', `<div class="sub-tabs sub-tabs--flex" role="tablist" data-tier="kind">${KINDS.map(([key, label]) => `<button type="button" role="tab" data-key="${key}">${label}</button>`).join('')}</div>`)}
    <div id="conditions"></div>
  </div>
  <label class="ward-pick"><span>市区</span><select id="ward"></select></label>
  <div id="daynav" hidden>
    <div id="daynav-main"></div>
    <div class="date-nav date-nav--two">
      <button type="button" data-move="year">1年前の同じ日</button>
      <button type="button" data-move="latest">最新の日</button>
    </div>
  </div>
  <section id="list" aria-live="polite"></section>`);
const wardSelect = document.getElementById('ward');
const conditionsBox = document.getElementById('conditions');
const dayNav = document.getElementById('daynav');
const dayNavMain = document.getElementById('daynav-main');
const todayISO = () => toISODate(new Date());
const list = document.getElementById('list');

const storeNumbers = fetchStoreNumbers();

// 特定日の本物度(店の判定。回数が少ない店は無い)。ランキングの札に添える
let realIndex = {};
const REAL_TITLE = '特定日に毎回プラスなら「本物」、そうでなければ「名ばかり」です';
// 選んだ条件(例「0のつく日」)の判定 realIndex[店番号].p[条件の表記]。無ければ空(店全体の v は使わない)
const realPill = (number, cond) => (cond && realIndex[number]?.p?.[cond] == null
  ? '<span class="real-badge real-badge--none" style="background:#9e9e9e">特定日の実績 判定なし</span>' // 行ごとに札の有無がばらつかないよう、判定が無い店も札を出す
  : realBadge(cond ? realIndex[number]?.p?.[cond] : null, '特定日の実績 '))
  .replace('<span ', `<span title="${REAL_TITLE}" `);

// 市区は③店を探す・店ページと同じ(検索辞書の市区 → 無ければ DB の ward)。辞書が読めなければ DB の ward
const loadPrefStores = (pref) => once(`stores:${pref}`, async () => {
  const [rows, numbers, index] = await Promise.all([
    once(`stores-rows:${pref}`, () => fetchStores(pref), { persist: true }), storeNumbers, loadIndex().catch(() => ({ stores: [] })),
  ]);
  const wards = new Map((index.stores || []).map((s) => [s.no, s.ward]));
  return rows.map((row) => ({ ...row, ward: wards.get(numbers[row.slug]) || row.ward || '' }));
});

function setWard(ward) {
  const url = new URL(location.href);
  if (ward) url.searchParams.set('ward', ward);
  else url.searchParams.delete('ward');
  history.replaceState(null, '', url);
}

// 市区の選択肢(店が多い順)を作り、今選んでいる市区を返す。その県に無い市区は県全体
function fillWards(pref, stores) {
  const counts = new Map();
  for (const s of stores) if (s.ward) counts.set(s.ward, (counts.get(s.ward) || 0) + 1);
  const wards = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
  const asked = new URLSearchParams(location.search).get('ward');
  const ward = counts.has(asked) ? asked : '';
  wardSelect.innerHTML = [['', `${pref}全体(${stores.length}店)`], ...wards.map(([w, n]) => [w, `${w}(${n}店)`])]
    .map(([value, text]) => `<option value="${escapeHtml(value)}">${escapeHtml(text)}</option>`).join('');
  wardSelect.value = ward;
  return ward;
}

function readHash() {
  const [tabKey, key, date] = location.hash.slice(1).split('/');
  const tab = TABS.find((t) => t.key === tabKey) || TABS[0];
  const option = tab.options?.find((o) => o.key === key) || tab.options?.find((o) => o.key === tab.preferred());
  return { tab, option, date: /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : '' };
}


let latestDate = ''; // 公開データがあるいちばん新しい日
let shownDate = ''; // 日別で選んでいる日

function syncDayNav() {
  const today = todayISO();
  const label = (iso) => { const d = parseDate(iso); return `${d.getMonth() + 1}/${d.getDate()}(${dayLabel(d).slice(-2, -1)})`; };
  const base = shownDate || today;
  dayNavMain.innerHTML = daynavHtml(label(shiftDay(base, -1)), label(shiftDay(base, 1)), shownDate);
  setDaynavState(dayNavMain, { prevDisabled: !shownDate || shownDate <= DAY_MIN, nextDisabled: !shownDate || shownDate >= today, min: DAY_MIN, max: today });
  const off = {
    year: !shownDate || yearAgo(shownDate) < DAY_MIN,
    latest: !shownDate || shownDate >= latestDate,
  };
  for (const button of dayNav.querySelectorAll('button[data-move]')) button.disabled = off[button.dataset.move];
}

// 日別の1店ぶん。並べ替えている数字を大きく、ほかの数字を札にする。値が無い店には順位を付けない
function dayCard({ row, store, rank }, option, numbers) {
  // 0G以下は未取得と同じ扱い(直近30日の札 workPills と同じ。「0G」と出さない)
  const g = row.avg_g == null || row.avg_g === '' || !Number.isFinite(Number(row.avg_g)) || Number(row.avg_g) <= 0 ? '該当なし' : `${Number(row.avg_g).toLocaleString('ja-JP')}G`;
  const diff = signedMai(row.avg_diff); // 値が無い・数でないときは signedMai が「該当なし」を返す
  const diffPill = `<span class="pill">平均差枚 ${diff}</span>`;
  const rate = row.win_rate == null || row.win_rate === '' || !Number.isFinite(Number(row.win_rate)) ? '該当なし' : `${Math.round(Number(row.win_rate) * 100)}%`;
  // 勝数・台数が数でないときは数でない文字を勝数・台数に出さず、札ごと省く
  const units = rate === '該当なし' ? ''
    : !Number.isFinite(Number(row.win_count)) || row.win_count == null || row.win_count === '' || !Number.isFinite(Number(row.unit_count)) || row.unit_count == null || row.unit_count === '' || Number(row.unit_count) <= 0 ? ' <span class="pill">(該当なし)</span>'
    : ` <span class="pill">(${row.win_count}勝/${row.unit_count}台)</span>`;
  const figure = {
    diff: () => `${diffNumberHtml(row.avg_diff)}${barHtml('diff', row.avg_diff, peak)}<span class="pill">平均G ${g}</span>`,
    g: () => `<span class="big-num"${g === '該当なし' ? ' style="font-size:16px"' : ''}>${g}</span> ${diffPill}`, // 「該当なし」は他の大きい数字(diffNumberHtml・勝率)と同じ小さめの字(375pxで折り返さない)
    total: () => `${diffNumberHtml(options_total(row))} ${diffPill}`,
    rate: () => `<span class="big-num"${rate === '該当なし' ? ' style="font-size:16px"' : ''}>${rate}</span>${units}${rate === '該当なし' ? '' : barHtml('rate', Number(row.win_rate) * 100)} ${diffPill}`,
  }[option.key]();
  // 順位が無い理由
  const none = {
    diff: '該当なし',
    g: '該当なし',
    total: '該当なし',
    rate: '該当なし',
  }[option.key];
  return storeCard({
    href: storeHref(numbers[row.slug]),
    kind: 'data',
    title: rank ? `第${rank}位` : none,
    name: store.name,
    area: store.ward,
    figure: `<div class="card__figure">${figure}</div>`,
  });
}

async function renderDay(mine, chosen, bySlug, place) {
  const latest = await once('latest', fetchLatestDate);
  if (mine !== seq) return;
  latestDate = latest;
  const askedRaw = readHash().date;
  // 「2026-1」「2026-02-30」のような日付でない値は無視して最新日(そのまま通すと「NaN/NaN」の見出しになる)
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(String(askedRaw ?? '')) && toISODate(parseDate(askedRaw)) === askedRaw ? askedRaw : '';
  shownDate = !asked ? latest : asked > todayISO() ? todayISO() : (asked < DAY_MIN ? DAY_MIN : asked);
  syncDayNav();
  if (!shownDate) { // 最新日が取れない(空)とき、空の日付で取りに行かず「データがありません」(見出しが「/」だけになるのを防ぐ)
    list.innerHTML = `<p class="state">${escapeHtml(place)}の日別データがありません</p>`;
    return;
  }
  const date = shownDate;
  const [rows, totals, wins, numbers] = await Promise.all([
    once(`day:${date}`, () => fetchDayAll(date)),
    once(`total:${date}`, () => fetchDayTotals(date)),
    once(`win:${date}`, () => fetchDayWins(date)),
    storeNumbers,
  ]);
  if (mine !== seq) return;

  const arr = (v) => (Array.isArray(v) ? v : []); // 取得結果が配列でないときも落とさず「データなし」の扱いにする
  const total = new Map(arr(totals).map((r) => [r.slug, r.total_diff]));
  const win = new Map(arr(wins).filter((r) => r.unit_count > 0).map((r) => [r.slug, r]));
  const items = arr(rows).filter((r) => bySlug.has(r.slug)).map((r) => {
    const w = win.get(r.slug);
    const row = {
      ...r,
      total_diff: total.get(r.slug) ?? null,
      win_rate: w && w.win_count != null && w.win_count !== '' && Number.isFinite(Number(w.win_count)) && Number(w.unit_count) > 0 ? Number(w.win_count) / Number(w.unit_count) : null, // 勝ち台数が欠けたとき「0%」にせず「該当なし」(昨日タブ latestday.js と同じ)
      win_count: w?.win_count,
      unit_count: w?.unit_count,
    };
    return { row, store: bySlug.get(r.slug) };
  });
  // この日・この地域に値が無い並び順は押せない。選ばれていたら既定の差枚順で出す(URLの選択は残す)
  const { options } = TABS.find((t) => t.daily);
  // 数でない値(NaN・文字)は「値なし」として扱う。並べ替えが NaN で崩れない
  const numOf = (o, row) => { const v = o.value(row); return v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v); };
  const usable = (o) => !o.optional || items.some((item) => numOf(o, item.row) != null);
  const option = usable(chosen) ? chosen : options[0];
  for (const o of options) {
    const button = conditionsBox.querySelector(`button[data-key=${o.key}]`);
    button.disabled = !usable(o);
    button.setAttribute('aria-pressed', String(o === option));
  }
  const title = `${date.slice(0, 4)}/${dayLabel(parseDate(date))}の日別ランキング`;
  if (!items.length) {
    list.innerHTML = `<h2 class="list-title">${title}</h2><p class="state">${escapeHtml(place)}のこの日のデータがありません</p>`;
    return;
  }
  // 値がある店を大きい順に。値が無い店(平均差枚ならマイナスの日)は後ろ。同じ値は店名順
  const value = (item) => numOf(option, item.row) ?? -Number.MAX_VALUE;
  peak = barPeak(items.map((item) => item.row.avg_diff));
  items.sort((a, b) => value(b) - value(a) || a.store.name.localeCompare(b.store.name, 'ja'));
  items.forEach((item, i) => { item.rank = numOf(option, item.row) == null ? 0 : i + 1; });
  list.innerHTML = `<h2 class="list-title">${title}</h2>
    <p class="list-sub">${escapeHtml(place)}・${items.length}店・${option.text}</p>`;
  moreList(list, items, (item) => dayCard(item, option, numbers));
}

// 機種別・シリーズ別の表示は machine-rank.js(機種ページ k/ と共通)
// 機種・シリーズの選択肢(あいうえお順=localeCompare 'ja' は machine-rank.js の filterMachineNames)。入力欄で絞り込み: 入力した語がすべて含まれるものだけ。選択中のものは常に残す
let pickOptions = [];
let pickName = '';
const pickOptionsHtml = (text) => filterMachineNames(pickOptions, text, pickName)
  .map((n) => `<option value="${escapeHtml(n)}"${n === pickName ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('');

async function renderPick(mine, tab) {
  const prefNo = prefSelect.selectedIndex;
  const pref = prefSelect.value;
  const [data, stores, numbers, index] = await Promise.all([loadRank(prefNo), loadPrefStores(pref), storeNumbers, loadIndex()]);
  if (mine !== seq) return;
  const head = tab.key === 'series' ? 's:' : 'm:';
  // 選択肢は順位に入る店が多い順
  const items = data?.items || {}; // 順位ファイルに items が無くても落とさない
  const countOf = (k) => (Number.isFinite(Number(items[k]?.[0])) ? Number(items[k][0]) : 0); // 件数が数でないとき並びが崩れない
  const names = Object.keys(items).filter((k) => k.startsWith(head))
    .sort((a, b) => countOf(b) - countOf(a)).map((k) => k.slice(2));
  let asked = '';
  try {
    asked = decodeURIComponent(location.hash.split('/')[1] || '');
  } catch { /* 壊れたURLは先頭を出す */ }
  const known = (tab.key === 'series' ? index.series : index.machines) || []; // 辞書に項目が無くても落とさない
  const name = known.some((k) => k.name === asked) ? asked : names[0] || '';
  pickOptions = (name && !names.includes(name) ? [name, ...names] : names); // 並びは filterMachineNames(machine-rank.js)の1か所だけで決める
  pickName = name;
  conditionsBox.innerHTML = pickOptions.length
    ? tier('cond', tab.pick, `${kishuFilterHtml(tab.pick)}
      <label class="ward-pick"><span>${tab.pick}</span><select id="pick">${pickOptionsHtml('')}</select></label>`)
    : '';
  const bySlug = new Map(stores.map((s) => [s.slug, s]));
  const byNumber = new Map(Object.entries(numbers).map(([slug, no]) => [no, bySlug.get(slug)]));
  // 無料は上位5店まで(MACHINE_FREE)。公開ファイルが古くて6店目以降が入っていても、画面には出さない(会員は renderRankList が全順位を取る)
  const entry = items[head + name];
  const freeData = entry && Array.isArray(entry[1]) && entry[1].length > MACHINE_FREE // entry[1] が配列でないとき .length で落とさない(renderRankList 側が空扱いにする)
    ? { ...data, items: { ...data.items, [head + name]: [entry[0], entry[1].slice(0, MACHINE_FREE)] } }
    : data;
  const shown = await renderRankList(list, {
    data: freeData, prefNo, pref, key: head + name, name, current: () => mine === seq, pages: await loadPages(), showPageLink: true,
    storeOf: (no) => ({
      name: byNumber.get(no)?.name || (index.stores || []).find((s) => s.no === no)?.name || '',
      ward: byNumber.get(no)?.ward || '',
    }),
  });
  if (!shown && mine === seq) {
    list.innerHTML = `<p class="state">${escapeHtml(pref)}の${escapeHtml(name || tab.pick)}で順位に出せる店はありません</p>`;
  }
}

// 県ごとの順位ファイル(プラス台の割合・穴場)。公開ファイルは県の上位3店だけ、全順位は会員の置き場(v2_build/plus_rank.py・hole_rank.py)
// plus の形は [店番号, 割合%, プラス台, 延べ台数, 日数]、hole の形は [店番号, 勝率%, 勝ち日, 日数, 平均G]
const loadPrefRank = (dir, prefNo) => once(`${dir}:${prefNo}`, async () => {
  const url = new URL(`../../rank/${dir}/${prefNo}.json`, import.meta.url);
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn('ranking fetch failed', String(url), res.status);
      return {};
    }
    return await res.json();
  } catch (e) {
    console.warn('ranking fetch failed', String(url), e && e.message);
    return {};
  }
});

const RANK_FILES = {
  plus: {
    fetchFull: fetchMemberPlus,
    title: '直近30日 プラス台の割合ランキング',
    sub: '直近30日・プラス台の割合が高い順',
    lead: ([, rate, plus, units]) => (Number.isFinite(rate) && Number.isFinite(plus) && Number.isFinite(units) && units > 0
      ? lead('プラス台', `<span class="big-num">${Math.round(rate)}%</span>`, `${plus.toLocaleString('ja-JP')}/${units.toLocaleString('ja-JP')}台`, barHtml('rate', rate))
      : lead('プラス台', '<span class="big-num" style="font-size:16px">該当なし</span>', '該当なし')),
    pills: ([, , , , days]) => `<span class="pill">${Number.isFinite(days) && days > 0 ? `${days}日分` : '該当なし'}</span>`,
  },
  hole: {
    fetchFull: fetchMemberHole,
    title: '穴場の店ランキング',
    sub: '直近30日・勝率が高く平均Gが少ない順',
    lead: ([, rate, wins, days]) => {
      const ok = Number.isFinite(rate) && Number.isFinite(days) && days > 0; // 率と日数がそろうときだけ数字と目盛りを出す
      return lead('勝率',
        ok ? `<span class="big-num">${Math.round(rate)}%</span>` : '<span class="big-num" style="font-size:16px">該当なし</span>',
        winUnit(wins, days), // 勝数/日数欄は値なし・日数0のとき winUnit の「該当なし」を使う
        ok ? barHtml('rate', rate) : '');
    },
    pills: ([, , , , g]) => `<span class="pill">平均G ${Number.isFinite(g) ? `${g.toLocaleString('ja-JP')}G` : '該当なし'}</span>`,
  },
};

async function renderPrefRank(mine, kind, bySlug, place) {
  const spec = RANK_FILES[kind];
  const prefNo = prefSelect.selectedIndex;
  const [data, numbers, full] = await Promise.all([
    loadPrefRank(kind, prefNo), storeNumbers, member ? once(`member-${kind}:${prefNo}`, () => spec.fetchFull(prefNo)) : null,
  ]);
  if (mine !== seq) return;
  const bySlugNumber = new Map([...bySlug.values()].map((s) => [numbers[s.slug], s]));
  const ownRaw = full?.rows || data.top || []; // 公開ファイルに top が無くても落とさない
  const own = Array.isArray(ownRaw) ? ownRaw.filter(Array.isArray) : []; // 配列でない・行が配列でないときも落とさない
  const rows = own.filter((r) => bySlugNumber.has(r[0]));
  const sub = `${place}・${spec.sub}`;
  if (!rows.length && !(full || data.count > (data.top || []).length)) {
    list.innerHTML = `<p class="state">${escapeHtml(place)}の順位に出せる店はありません</p>`;
    return;
  }
  const card = (r, i) => {
    const no = r[0];
    const s = bySlugNumber.get(no);
    return storeCard({
      href: storeHref(no),
      kind: 'data',
      title: `第${i + 1}位`,
      name: s.name,
      area: s.ward,
      lead: spec.lead(r),
      figure: `<div class="card__figure">${spec.pills(r)}</div>`,
      extra: i < FREE_TOP ? top3Slot(no) : '',
    });
  };
  if (full) {
    list.innerHTML = `<h2 class="list-title">${spec.title}</h2><p class="list-sub">${escapeHtml(sub)}</p>`;
    if (rows.length) moreList(list, rows.map((r, i) => [r, i]), ([r, i]) => card(r, i));
    else list.insertAdjacentHTML('beforeend', `<p class="state">${escapeHtml(place)}の順位に出せる店はありません</p>`);
    fillTop3(list, () => mine === seq);
    return;
  }
  // 無料: 県全体の上位3店。市区で絞ると順位が変わるので、その市区の分は出さず有料の枠だけ
  const free = place === prefSelect.value ? rows : [];
  list.innerHTML = `<h2 class="list-title">${spec.title}${free.length ? ` TOP${free.length}` : ''}</h2><p class="list-sub">${escapeHtml(sub)}</p>${
    free.length ? `<div class="card-grid">${free.map(card).join('')}</div>` : ''}${paywallBox('', free.length ? '4位以下は有料限定' : '市区ごとの順位は有料限定')}`;
  fillTop3(list, () => mine === seq);
}

let seq = 0;
let lastPeriod = 'overall';
const MAX_RETRY = 1; // 自動やり直しの最大回数(待ちは3秒。長く「読み込み中」のまま見せない)
let retryCount = 0; // 自動やり直しした回数(タブ切替・hashchange・県変更・ボタンで0に戻す)
let retryTimer = 0;
async function render(isAuto = false) {
  clearTimeout(retryTimer);
  if (isAuto !== true) retryCount = 0; // イベントから渡される引数は無視する
  const mine = ++seq; // 後から呼んだ分が勝つ
  realIndex = await fetchRealIndex().catch(() => ({})); // 失敗しても画面は止めない
  if (mine !== seq) return;
  const pref = prefSelect.value;
  const { tab, option } = readHash();
  const dayAvg = tab.key === 'pattern' ? await loadDayAvg(pref).catch(() => ({})) : {}; // 失敗しても日付の選択肢は出す
  if (mine !== seq) return;
  const inPeriod = PERIOD_KEYS.includes(tab.key);
  if (inPeriod) lastPeriod = tab.key;
  for (const button of app.querySelectorAll('.sub-tabs button')) {
    const selected = button.closest('[data-tier]').dataset.tier === 'period' ? tab.key : (inPeriod ? 'all' : tab.key);
    button.setAttribute('aria-selected', String(button.dataset.key === selected));
  }
  // 並び順の段(パターン別だけは選ぶものが日付なので「日付」の段)
  conditionsBox.innerHTML = tab.options
    ? tier(tab.key === 'pattern' ? 'cond' : 'sort', tab.key === 'pattern' ? '日付' : '並び',
      tab.key === 'pattern'
        ? `<select id="pattern-select" class="pattern-select" aria-label="日付のパターン"><optgroup label="Nのつく日">${tab.options.filter((o) => !o.key.startsWith('m')).map((o) => `<option value="${o.key}"${o === option ? ' selected' : ''}>${optionLabel(o.text, dayAvg[o.key])}</option>`).join('')}</optgroup><optgroup label="毎月何日">${tab.options.filter((o) => o.key.startsWith('m')).map((o) => `<option value="${o.key}"${o === option ? ' selected' : ''}>${optionLabel(o.text, dayAvg[o.key])}</option>`).join('')}</optgroup></select>`
        : `<div class="chips ${tab.className || ''}">${tab.options.map((o) => `<button type="button" data-key="${o.key}" aria-pressed="${o === option}">${o.label}${tab.key === 'overall' && !o.hole ? '<small class="sort-count"></small>' : ''}</button>`).join('')}</div>`)
    : '';
  if (tab.key === 'overall') sortBtnCount(conditionsBox, { win: FREE_DAYS, avg: FREE_DAYS, recent: 1 }, '日'); // 勝率順・平均差枚順は直近30日、直近差枚順は最新日1日
  dayNav.hidden = !tab.daily;
  list.innerHTML = '<p class="state">読み込み中…</p>';
  wardSelect.parentElement.hidden = Boolean(tab.pick || tab.week); // 機種別・シリーズ別・今週の周年は県ごと
  try {
    if (tab.week) {
      const box = document.createElement('div');
      list.replaceChildren(box);
      await weekList(box)(pref, new Date());
      return;
    }
    if (tab.pick) {
      await renderPick(mine, tab);
      return;
    }
    if (option?.plus || option?.hole) {
      const stores = await loadPrefStores(pref);
      if (mine !== seq) return;
      const ward = fillWards(pref, stores);
      await renderPrefRank(mine, option.plus ? 'plus' : 'hole', new Map(stores.filter((s) => !ward || s.ward === ward).map((s) => [s.slug, s])), ward ? `${pref} ${ward}` : pref);
      return;
    }
    // 集計の読み込みは店一覧と同時に始める(店一覧を待ってから始めると、その分だけ遅れる)
    const view = tab.daily ? null : tab.view(option);
    if (view && !member && view.days > FREE_DAYS) {
      list.innerHTML = `<h2 class="list-title">${view.title}</h2><p class="list-sub">${escapeHtml(view.sub)}</p>${
        paywallBox(mask('第1位 ███ 勝率 ██% 平均差枚 ████枚<br>第2位 ███ 勝率 ██% 平均差枚 ████枚<br>第3位 ███ 勝率 ██% 平均差枚 ████枚'), `過去${view.days}日の集計は有料限定`)}`;
      return;
    }
    const loading = view?.load();
    loading?.catch(() => {}); // 店一覧の失敗で先に抜けても未処理エラーにしない(失敗は下の await で拾う)
    // 市区の選択は集計より先に出す(集計が時間切れでも選び直せる)
    const stores = await loadPrefStores(pref);
    if (mine !== seq) return;
    const ward = fillWards(pref, stores);
    const place = ward ? `${pref} ${ward}` : pref;
    const bySlug = new Map(stores.filter((s) => !ward || s.ward === ward).map((s) => [s.slug, s]));
    if (tab.daily) {
      await renderDay(mine, option, bySlug, place);
      return;
    }

    const data = await loading;
    if (mine !== seq) return;
    const rows = view.order(data.rows.filter((r) => bySlug.has(r.slug)));
    if (!rows.length) {
      list.innerHTML = `<p class="state">${escapeHtml(place)}の順位に出せる店はありません</p>`;
      return;
    }
    if (tab.key === 'pattern') { // プルダウンの「1位 ○枚」を、この一覧(絞り込み前)の1位と同じ数字にそろえる
      const top = view.order(data.rows)[0];
      const topAvg = top ? Math.round(sortValue.avg(top)) : NaN;
      const opt = document.querySelector(`#pattern-select option[value="${option.key}"]`);
      if (opt && Number.isFinite(topAvg)) opt.textContent = `${option.text}(1位 ${topAvg > 0 ? '+' : topAvg < 0 ? '-' : ''}${Math.abs(topAvg).toLocaleString('ja-JP')}枚)`;
    }
    peak = barPeak(rows.map((r) => (r.recent_date ? r.recent_diff : r.avg_diff !== undefined ? r.avg_diff : r.diff)));
    const numbers = await storeNumbers;
    // 稼働(直近30日の平均G)と台数(置いている機種の台数の合計)を札に添える。無料は3位までなので3店ぶんだけ取る
    const shownRows = member ? rows : rows.slice(0, FREE_TOP);
    const [avgG, index] = await Promise.all([
      once(`avgg:${shownRows.length}:${shownRows.map((r) => r.slug).join(',')}`, /* 先頭・末尾・件数が同じ別の一覧と取り違えない */ () => fetchAvgG(shownRows.map((r) => r.slug), shiftDay(toISODate(new Date()), -30))).catch(() => new Map()),
      loadIndex().catch(() => ({ stores: [] })),
    ]);
    if (mine !== seq) return;
    const unitsOf = new Map((index.stores || []).map((s) => [s.no, (Array.isArray(s.units) ? s.units : []).reduce((sum, v, k) => (k % 2 && Number.isFinite(Number(v)) ? sum + Number(v) : sum), 0)]));
    const workPills = (slug) => {
      const g = avgG.get(slug);
      const units = unitsOf.get(numbers[slug]);
      return `${realPill(numbers[slug], view.cond)}${Number.isFinite(Number(g)) && Number(g) > 0 ? ` <span class="pill">平均G ${Number(g).toLocaleString('ja-JP')}G</span>` : ''}${Number.isFinite(Number(units)) && Number(units) > 0 ? ` <span class="pill">${Number(units).toLocaleString('ja-JP')}台</span>` : ''}`;
    };

    const card = (r, i) => {
      const { lead: leadHtml, figure: baseFigure } = view.card(r);
      const figure = baseFigure + workPills(r.slug);
      return storeCard({
        href: storeHref(numbers[r.slug]),
        kind: 'data',
        title: `第${i + 1}位`,
        name: bySlug.get(r.slug).name,
        area: bySlug.get(r.slug).ward,
        lead: leadHtml,
        figure: `<div class="card__figure">${figure}</div>`,
        extra: i < FREE_TOP && tab.key !== 'overall' ? top3Slot(numbers[r.slug]) : '', // 直近30日(勝率順・平均差枚順)は黄色枠を出さない
      });
    };
    const sub = [place, view.head ? view.head(rows) : data.days && `過去${data.days}日`, view.sub].filter(Boolean).join('・');
    const shown = member ? rows : rows.slice(0, FREE_TOP);
    list.innerHTML = `<h2 class="list-title">${view.title}${member ? '' : ` TOP${shown.length}`}</h2>
      <p class="list-sub">${escapeHtml(sub)}</p>`;
    if (member) {
      moreList(list, rows.map((r, i) => [r, i]), ([r, i]) => card(r, i));
    } else {
      list.insertAdjacentHTML('beforeend', `<div class="card-grid">${shown.map(card).join('')}</div>${
        rows.length > shown.length ? paywallBox('', '4位以下は有料限定') : ''}`);
    }
    fillTop3(list, () => mine === seq);
  } catch (error) {
    console.error(error);
    if (mine !== seq) return;
    if (retryCount < MAX_RETRY) { // 3秒・6秒・9秒と延ばして自動でやり直す(その間は「読み込み中…」のまま)
      retryCount += 1;
      list.innerHTML = '<p class="state">読み込み中…</p>';
      retryTimer = setTimeout(() => render(true), 3000 * retryCount);
      return;
    }
    if (tab?.key === 'pattern') { // 日付パターン別の失敗は、読み込み中のまま止めず理由を出す
      list.innerHTML = '<p class="state">日付パターン別の読み込みに失敗しました。時間をおいて、もう一度開いてください。</p><p><button type="button" class="btn" id="pattern-retry">もう一度読み込む</button></p>';
      document.getElementById('pattern-retry')?.addEventListener('click', () => render());
      return;
    }
    showLoadError(list, () => render());
  }
}

function go(hash) {
  history.replaceState(null, '', `#${hash}`);
  render();
}

for (const tabs of app.querySelectorAll('.sub-tabs')) {
  tabs.addEventListener('click', (event) => {
    const key = event.target.closest('button')?.dataset.key;
    const to = key === 'all' ? lastPeriod : key; // 「店全体」は最後に見ていた期間へ
    if (to && to !== readHash().tab.key) go(to);
  });
}
conditionsBox.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.getAttribute('aria-pressed') === 'true') return;
  const { tab, date } = readHash();
  go([tab.key, button.dataset.key, date].filter(Boolean).join('/'));
});
// 機種名の絞り込み入力(input)
conditionsBox.addEventListener('input', (event) => {
  if (event.target.id !== 'pick-filter') return;
  const select = conditionsBox.querySelector('#pick');
  select.innerHTML = pickOptionsHtml(event.target.value);
  const shown = select.options.length;
  select.size = shown > 1 && event.target.value.trim() ? Math.min(shown, 6) : 0; // 絞ったときは候補を開いたまま見せる
});
conditionsBox.addEventListener('keydown', (event) => {
  if (event.target.id === 'pick-filter' && event.key === 'Enter') event.target.blur();
});
conditionsBox.addEventListener('change', (event) => {
  if (event.target.id === 'pattern-select') go(`pattern/${event.target.value}`);
  if (event.target.id === 'pick') go(`${readHash().tab.key}/${encodeURIComponent(event.target.value)}`);
});
const goDate = (date) => go(`day/${readHash().option.key}/${date}`);
dayNav.addEventListener('click', (event) => {
  const act = daynavAction(event);
  if (act?.step) { goDate(shiftDay(shownDate, act.step)); return; }
  const move = event.target.closest('button')?.dataset.move;
  if (!move) return;
  goDate({ year: () => yearAgo(shownDate), latest: () => latestDate }[move]());
});
dayNav.addEventListener('change', (event) => {
  const act = daynavAction(event);
  if (act?.date) goDate(act.date);
  else syncDayNav();
});
wardSelect.addEventListener('change', () => {
  setWard(wardSelect.value);
  render();
});
window.addEventListener('hashchange', render);
document.addEventListener('prefchange', () => {
  setWard('');
  wardSelect.innerHTML = '';
  render();
});
render();
