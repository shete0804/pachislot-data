// ① 今日・明日: 昨日(最新日に出た店)・今日・明日・カレンダーを小タブで切り替える。ほかの日は日ページ(day/?d=)。開いたときは今日
import { calendarView, parseMonth } from '../calendar.js';
import { dayList } from '../daylist.js';
import { pickThreeView } from '../pick3.js';
import { dayLabel } from '../format.js';
import { daynavHtml, setDaynavState, daynavAction, nextMonthEndISO } from '../daynav.js';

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
  <div id="daynav" style="margin:8px 0" hidden></div>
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
const latestView = view(dayList);
const monthView = view((box) => calendarView(box, (month) => {
  // 月はURLに残す(日ページから「戻る」で同じ月に帰る)
  history.replaceState(null, '', `#calendar/${month}`);
  render();
}));

// #calendar/2027-01 のように、/ の後ろはカレンダーの月
const hashParts = () => location.hash.slice(1).split('/');
const OFFSET_MIN = -365; // 過去は1年まで
const OFFSET_MAX = 62; // 先の上限の目安(次の月末は最長62日先)。実際の上限は下の maxOffset(次の月末)
// 先は次の月末まで(それより先は選べない・出さない)
const maxOffset = () => {
  const [y, m, d] = nextMonthEndISO().split('-').map(Number);
  const now = new Date();
  return Math.min(OFFSET_MAX, Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000));
};
// #d/-3 のように、昨日・今日・明日以外の日は日からのずれで持つ
const currentTab = () => {
  const [k, n] = hashParts();
  if (k === 'd') {
    const o = Math.trunc(Number(n));
    if (Number.isFinite(o) && o >= OFFSET_MIN && o <= maxOffset()) return TABS.find((t) => t.key !== 'calendar' && t.offset === o) || { key: 'd', offset: o };
  }
  return TABS.find((t) => t.key === k) || TABS.find((t) => t.key === 'today');
};

// 開くたびに今の日付で数える(開きっぱなしで日をまたいでも直る)
function dateOf(tab) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + tab.offset);
}

function renderTabs() {
  const active = currentTab();
  for (const tab of TABS) {
    const button = app.querySelector(`.sub-tabs [data-key="${tab.key}"]`);
    button.innerHTML = tab.key !== 'calendar'
      ? `<span>${tab.label}</span> <span>${dayLabel(dateOf(tab))}</span>` // 昨日も今日・明日と同じ作り(見出し「昨日 M/D」)
      : tab.label;
    button.setAttribute('aria-selected', String(tab === active));
  }
  const title = document.getElementById('page-title');
  if (title) title.textContent = active.key === 'calendar' ? '周年カレンダー' : `${active.label || '日ごと'} ${dayLabel(dateOf(active))}`;
  return active;
}

const daynav = document.getElementById('daynav');
function renderNav(active) {
  if (!daynav) return;
  daynav.hidden = active.key === 'calendar';
  if (daynav.hidden) return;
  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = (offset) => dateOf({ offset });
  daynav.innerHTML = daynavHtml(dayLabel(at(active.offset - 1)), dayLabel(at(active.offset + 1)), isoOf(at(active.offset)));
  setDaynavState(daynav, {
    prevDisabled: active.offset <= OFFSET_MIN,
    nextDisabled: active.offset >= maxOffset(),
    min: isoOf(at(OFFSET_MIN)),
    max: isoOf(at(maxOffset())),
  });
}
const goOffset = (offset) => {
  const o = Math.min(maxOffset(), Math.max(OFFSET_MIN, offset));
  if (!Number.isFinite(o) || o === currentTab().offset) return; // 同じ日の入力欄を押しただけで一覧を読み直さない
  const t = TABS.find((x) => x.key !== 'calendar' && x.offset === o);
  history.replaceState(null, '', t ? `#${t.key}` : `#d/${o}`);
  render();
};
const onDaynav = (event) => {
  const act = daynavAction(event);
  if (!act) return;
  if (act.step) { goOffset(currentTab().offset + act.step); return; }
  const [y, m, d] = act.date.split('-').map(Number);
  const now = new Date();
  goOffset(Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000));
};
daynav?.addEventListener('click', onDaynav);
daynav?.addEventListener('change', onDaynav);

function render() {
  const active = renderTabs();
  renderNav(active);
  // 候補3店は今日と明日の両方に出す。日付が変わったら(タブ・地域変更)結果をリセット
  pick3.hidden = active.key !== 'today' && active.key !== 'tomorrow';
  if (!pick3.hidden) {
    const key = `${active.key}|${prefSelect.value}`;
    if (key !== pickKey) {
      pickKey = key;
      try { pickThreeView(pick3, () => dateOf(currentTab())); } catch (e) { console.error(e); } // fix-20270101-top: 候補3店の例外で一覧の読み込みを止めない
    }
  }
  if (active.key === 'latest') {
    list.replaceChildren(latestView.box);
    latestView.show(prefSelect.value, dateOf(active)); // 昨日の日付を渡す(今日・明日と同じ形)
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

app.querySelector('.sub-tabs')?.addEventListener('click', (event) => {
  const key = event.target.closest('button')?.dataset.key;
  if (!key || key === currentTab().key) return;
  history.replaceState(null, '', `#${key}`);
  render();
});
// T3046: 同じ瞬間に hashchange と prefchange が重なっても、一覧の読み込み(日別の一括取得)は1回だけにする
let renderQueued = null;
const renderOnce = () => {
  renderQueued ??= Promise.resolve().then(() => { renderQueued = null; render(); });
};
window.addEventListener('hashchange', renderOnce);
document.addEventListener('prefchange', renderOnce);
render();
