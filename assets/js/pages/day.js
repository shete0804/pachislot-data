// 日ページ(全国の日): day/?d=YYYY-MM-DD。d が無い・日付として読めないときは今日
import { dayList } from '../daylist.js';
import { dayLabel, toISODate } from '../format.js';
import { pickThreeView } from '../pick3.js';
import { daynavAction, daynavHtml, setDaynavState } from '../daynav.js';
import { showStoreDay } from './store-day.js';
import { loadDayList, saveDayList } from './cache.js';

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');

function dateFromUrl() {
  const text = new URLSearchParams(location.search).get('d') || '';
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const date = m && new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // 2026-02-30 のような無い日は繰り上がるので、書き戻して同じかを見る
  return date && toISODate(date) === text ? date : new Date();
}

// day/?s=<店番号>&d=YYYY-MM-DD は店×日(store-day.js)
const storeNumber = new URLSearchParams(location.search).get('s');
if (storeNumber) showStoreDay(app, Number(storeNumber));
else showNationalDay();

function showNationalDay() {
  const date = dateFromUrl();
  const neighbor = (offset) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
  const title = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日(${dayLabel(date).slice(-2, -1)})`;
  document.title = `${title}の周年日・特定日 | パチスロ周年日検索`;
  app.querySelector('h1').textContent = title;
  app.insertAdjacentHTML('beforeend', `
    <div id="day-nav"></div>
    <section id="pick3" class="pick3"></section>
    <section id="list" aria-live="polite"></section>`);
  pickThreeView(document.getElementById('pick3'), () => date);
  const listBox = document.getElementById('list');
  const showDay = dayList(listBox);
  keepDayList(listBox, () => `${prefSelect.value}:${toISODate(date)}`);

  function render() {
    const today = toISODate(new Date());
    const label = (d) => `${d.getMonth() + 1}/${d.getDate()}(${dayLabel(d).slice(-2, -1)})`;
    const box = document.getElementById('day-nav');
    box.innerHTML = daynavHtml(label(neighbor(-1)), label(neighbor(1)), toISODate(date));
    setDaynavState(box, {}); // 次の日は常に押せる(未来の日にも進める。日付入力にも上限を付けない)
    showDay(prefSelect.value, date);
  }

  const goTo = (iso) => {
    // ?pref= などは残して d だけ差し替える
    const url = new URL(location.href);
    url.searchParams.set('d', iso);
    location.href = url.search;
  };
  const navBox = document.getElementById('day-nav');
  navBox.addEventListener('click', (e) => {
    const a = daynavAction(e);
    if (a?.step) goTo(toISODate(neighbor(a.step)));
  });
  navBox.addEventListener('change', (e) => {
    const a = daynavAction(e);
    if (a?.date && a.date <= toISODate(new Date())) goTo(a.date);
  });
  document.addEventListener('prefchange', render);
  render();
}

// 描けた一覧を控え、読み込み中・失敗のときは前回の一覧を先に出す(日の新しい順・機種タップ先は描いた時のまま)
function keepDayList(box, keyOf) {
  let busy = false;
  const apply = () => {
    if (busy) return;
    busy = true;
    try {
      const old = box.querySelector('[data-cached-day]');
      // 最新の一覧が描けたら控えの表示は外す(同じ見出しが2つ並ばないように)
      const fresh = [...box.querySelectorAll('.card-wrap')].some((el) => !el.closest('[data-cached-day]'));
      if (old && fresh) old.remove();
      else if (old) return;
      if (box.querySelector('.card-wrap')) {
        // 並び替えボタン・もっと見るは控えでは動かないので外して残す
        const copy = box.cloneNode(true);
        copy.querySelectorAll('.chips, button, .more-button').forEach((el) => el.remove());
        saveDayList(keyOf(), copy.innerHTML);
        return;
      }
      const state = box.querySelector('.state')?.textContent || '';
      const loading = state.includes('読み込み中');
      const failed = state.includes('読み込めませんでした');
      if (!loading && !failed) return;
      const saved = loadDayList(keyOf());
      if (!saved) return;
      const note = failed ? '通信できないため、前回の一覧を表示しています' : '前回の一覧を表示しています(最新に更新中)';
      const retry = box.querySelector('#retry');
      if (loading) box.innerHTML = '';
      else box.querySelector('.state')?.remove();
      box.insertAdjacentHTML('beforeend', `<div data-cached-day><p class="state">${note}</p>${saved.html}</div>`);
      if (retry) box.append(retry);
    } finally {
      busy = false;
    }
  };
  new MutationObserver(apply).observe(box, { childList: true });
  apply();
}
