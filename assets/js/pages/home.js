// ① 今日・明日: 今日・明日・今週の周年・カレンダーを小タブで切り替える。ほかの日は日ページ(day/?d=)
import { calendarView, parseMonth } from '../calendar.js';
import { dayList, weekList } from '../daylist.js';
import { dayLabel, toISODate } from '../format.js';

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
const TABS = [
  { key: 'today', label: '今日', offset: 0 },
  { key: 'tomorrow', label: '明日', offset: 1 },
  { key: 'week', label: '今週', offset: 0 },
  { key: 'calendar', label: 'カレンダー', offset: 0 },
];

app.insertAdjacentHTML('beforeend', `
  <div class="sub-tabs sub-tabs--four" role="tablist">${TABS.map((t) => `<button type="button" role="tab" data-key="${t.key}"></button>`).join('')}</div>
  <a class="day-link" id="other-day" href="day/">ほかの日を見る →</a>
  <section id="list" aria-live="polite"></section>`);
// タブごとに別の入れ物に描く(切り替え前の読み込みが後から終わっても混ざらない)
const list = document.getElementById('list');
const view = (create) => {
  const box = document.createElement('div');
  return { box, show: create(box) };
};
const dayView = view(dayList);
const weekView = view(weekList);
const monthView = view((box) => calendarView(box, (month) => {
  // 月はURLに残す(日ページから「戻る」で同じ月に帰る)
  history.replaceState(null, '', `#calendar/${month}`);
  render();
}));

// #calendar/2027-01 のように、/ の後ろはカレンダーの月
const hashParts = () => location.hash.slice(1).split('/');
const currentTab = () => TABS.find((t) => t.key === hashParts()[0]) || TABS[0];

// 開くたびに今の日付で数える(開きっぱなしで日をまたいでも直る)
function dateOf(tab) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + tab.offset);
}

function render() {
  const active = currentTab();
  for (const tab of TABS) {
    const button = app.querySelector(`.sub-tabs [data-key="${tab.key}"]`);
    button.innerHTML = tab.key === 'today' || tab.key === 'tomorrow'
      ? `<span>${tab.label}</span> <span>${dayLabel(dateOf(tab))}</span>`
      : tab.label;
    button.setAttribute('aria-selected', String(tab === active));
  }
  const otherDay = document.getElementById('other-day');
  otherDay.href = `day/?d=${toISODate(dateOf(active))}`;
  otherDay.hidden = active.key === 'calendar';
  if (active.key === 'calendar') {
    list.replaceChildren(monthView.box);
    monthView.show(prefSelect.value, parseMonth(hashParts()[1]));
    return;
  }
  const { box, show } = active.key === 'week' ? weekView : dayView;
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
