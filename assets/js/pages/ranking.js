// ④ ランキング: 総合(過去30日) / 直近好調(直近7日と過去30日の差) / パターン別 / 日別(1日ぶんの全店)
// 選んだ表示は #overall/win ・#trend ・#pattern/d7 ・#day/diff/2026-12-06 の形でURLに残し、市区は ?ward= に残す
// (店ページから戻っても同じ画面)
// 出す件数は今のサイトと同じ(総合10・好調5・パターン3、日別は全店)。期間の平均差枚・勝率は黄色枠(会員には実数)
// 日別の平均差枚・平均G・総差枚・勝率は今のサイトと同じ公開範囲(マイナスの日の差枚はぼかし、勝率は全員)
import { fetchDayAll, fetchDayTotals, fetchDayWins, fetchDays,fetchLatestDate, fetchRanking, fetchStoreNumbers, fetchStores } from '../api.js';
import { diffNumberHtml, fullAverage, maiHtml, moreList, periodText, storeCard } from '../components.js';
import { pastPatternDates } from '../events.js';
import { daysAgo } from './store-parts.js';
import { dayLabel, escapeHtml, signedMai, toISODate } from '../format.js';
import { member } from '../auth.js';
import { mask } from '../paywall.js';
import { enoughDays, winScore } from '../rank.js';
import { loadIndex } from '../search.js';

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
function once(key, load) {
  if (!cache.has(key)) {
    cache.set(key, load().catch((error) => {
      cache.delete(key);
      throw error;
    }));
  }
  return cache.get(key);
}

// 直近31日(公開データの「直近の1日」を探す範囲)
const recentDates = () => Array.from({ length: 31 }, (_, i) => {
  const now = new Date();
  return toISODate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i));
});

const hidden = (label) => `${label} 平均 ${mask('+███')}枚・勝率 ${mask('██')}%`;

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
    rows: await fetchRanking('get_pattern_top3', { patterns: `{"${text}"}`, period_days: days, top_n: 5000, target_pref: pref() }, 'slug,total_days,win_days'),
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
const loadOverall = () => once(`overall:${pref()}`, () => fetchRanking('get_overall_ranking', { period_days: 30, target_pref: pref() }, 'slug,total_days,win_days'));

