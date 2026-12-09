// ④ ランキング: 直近30日(旧「総合」。画面では総合と呼ばない) / 直近7日の好調(直近7日と過去30日の差) / パターン別 / 日別(1日ぶんの全店) / 機種別 / シリーズ別
// 選んだ表示は #overall/win ・#trend ・#pattern/d7 ・#day/diff/2026-12-06 の形でURLに残し、市区は ?ward= に残す
// (店ページから戻っても同じ画面)
// 直近30日・直近7日の好調・パターン別: 無料は3位まで、4位以下は有料(会員は10店ずつ「もっと見る」)。
// カードの左に大きく出すのは並び順の根拠の数字(勝率順なら勝率、平均差枚順なら平均差枚、好調なら30日比)。日別は全店
import { fetchDayAll, fetchDayTotals, fetchDayWins, fetchLatestDate, fetchMemberRank, fetchMemberTop3, fetchRanking, fetchStoreNumbers, fetchStores, fetchTop3Stores } from '../api.js';
import { member } from '../auth.js';
import { mask, paywallBox } from '../paywall.js';
import { diffNumberHtml, maiHtml, moreList, storeCard } from '../components.js';
import { weekList } from '../daylist.js';
import { dayLabel, escapeHtml, signedMai, toISODate } from '../format.js';
import { enoughDays, winScore } from '../rank.js';
import { byKana, fold, loadIndex, tokensOf } from '../search.js';

const V2_URL = new URL('../../../', import.meta.url);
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

const byWin = (rows) => enoughDays(rows).sort((a, b) => winScore(b) - winScore(a));

// 成功した読み込みだけを覚える(県を切り替えても集計は読み直さない)
const cache = new Map();
function once(key, load, { persist = false } = {}) {
  if (!cache.has(key)) {
    const run = persist ? () => remembered(key, load) : load;
    cache.set(key, run().catch((error) => {
      cache.delete(key);
      throw error;
    }));
  }
  return cache.get(key);
}

// 公開の集計(未ログインでも同じ応答が返るもの)だけ、このタブの中に10分覚える。
// 店ページから戻る・再読み込みでも通信を待たずに出す。保存できなくても(容量・プライベート表示)そのまま読み直す
const KEEP_MS = 10 * 60 * 1000;
async function remembered(key, load) {
  const name = `rank-cache:${key}`;
  try {
    const saved = JSON.parse(sessionStorage.getItem(name));
    if (saved && Date.now() - saved.at < KEEP_MS) return saved.value;
  } catch { /* 読めなければ読み直す */ }
  const value = await load();
  try {
    sessionStorage.setItem(name, JSON.stringify({ at: Date.now(), value }));
  } catch { /* 保存できなくてよい */ }
  return value;
}

const FREE_TOP = 3; // 無料で見せる順位
const COLUMNS = 'slug,avg_diff,avg_diff_positive,total_days,win_days';
const maiOf = (v) => (v == null ? null : Math.round(Number(v)));
const rateOf = (r) => (r.total_days ? Math.round((100 * r.win_days) / r.total_days) : null);
const lead = (label, big, sub) => `<span class="lead-label">${label}</span>${big}${sub ? `<span class="lead-sub">${sub}</span>` : ''}`;
const winLead = (r) => lead('勝率', `<span class="big-num">${rateOf(r) ?? '-'}%</span>`, `${r.win_days}/${r.total_days}日`);
const avgLead = (r) => lead('平均差枚', diffNumberHtml(maiOf(r.avg_diff)), `${r.total_days}日`);
// 左に出していない方の数字を札にする
const winPill = (r) => `<span class="pill">勝率 ${rateOf(r) ?? '-'}%(${r.win_days}/${r.total_days}日)</span>`;
const avgPill = (r) => `<span class="pill">平均差枚 ${maiHtml(maiOf(r.avg_diff))}</span>`;
const plusPill = (r) => `<span class="pill">プラス日の平均 ${maiHtml(maiOf(r.avg_diff_positive))}</span>`;

