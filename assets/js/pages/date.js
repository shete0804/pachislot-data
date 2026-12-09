// ② 日付条件で探す: 周年(月) / Nのつく日・ゾロ目・毎月N日 / 曜日 を選び、当たる店を前回の差枚が多い順に出す
// 選んだ条件は #anniv/12 ・#nday/d7 ・#week/w6 の形でURLに残す(店ページから戻っても同じ画面)
import { fetchStoreNumbers, fetchStores } from '../api.js';
import { calendarView, parseMonth } from '../calendar.js';
import { moreList, storeCard } from '../components.js';
import { rankByLast } from '../daylist.js';
import { matchingPatterns, pastAnniversaryDates, pastPatternDates } from '../events.js';
import { dayLabel, escapeHtml } from '../format.js';

const DOW = ['日', '月', '火', '水', '木', '金', '土'];
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const V2_URL = new URL('../../../', import.meta.url);

const today = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};
const daysFromToday = (date) => Math.round((date - today()) / 86400000);
const countdown = (date) => (daysFromToday(date) === 0 ? '今日' : `あと${daysFromToday(date)}日`);

// 今日以降で最初に patterns に当たる日
function nextPatternDate(patterns, from) {
  const text = patterns.join('、');
  for (let i = 0; i <= 400; i++) {
    const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
    if (matchingPatterns(text, d).length) return d;
  }
  return null;
}

// 今日以降で最初の周年日('02-29' はある年まで進む)
function nextAnniversary(mmdd, from) {
  const [month, day] = mmdd.split('-').map(Number);
  for (let y = from.getFullYear(); y <= from.getFullYear() + 8; y++) {
    const d = new Date(y, month - 1, day);
    if (d >= from && d.getMonth() === month - 1) return d;
  }
  return null;
}

const patternsOf = (store) => (store.event_days || '').split(/[、,]/).map((s) => s.trim());

// 条件1つ = ボタン1つ。pick(store) は当たる店の情報、当たらない店は null
const annivCondition = (month) => ({
  key: String(month),
  label: `${month}月`,
  title: `${month}月の周年`,
  pick(store) {
    if (Number(store.anniversary_date?.slice(0, 2)) !== month) return null;
    const next = nextAnniversary(store.anniversary_date, today());
    return next && { store, anniv: true, next, patterns: [], pastDates: pastAnniversaryDates(next) };
  },
});

const patternCondition = (key, label, title, test) => ({
  key,
  label,
  title,
  pick(store) {
    const patterns = patternsOf(store).filter(test);
    const next = patterns.length ? nextPatternDate(patterns, today()) : null;
    return next && { store, anniv: false, next, patterns, pastDates: pastPatternDates(patterns, next) };
  },
});

const exact = (text) => (p) => p === text;

const TABS = [
  {
    key: 'anniv',
    label: '周年',
    groups: [{ conditions: range(1, 12).map(annivCondition) }],
    // 今月から先で最初に店がある月
    preferred: () => range(0, 11).map((i) => String(((today().getMonth() + i) % 12) + 1)),
  },
  {
    key: 'nday',
    label: '<span>Nのつく日・</span><span>ゾロ目</span>', // 折り返すときは語の切れ目で
    groups: [
      {
        title: 'Nのつく日・ゾロ目',
        conditions: [
          ...range(0, 9).map((n) => patternCondition(`d${n}`, `${n}の日`, `${n}のつく日`, exact(`${n}のつく日`))),
          patternCondition('zoro', 'ゾロ目', 'ゾロ目の日', exact('月と日がゾロ目の日')),
        ],
      },
      {
        title: '毎月この日',
        hideEmpty: true, // 店がある日だけ並べる
        conditions: range(1, 31).map((n) => patternCondition(`m${n}`, `${n}日`, `毎月${n}日`, exact(`${n}日`))),
      },
    ],
    // 今日から近い順の「Nのつく日」
    preferred: () => range(0, 30).map((i) => `d${new Date(today().getTime() + i * 86400000).getDate() % 10}`),
  },
  {
    key: 'week',
    label: '曜日',
    groups: [{
      className: 'chips--week',
      // 「土曜日」には第N・最終の土曜日も入る
      conditions: [1, 2, 3, 4, 5, 6, 0].map((i) => patternCondition(`w${i}`, DOW[i], `${DOW[i]}曜日`, (p) => p.endsWith(`${DOW[i]}曜日`))),
    }],
    preferred: () => range(0, 6).map((i) => `w${(today().getDay() + i) % 7}`),
  },
];

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
app.insertAdjacentHTML('beforeend', `
  <section id="calendar" aria-label="カレンダー"></section>
  <div class="sub-tabs" role="tablist">${TABS.map((t) => `<button type="button" role="tab" data-key="${t.key}">${t.label}</button>`).join('')}</div>
  <div id="conditions"></div>
  <section id="list" aria-live="polite"></section>`);
