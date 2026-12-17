// ① 今日・明日: 昨日(最新日に出た店)・今日・明日・カレンダーを小タブで切り替える。ほかの日は日ページ(day/?d=)。開いたときは今日
import { calendarView, parseMonth } from '../calendar.js';
import { dayList } from '../daylist.js';
import { latestDayList, latestTabLabel } from '../latestday.js';
import { pickThreeView } from '../pick3.js';
import { dayLabel } from '../format.js';

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
const TABS = [
  { key: 'latest', label: '昨日', offset: -1 },
  { key: 'today', label: '今日', offset: 0 },
  { key: 'tomorrow', label: '明日', offset: 1 },
  { key: 'calendar', label: 'カレンダー', offset: 0 },
];

app.insertAdjacentHTML('beforeend', `
  <div class="sub-tabs sub-tabs--four" role="tablist">${TABS.map((t) => `<button type="button" role="tab" data-key="${t.key}"></button>`).join('')}</div>
  <div id="daynav" class="daynav" style="display:flex;gap:8px;justify-content:space-between;align-items:center;margin:8px 0" hidden>
    <button type="button" data-step="-1" style="flex:1;min-width:0;padding:8px 4px">前の日</button>
    <span id="daynav-label" style="flex:1.2;min-width:0;text-align:center"></span>
    <button type="button" data-step="1" style="flex:1;min-width:0;padding:8px 4px">次の日</button>
  </div>
  <section id="pick3" class="pick3" hidden></section>
  <section id="list" aria-live="polite"></section>`);
const pick3 = document.getElementById('pick3');
let pickKey = null; // 候補3店を出した日付(日付が変わったら中をリセットして選び直す)
// タブごとに別の入れ物に描く(切り替え前の読み込みが後から終わっても混ざらない)
const list = document.getElementById('list');
const view = (create) => {
  const box = document.createElement('div');
  return { box, show: create(box) };
};
const dayView = view(dayList);
const latestView = view(latestDayList);
const monthView = view((box) => calendarView(box, (month) => {
  // 月はURLに残す(日ページから「戻る」で同じ月に帰る)
  history.replaceState(null, '', `#calendar/${month}`);
  render();
}));

// #calendar/2027-01 のように、/ の後ろはカレンダーの月
const hashParts = () => location.hash.slice(1).split('/');
const OFFSET_MIN = -365, OFFSET_MAX = 1; // 前は1年まで。次は明日まで(未来は先に進めない)
// #d/-3 のように、昨日・今日・明日以外の日は日からのずれで持つ
const currentTab = () => {
  const [k, n] = hashParts();
  if (k === 'd') {
    const o = Math.trunc(Number(n));
    if (Number.isFinite(o) && o >= OFFSET_MIN && o <= OFFSET_MAX) return TABS.find((t) => t.key !== 'calendar' && t.offset === o) || { key: 'd', offset: o };
  }
  return TABS.find((t) => t.key === k) || TABS.find((t) => t.key === 'today');
};

// 開くたびに今の日付で数える(開きっぱなしで日をまたいでも直る)
function dateOf(tab) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + tab.offset);
}

// 昨日タブの実際の表示(最新日が昨日でないときは「最新 M/D」)
let latestTab = null;
latestTabLabel().then((v) => { if (v) { latestTab = v; renderNav(renderTabs()); } }).catch(() => {}); // 見出しだけ更新(一覧を読み直さない)

function renderTabs() {
  const active = currentTab();
  for (const tab of TABS) {
    const button = app.querySelector(`.sub-tabs [data-key="${tab.key}"]`);
    button.innerHTML = tab.key !== 'calendar'
      ? (tab.key === 'latest' && latestTab
        ? `<span>${latestTab.label}</span> <span>${latestTab.day}</span>`
        : `<span>${tab.label}</span> <span>${dayLabel(dateOf(tab))}</span>`)
      : tab.label;
    button.setAttribute('aria-selected', String(tab === active));
  }
  return active;
}

const daynav = document.getElementById('daynav');
function renderNav(active) {
  daynav.hidden = active.key === 'calendar';
  daynav.style.display = daynav.hidden ? 'none' : 'flex'; // style の display:flex が hidden に勝つので、ここで切り替える
  if (daynav.hidden) return;
  // 昨日タブは、最新日が昨日でないとき一覧が出す日(最新日)と同じ日付を出す
  document.getElementById('daynav-label').textContent = active.key === 'latest' && latestTab ? latestTab.day : dayLabel(dateOf(active));
  daynav.querySelector('[data-step="-1"]').disabled = active.offset <= OFFSET_MIN;
  daynav.querySelector('[data-step="1"]').disabled = active.offset >= OFFSET_MAX;
}
daynav.addEventListener('click', (event) => {
  const step = Number(event.target.closest('button')?.dataset.step);
  if (!step) return;
  const o = Math.min(OFFSET_MAX, Math.max(OFFSET_MIN, currentTab().offset + step));
  const t = TABS.find((x) => x.key !== 'calendar' && x.offset === o);
  history.replaceState(null, '', t ? `#${t.key}` : `#d/${o}`);
  render();
});

function render() {
  const active = renderTabs();
  renderNav(active);
  // 候補3店は今日と明日の両方に出す。日付が変わったら(タブ・地域変更)結果をリセット
  pick3.hidden = active.key !== 'today' && active.key !== 'tomorrow';
  if (!pick3.hidden) {
    const key = `${active.key}|${prefSelect.value}`;
    if (key !== pickKey) {
      pickKey = key;
      pickThreeView(pick3, () => dateOf(currentTab()));
    }
  }
  if (active.key === 'latest') {
    list.replaceChildren(latestView.box);
    latestView.show(prefSelect.value);
    return;
  }
  if (active.key === 'calendar') {
    list.replaceChildren(monthView.box);
    monthView.show(prefSelect.value, parseMonth(hashParts()[1]));
    return;
  }
  const { box, show } = dayView;
  list.replaceChildren(box);
  show(prefSelect.value, dateOf(active));
}

app.querySelector('.sub-tabs').addEventListener('click', (event) => {
  const key = event.target.closest('button')?.dataset.key;
  if (!key || key === currentTab().key) return;
  history.replaceState(null, '', `#${key}`);
  render();
});
window.addEventListener('hashchange', render);
document.addEventListener('prefchange', render);
render();