const PATTERNS = [
  ...Array.from({ length: 10 }, (_, n) => ({ key: `d${n}`, label: `${n}の日`, text: `${n}のつく日`, title: `${n}のつく日` })),
  { key: 'zoro', label: 'ゾロ目', text: '月と日がゾロ目の日', title: 'ゾロ目の日' },
  { key: 'm11', label: '11日', text: '11日', title: '11日' },
  { key: 'm22', label: '22日', text: '22日', title: '22日' },
];

// パターン別は90日が時間切れになることがあるので、返らなければ30日で出す
async function loadPattern(text) {
  const load = async (days) => ({
    days,
    rows: await fetchRanking('get_pattern_top3', { patterns: `{"${text}"}`, period_days: days, top_n: 5000, target_pref: pref() }, COLUMNS),
  });
  try {
    return await load(90);
  } catch (error) {
    console.warn(error);
    return load(30);
  }
}

// 県で絞って取る(全県いっぺんだと時間切れになる)
const pref = () => document.getElementById('pref').value;
const loadOverall = () => once(`overall:${pref()}`, () => fetchRanking('get_overall_ranking', { period_days: 30, target_pref: pref() }, COLUMNS), { persist: true });

// 表示1つぶん。load() は { rows(順位順にする前), days }、order(rows) は県・市区で絞ったあとの順位、
// card(row) は店カードの { lead(左の大きい数字), figure(右の札) }。日別(daily)は renderDay で出す
const TABS = [
  {
    key: 'overall',
    label: '直近30日',
    className: 'chips--two',
    options: [
      { key: 'win', label: '勝率順', text: '勝率が高い順(日数が少ない店は下げる)', order: byWin, lead: winLead, pills: (r) => `${plusPill(r)} ${avgPill(r)}` },
      // 関数が返す順が平均差枚の高い順
      { key: 'avg', label: '平均差枚順', text: '平均差枚が高い順(日数が少ない店は除く)', order: enoughDays, lead: avgLead, pills: (r) => `${winPill(r)} ${plusPill(r)}` },
    ],
    preferred: () => 'win',
    view: (option) => ({
      load: async () => ({ rows: await loadOverall() }),
      order: option.order,
      title: '直近30日ランキング',
      sub: `直近30日・${option.text}`,
      card: (r) => ({ lead: option.lead(r), figure: option.pills(r) }),
    }),
  },
  {
    key: 'trend',
    label: '直近7日の好調',
    view: () => ({
      load: async () => ({ rows: await once(`trend:${pref()}`, () => fetchRanking('get_recent_trend_ranking', { short_days: 7, long_days: 30, target_pref: pref() }, 'slug,avg_short,avg_long,diff'), { persist: true }) }),
      order: (rows) => rows,
      title: '直近7日の好調の店',
      sub: '直近7日の平均差枚が過去30日より伸びた順',
      card: (r) => ({
        lead: lead('30日比', diffNumberHtml(maiOf(r.diff)), '直近7日'),
        figure: `<span class="pill">7日平均 ${maiHtml(maiOf(r.avg_short))}</span> <span class="pill">30日平均 ${maiHtml(maiOf(r.avg_long))}</span>`,
      }),
    }),
  },
  {
    key: 'pattern',
    label: 'パターン別',
    options: PATTERNS,
    preferred: () => `d${new Date().getDate() % 10}`,
    view: (pattern) => ({
      load: () => once(`${pattern.key}:${pref()}`, () => loadPattern(pattern.text), { persist: true }),
      order: byWin,
      title: `${pattern.title}の強い店`,
      sub: '日付のパターン別(Nのつく日・ゾロ目など)・勝率が高い順(日数が少ない店は下げる)',
      card: (r) => ({ lead: winLead(r), figure: `${plusPill(r)} ${avgPill(r)}` }),
    }),
  },
  {
    key: 'day',
    label: '日別',
    className: 'chips--two',
    options: [
      { key: 'diff', label: '平均差枚順', text: '平均差枚が高い順', value: (r) => r.avg_diff },
      { key: 'g', label: '平均G順', text: '平均Gが多い順', value: (r) => r.avg_g },
      { key: 'total', label: '総差枚順', text: '総差枚が多い順', value: (r) => r.total_diff, optional: true },
      { key: 'rate', label: '勝率順', text: '勝率が高い順', value: (r) => r.win_rate, optional: true },
    ],
    preferred: () => 'diff',
    daily: true,
  },
  { key: 'machine', label: '機種別', pick: '機種' },
  { key: 'series', label: 'シリーズ別', pick: 'シリーズ' },
  { key: 'week', label: '今週の周年(画像でシェア)', week: true },
];

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
app.insertAdjacentHTML('beforeend', `
  <div class="sub-tabs sub-tabs--three" role="tablist">${TABS.map((t) => `<button type="button" role="tab" data-key="${t.key}">${t.label}</button>`).join('')}</div>
  <label class="ward-pick"><span>市区</span><select id="ward"></select></label>
  <div id="conditions"></div>
  <div id="daynav" hidden>
    <div class="date-nav">
      <button type="button" data-move="prev">← 前日</button>
      <input type="date" id="date" min="${DAY_MIN}" aria-label="日付">
      <button type="button" data-move="next">翌日 →</button>
    </div>
    <div class="date-nav date-nav--two">
      <button type="button" data-move="year">1年前の同じ日</button>
      <button type="button" data-move="latest">最新の日</button>
    </div>
  </div>
  <section id="list" aria-live="polite"></section>`);