const conditionsBox = document.getElementById('conditions');
const list = document.getElementById('list');

const storeNumbers = fetchStoreNumbers();
const storesByPref = new Map();
function loadStores(pref) {
  if (!storesByPref.has(pref)) {
    storesByPref.set(pref, fetchStores(pref).catch((error) => {
      storesByPref.delete(pref); // 失敗は覚えない
      throw error;
    }));
  }
  return storesByPref.get(pref);
}

// カレンダーの月は ?m=YYYY-MM に残す(日ページから「戻る」で同じ月に帰る。# は下の条件が使う)
const showMonth = calendarView(document.getElementById('calendar'), (month) => {
  const url = new URL(location.href);
  url.searchParams.set('m', month);
  history.replaceState(null, '', url);
  renderCalendar();
});
function renderCalendar() {
  showMonth(prefSelect.value, parseMonth(new URLSearchParams(location.search).get('m')));
}

function readHash() {
  const [tabKey, key] = location.hash.slice(1).split('/');
  return { tab: TABS.find((t) => t.key === tabKey) || TABS[0], key };
}

function toCard(t, index, ranked, pref, condition, numbers) {
  const number = numbers[t.store.slug];
  return {
    href: number ? new URL(`s/${number}/`, V2_URL).href : '',
    kind: t.anniv ? 'anniv' : 'event',
    title: t.anniv ? `${dayLabel(t.next)} 周年` : t.patterns.join('・'),
    chips: [t.anniv ? countdown(t.next) : `次は ${dayLabel(t.next)}`],
    name: t.store.name,
    area: t.store.ward,
    // 非公開(マイナス)の店どうしは順番が分からないので、札はプラスの店だけ
    rank: t.last?.avg_diff != null ? `前回の差枚 ${pref}の${condition.title}で第${index + 1}位(${ranked}店中)` : '',
    lastLabel: t.anniv ? '前回周年' : '前回',
    last: t.last,
    recent: t.recent,
  };
}

function chipsHtml(tab, counts, selected) {
  return tab.groups.map((group) => {
    const shown = group.conditions.filter((c) => !group.hideEmpty || counts.get(c.key));
    if (!shown.length) return '';
    const buttons = shown.map((c) => {
      const count = counts.get(c.key);
      return `<button type="button" data-key="${c.key}" aria-pressed="${c === selected}"${count ? '' : ' disabled'}>${c.label}<small>${count}店</small></button>`;
    }).join('');
    return `${group.title ? `<p class="chip-title">${group.title}</p>` : ''}<div class="chips ${group.className || ''}">${buttons}</div>`;
  }).join('');
}

let seq = 0;
async function render() {
  const mine = ++seq; // 後から呼んだ分が勝つ
  const pref = prefSelect.value;
  const { tab, key } = readHash();
  for (const button of app.querySelectorAll('.sub-tabs button')) {
    button.setAttribute('aria-selected', String(button.dataset.key === tab.key));
  }
  conditionsBox.innerHTML = '';
  list.innerHTML = '<p class="state">読み込み中...</p>';
  try {
    const stores = await loadStores(pref);
    if (mine !== seq) return;

    const conditions = tab.groups.flatMap((g) => g.conditions);
    const hits = new Map(conditions.map((c) => [c.key, stores.map((s) => c.pick(s)).filter(Boolean)]));
    const counts = new Map([...hits].map(([k, v]) => [k, v.length]));
    // URLの条件に店が無ければ、近い日の条件 → 店がある最初の条件
    const wantedKey = [key, ...tab.preferred(), ...counts.keys()].find((k) => counts.get(k));
    const selected = conditions.find((c) => c.key === wantedKey);
    conditionsBox.innerHTML = chipsHtml(tab, counts, selected);

    if (!selected) {
      list.innerHTML = `<p class="state">${escapeHtml(pref)}に${tab.key === 'week' ? '曜日が特定日の' : '当てはまる'}店はありません</p>`;
      return;
    }
    const targets = await rankByLast(hits.get(selected.key));
    const numbers = await storeNumbers;
    if (mine !== seq) return;

    const ranked = targets.filter((t) => t.last).length;
    list.innerHTML = `<h2 class="list-title">${selected.title} 狙うならここ!</h2>
      <p class="list-sub">${escapeHtml(pref)} ${targets.length}店・前回の差枚が多い順</p>`;
    moreList(list, targets.map((t, i) => toCard(t, i, ranked, pref, selected, numbers)), storeCard);
  } catch (error) {
    console.error(error);
    if (mine !== seq) return;
    list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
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
  if (button && button.getAttribute('aria-pressed') !== 'true') go(`${readHash().tab.key}/${button.dataset.key}`);
});
window.addEventListener('hashchange', render);
document.addEventListener('prefchange', () => {
  renderCalendar();
  render();
});
renderCalendar();
render();