// 表示1つぶん。load() は { rows(順位順にする前), days }、order(rows) は県・市区で絞ったあとの順位。
// 日別(daily)は renderDay で出す
const TABS = [
  {
    key: 'overall',
    label: '総合',
    className: 'chips--two',
    options: [
      { key: 'win', label: '勝率順', text: '勝率が高い順', order: byWin },
      // 関数が返す順が平均差枚の高い順
      { key: 'avg', label: '平均差枚順', text: '平均差枚が高い順', order: enoughDays },
    ],
    preferred: () => 'win',
    view: (option) => ({
      load: async () => ({ rows: await loadOverall() }),
      order: option.order,
      top: 10,
      title: '総合ランキング',
      sub: `過去30日・${option.text}`,
      paid: () => hidden('過去30日'),
      memberText: (recs) => `過去30日 ${periodText(recs)}`,
    }),
  },
  {
    key: 'trend',
    label: '直近好調',
    view: () => ({
      load: async () => ({ rows: await once(`trend:${pref()}`, () => fetchRanking('get_recent_trend_ranking', { short_days: 7, long_days: 30, target_pref: pref() }, 'slug')) }),
      order: (rows) => rows,
      top: 5,
      title: '直近好調の店',
      sub: '直近7日の平均差枚が過去30日より伸びた順',
      paid: () => `7日平均 ${mask('+███')}枚・30日比 ${mask('+███')}`,
      memberText: (recs) => {
        const week = fullAverage(recs.filter((r) => r.date >= daysAgo(7)));
        const month = fullAverage(recs);
        return `7日平均 ${maiHtml(week)}・30日比 ${maiHtml(week == null || month == null ? null : week - month)}`;
      },
    }),
  },
  {
    key: 'pattern',
    label: 'パターン別',
    options: PATTERNS,
    preferred: () => `d${new Date().getDate() % 10}`,
    view: (pattern) => ({
      load: () => once(`${pattern.key}:${pref()}`, () => loadPattern(pattern.text)),
      order: byWin,
      top: 3,
      title: `${pattern.title}の強い店`,
      sub: '勝率が高い順',
      paid: (days) => hidden(`過去${days}日`),
      memberText: (recs, days) => `過去${days}日 ${periodText(recs)}`,
      // 会員の集計に使う、期間内のそのパターンの日。集計の RPC と同じく今日も入れる
      memberDates: (days) => {
        const now = new Date();
        const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        return pastPatternDates([pattern.text], tomorrow, days + 1).filter((d) => d >= daysAgo(days));
      },
      // 大きな数字は、そのパターンの前回の日
      dates: pastPatternDates([pattern.text], new Date()),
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
];

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
app.insertAdjacentHTML('beforeend', `
  <div class="sub-tabs" role="tablist">${TABS.map((t) => `<button type="button" role="tab" data-key="${t.key}">${t.label}</button>`).join('')}</div>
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
    fetchStores(pref), storeNumbers, loadIndex().catch(() => ({ stores: [] })),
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

// 店ごとに、dates の中でいちばん新しい公開データ
function latestRecords(rows) {
  const out = new Map();
  for (const row of rows) {
    if (!out.has(row.slug) || out.get(row.slug).date < row.date) out.set(row.slug, row);
  }
  return out;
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
  const hidden = member ? '-' : `-${mask('███')}枚`;
  const diff = row.avg_diff == null ? hidden : signedMai(row.avg_diff);
  const diffPill = `<span class="pill">平均差枚 ${diff}</span>`;
  const rate = row.win_rate == null ? '-' : `${Math.round(row.win_rate * 100)}%`;
  const units = row.win_rate == null ? '' : ` <span class="pill">${row.win_count}/${row.unit_count}台</span>`;
  const figure = {
    diff: () => `${diffNumberHtml(row.avg_diff)} <span class="pill">平均G ${g}</span>`,
    g: () => `<span class="big-num">${g}</span> ${diffPill}`,
    total: () => `${diffNumberHtml(row.total_diff)} ${diffPill}`,
    rate: () => `<span class="big-num">${rate}</span>${units} ${diffPill}`,
  }[option.key]();
  // 順位が無い理由。差枚はマイナスの日が非公開
  const none = {
    diff: 'マイナス',
    g: '平均Gの記録なし',
    total: row.avg_diff == null || row.avg_diff < 0 ? 'マイナス' : '総差枚の記録なし',
    rate: '勝率の記録なし',
  }[option.key];
  return storeCard({
    href: storeHref(numbers[row.slug]),
    kind: 'data',
    title: rank ? `第${rank}位` : none,
    name: store.name,
    area: store.ward,
    figure: `<div class="card__figure">${figure}</div>`,
    paid: row.avg_diff == null && !member ? `この日の実差枚 ${mask('-███')}枚` : null,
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
  try {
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

    const view = tab.view(option);
    const data = await view.load();
    if (mine !== seq) return;
    const rows = view.order(data.rows.filter((r) => bySlug.has(r.slug))).slice(0, view.top);
    if (!rows.length) {
      list.innerHTML = `<p class="state">${escapeHtml(place)}のランキングに出せる店はありません</p>`;
      return;
    }
    // 会員の期間の集計は、前回の数字と同じ読み込みで取る
    const period = member && view.memberDates ? view.memberDates(data.days) : null;
    const dates = view.dates || recentDates();
    const fetched = await fetchDays(rows.map((r) => r.slug), period ? [...new Set([...dates, ...period])] : dates);
    const latest = latestRecords(fetched.filter((r) => dates.includes(r.date)));
    const periodRecords = (slug) => fetched.filter((r) => r.slug === slug && (!period || period.includes(r.date)));
    const numbers = await storeNumbers;
    if (mine !== seq) return;

    const cards = rows.map((r, i) => {
      const store = bySlug.get(r.slug);
      return storeCard({
        href: storeHref(numbers[r.slug]),
        kind: 'data',
        title: `第${i + 1}位`,
        name: store.name,
        area: store.ward,
        lastLabel: view.dates ? '前回' : '直近',
        last: latest.get(r.slug),
        paid: view.paid(data.days),
        memberText: member ? view.memberText(periodRecords(r.slug), data.days) : '',
      });
    });
    const sub = [place, data.days && `過去${data.days}日`, view.sub].filter(Boolean).join('・');
    list.innerHTML = `<h2 class="list-title">${view.title} TOP${rows.length}</h2>
      <p class="list-sub">${escapeHtml(sub)}</p><div class="card-grid">${cards.join('')}</div>`;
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