const wardSelect = document.getElementById('ward');
const conditionsBox = document.getElementById('conditions');
const dayNav = document.getElementById('daynav');
const dateInput = document.getElementById('date');
const list = document.getElementById('list');

const storeNumbers = fetchStoreNumbers();

// 市区は③店を探す・店ページと同じ(検索辞書の市区 → 無ければ DB の ward)。辞書が読めなければ DB の ward
const loadPrefStores = (pref) => once(`stores:${pref}`, async () => {
  const [rows, numbers, index] = await Promise.all([
    once(`stores-rows:${pref}`, () => fetchStores(pref), { persist: true }), storeNumbers, loadIndex().catch(() => ({ stores: [] })),
  ]);
  const wards = new Map(index.stores.map((s) => [s.no, s.ward]));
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

const storeHref = (number) => (number ? new URL(`s/${number}/`, V2_URL).href : '');

let latestDate = ''; // 公開データがあるいちばん新しい日
let shownDate = ''; // 日別で選んでいる日

function syncDayNav() {
  dateInput.max = latestDate;
  dateInput.value = shownDate;
  const off = {
    prev: !shownDate || shownDate <= DAY_MIN,
    next: !shownDate || shownDate >= latestDate,
    year: !shownDate || yearAgo(shownDate) < DAY_MIN,
    latest: !shownDate || shownDate >= latestDate,
  };
  for (const button of dayNav.querySelectorAll('button')) button.disabled = off[button.dataset.move];
}

// 日別の1店ぶん。並べ替えている数字を大きく、ほかの数字を札にする。値が無い店には順位を付けない
function dayCard({ row, store, rank }, option, numbers) {
  const g = row.avg_g == null ? '-' : `${row.avg_g.toLocaleString('ja-JP')}G`;
  const diff = row.avg_diff == null ? '-' : signedMai(row.avg_diff);
  const diffPill = `<span class="pill">平均差枚 ${diff}</span>`;
  const rate = row.win_rate == null ? '-' : `${Math.round(row.win_rate * 100)}%`;
  const units = row.win_rate == null ? '' : ` <span class="pill">${row.win_count}/${row.unit_count}台</span>`;
  const figure = {
    diff: () => `${diffNumberHtml(row.avg_diff)} <span class="pill">平均G ${g}</span>`,
    g: () => `<span class="big-num">${g}</span> ${diffPill}`,
    total: () => `${diffNumberHtml(row.total_diff)} ${diffPill}`,
    rate: () => `<span class="big-num">${rate}</span>${units} ${diffPill}`,
  }[option.key]();
  // 順位が無い理由
  const none = {
    diff: '差枚の記録なし',
    g: '平均Gの記録なし',
    total: '総差枚の記録なし',
    rate: '勝率の記録なし',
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
  const asked = readHash().date;
  shownDate = !asked || asked > latest ? latest : (asked < DAY_MIN ? DAY_MIN : asked);
  syncDayNav();
  const date = shownDate;
  const [rows, totals, wins, numbers] = await Promise.all([
    once(`day:${date}`, () => fetchDayAll(date)),
    once(`total:${date}`, () => fetchDayTotals(date)),
    once(`win:${date}`, () => fetchDayWins(date)),
    storeNumbers,
  ]);
  if (mine !== seq) return;

  const total = new Map(totals.map((r) => [r.slug, r.total_diff]));
  const win = new Map(wins.filter((r) => r.unit_count > 0).map((r) => [r.slug, r]));
  const items = rows.filter((r) => bySlug.has(r.slug)).map((r) => {
    const w = win.get(r.slug);
    const row = {
      ...r,
      total_diff: total.get(r.slug) ?? null,
      win_rate: w ? w.win_count / w.unit_count : null,
      win_count: w?.win_count,
      unit_count: w?.unit_count,
    };
    return { row, store: bySlug.get(r.slug) };
  });
  // この日・この地域に値が無い並び順は押せない。選ばれていたら平均差枚順で出す(URLの選択は残す)
  const { options } = TABS.find((t) => t.daily);
  const usable = (o) => !o.optional || items.some((item) => o.value(item.row) != null);
  const option = usable(chosen) ? chosen : options[0];
  for (const o of options) {
    const button = conditionsBox.querySelector(`button[data-key=${o.key}]`);
    button.disabled = !usable(o);
    button.setAttribute('aria-pressed', String(o === option));
  }
  const title = `${date.slice(0, 4)}/${dayLabel(parseDate(date))}の日別ランキング`;
  if (!items.length) {
    list.innerHTML = `<h2 class="list-title">${title}</h2><p class="state">${escapeHtml(place)}のこの日のデータはありません</p>`;
    return;
  }
  // 値がある店を大きい順に。値が無い店(平均差枚ならマイナスの日)は後ろ。同じ値は店名順
  const value = (item) => option.value(item.row) ?? -Number.MAX_VALUE;
  items.sort((a, b) => value(b) - value(a) || a.store.name.localeCompare(b.store.name, 'ja'));
  items.forEach((item, i) => { item.rank = option.value(item.row) == null ? 0 : i + 1; });
  list.innerHTML = `<h2 class="list-title">${title}</h2>
    <p class="list-sub">${escapeHtml(place)}・${items.length}店・${option.text}</p>`;
  moreList(list, items, (item) => dayCard(item, option, numbers));
}

// 機種別・シリーズ別。公開ファイル(v2_build/series.py)には上位3店だけ。4位以下は会員の置き場
const RANK_URL = new URL('../../rank/', import.meta.url);
const loadRank = (prefNo) => once(`rank:${prefNo}`, async () => {
  const res = await fetch(new URL(`${prefNo}.json`, RANK_URL));
  if (!res.ok) throw new Error(`rank: ${res.status}`);
  return res.json();
});

// 機種・シリーズの選択肢(あいうえお順)。入力した語がすべて含まれるものだけ。選択中のものは常に残す
let pickOptions = [];
let pickName = '';
const pickOptionsHtml = (text) => {
  const tokens = tokensOf(text);
  return pickOptions.filter((n) => n === pickName || tokens.every((t) => fold(n).includes(t)))
    .map((n) => `<option value="${escapeHtml(n)}"${n === pickName ? ' selected' : ''}>${escapeHtml(n)}</option>`).join('');
};

async function renderPick(mine, tab) {
  const prefNo = prefSelect.selectedIndex;
  const pref = prefSelect.value;
  const [data, stores, numbers, index] = await Promise.all([loadRank(prefNo), loadPrefStores(pref), storeNumbers, loadIndex()]);
  if (mine !== seq) return;
  const head = tab.key === 'series' ? 's:' : 'm:';
  // 選択肢は順位に入る店が多い順
  const names = Object.keys(data.items).filter((k) => k.startsWith(head))
    .sort((a, b) => data.items[b][0] - data.items[a][0]).map((k) => k.slice(2));
  let asked = '';
  try {
    asked = decodeURIComponent(location.hash.split('/')[1] || '');
  } catch { /* 壊れたURLは先頭を出す */ }
  const known = tab.key === 'series' ? index.series : index.machines;
  const name = known.some((k) => k.name === asked) ? asked : names[0] || '';
  pickOptions = (name && !names.includes(name) ? [name, ...names] : names).sort(byKana);
  pickName = name;
  conditionsBox.innerHTML = pickOptions.length
    ? `<input type="search" class="filter" id="pick-filter" aria-label="${tab.pick}名で絞り込む" placeholder="${tab.pick}名で絞り込む(あいうえお順)" autocomplete="off" enterkeyhint="done">
      <label class="ward-pick"><span>${tab.pick}</span><select id="pick">${pickOptionsHtml('')}</select></label>`
    : '';
  const [count, top] = data.items[head + name] || [0, []];
  if (!count) {
    list.innerHTML = `<p class="state">${escapeHtml(pref)}の${escapeHtml(name || tab.pick)}は順位に出せる店がありません</p>`;
    return;
  }
  const full = member ? (await once(`member-rank:${prefNo}`, () => fetchMemberRank(prefNo)))?.items[head + name] : null;
  if (mine !== seq) return;
  const bySlug = new Map(stores.map((s) => [s.slug, s]));
  const byNumber = new Map(Object.entries(numbers).map(([slug, no]) => [no, bySlug.get(slug)]));
  const card = ([no, avg, rate, units], i) => storeCard({
    href: storeHref(no),
    kind: 'data',
    title: `第${i + 1}位`,
    name: byNumber.get(no)?.name || index.stores.find((s) => s.no === no)?.name || '',
    area: byNumber.get(no)?.ward || '',
    figure: `<div class="card__figure">${diffNumberHtml(avg)} <span class="pill">勝率 ${rate}%</span> <span class="pill">延べ${units.toLocaleString('ja-JP')}台</span></div>`,
    extra: i < FREE_TOP ? top3Slot(no) : '',
  });
  const find = new URL('stores/', V2_URL);
  find.search = new URLSearchParams({ by: tab.key, m: name });
  list.innerHTML = `<h2 class="list-title">${escapeHtml(name)}の強い店</h2>
    <p class="list-sub">${escapeHtml(pref)}・直近30日・1台の平均差枚が高い順</p>
    <a class="day-link" href="${escapeHtml(find.href)}">置いている店をすべて見る →</a>`;
  if (full) {
    moreList(list, full.map((row, i) => [row, i]), ([row, i]) => card(row, i));
    fillTop3(mine);
    return;
  }
  list.insertAdjacentHTML('beforeend', `<div class="card-grid">${top.map(card).join('')}</div>${
    !member && count > top.length ? paywallBox(`4位以下(残り${count - top.length}店)の順位を見る`, '有料限定') : ''}`);
  fillTop3(mine);
}

// 3位以内のカードの有料3項目(その日に強い機種・強い末尾・直近6回の勝ち負け。「その日」は今日と同じ日にち)。
// 枠の場所だけカードに置き、あとから埋める。データが無い店は枠ごと消す。
// 会員でない人には中身を取りに行かず、ダミー値の黄色枠だけを出す(本物の数字は静的ファイルにも未ログインの応答にもない)
const top3Slot = (number) => (number ? `<div class="top3" data-no="${number}"></div>` : '');
const top3Row = (label, value) => `<span class="top3__row"><span class="top3__label">${label}</span>${value}</span>`;
const top3Lock = () => paywallBox([
  top3Row('強い機種', mask('████████ / ████████')),
  top3Row('強い末尾', mask('末尾█ / 末尾█')),
  top3Row('直近6回(新しい順)', mask('□□□□□□')),
].join(''), '今日に強い機種・末尾(有料)');
const top3Open = (day, item) => {
  const rows = [];
  if (item.m) rows.push(top3Row('強い機種', escapeHtml(item.m.join(' / '))));
  if (item.t) rows.push(top3Row('強い末尾', escapeHtml(item.t.join(' / '))));
  if (item.r) {
    const marks = item.r.map(([ym, win]) => `<span class="top3__${win ? 'win' : 'lose'}" title="20${String(ym).slice(0, 2)}年${Number(String(ym).slice(2))}月">${win ? '○' : '×'}</span>`).join('');
    rows.push(top3Row('直近6回(新しい順)', marks));
  }
  return `<div class="paywall paywall--open" data-label="${day}日に強い機種・末尾">${rows.join('')}</div>`;
};
async function fillTop3(mine) {
  const slots = [...list.querySelectorAll('.top3[data-no]')];
  if (!slots.length) return;
  const has = await once('top3-has', fetchTop3Stores);
  if (mine !== seq) return;
  const day = new Date().getDate();
  await Promise.all(slots.map(async (slot) => {
    const number = Number(slot.dataset.no);
    if (!has.has(number)) {
      slot.remove();
    } else if (!member) {
      slot.innerHTML = top3Lock();
    } else {
      const item = (await once(`top3:${number}`, () => fetchMemberTop3(number)))?.d?.[day];
      if (item) slot.innerHTML = top3Open(day, item);
      else slot.remove();
    }
  }));
}

let seq = 0;
async function render() {
  const mine = ++seq; // 後から呼んだ分が勝つ
  const pref = prefSelect.value;
  const { tab, option } = readHash();
  for (const button of app.querySelectorAll('.sub-tabs button')) {
    button.setAttribute('aria-selected', String(button.dataset.key === tab.key));
  }
  conditionsBox.innerHTML = tab.options
    ? `<div class="chips ${tab.className || ''}">${tab.options.map((o) => `<button type="button" data-key="${o.key}" aria-pressed="${o === option}">${o.label}</button>`).join('')}</div>`
    : '';
  dayNav.hidden = !tab.daily;
  list.innerHTML = '<p class="state">読み込み中...</p>';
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
    // 集計の読み込みは店一覧と同時に始める(店一覧を待ってから始めると、その分だけ遅れる)
    const view = tab.daily ? null : tab.view(option);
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
      list.innerHTML = `<p class="state">${escapeHtml(place)}のランキングに出せる店はありません</p>`;
      return;
    }
    const numbers = await storeNumbers;
    if (mine !== seq) return;

    const card = (r, i) => {
      const { lead: leadHtml, figure } = view.card(r);
      return storeCard({
        href: storeHref(numbers[r.slug]),
        kind: 'data',
        title: `第${i + 1}位`,
        name: bySlug.get(r.slug).name,
        area: bySlug.get(r.slug).ward,
        lead: leadHtml,
        figure: `<div class="card__figure">${figure}</div>`,
        extra: i < FREE_TOP ? top3Slot(numbers[r.slug]) : '',
      });
    };
    const sub = [place, data.days && `過去${data.days}日`, view.sub].filter(Boolean).join('・');
    const shown = member ? rows : rows.slice(0, FREE_TOP);
    list.innerHTML = `<h2 class="list-title">${view.title}${member ? '' : ` TOP${shown.length}`}</h2>
      <p class="list-sub">${escapeHtml(sub)}</p>`;
    if (member) {
      moreList(list, rows.map((r, i) => [r, i]), ([r, i]) => card(r, i));
    } else {
      list.insertAdjacentHTML('beforeend', `<div class="card-grid">${shown.map(card).join('')}</div>${
        rows.length > shown.length ? paywallBox('', '4位以下は有料限定') : ''}`);
    }
    fillTop3(mine);
  } catch (error) {
    console.error(error);
    if (mine !== seq) return;
    list.innerHTML = '<p class="state">読み込みに失敗しました</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
    document.getElementById('retry').addEventListener('click', render);
  }
}

function go(hash) {
  history.replaceState(null, '', `#${hash}`);
  render();
}

app.querySelector('.sub-tabs').addEventListener('click', (event) => {
  const key = event.target.closest('button')?.dataset.key;
  if (key && key !== readHash().tab.key) go(key);
});
conditionsBox.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button || button.getAttribute('aria-pressed') === 'true') return;
  const { tab, date } = readHash();
  go([tab.key, button.dataset.key, date].filter(Boolean).join('/'));
});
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
  if (event.target.id === 'pick') go(`${readHash().tab.key}/${encodeURIComponent(event.target.value)}`);
});
const goDate = (date) => go(`day/${readHash().option.key}/${date}`);
dayNav.addEventListener('click', (event) => {
  const move = event.target.closest('button')?.dataset.move;
  if (!move) return;
  const date = {
    prev: () => shiftDay(shownDate, -1),
    next: () => shiftDay(shownDate, 1),
    year: () => yearAgo(shownDate),
    latest: () => latestDate,
  }[move]();
  goDate(date);
});
dateInput.addEventListener('change', () => {
  if (dateInput.value) goDate(dateInput.value);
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
