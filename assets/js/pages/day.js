// 日ページ(全国の日): day/?d=YYYY-MM-DD。d が無い・日付として読めないときは今日
import { dayList } from '../daylist.js';
import { dayLabel, toISODate } from '../format.js';
import { pickThreeView } from '../pick3.js';
import { daynavAction, daynavHtml, setDaynavState } from '../daynav.js';
import { showStoreDay } from './store-day.js';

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
  const showDay = dayList(document.getElementById('list'));

  function render() {
    const today = toISODate(new Date());
    const label = (d) => `${d.getMonth() + 1}/${d.getDate()}(${dayLabel(d).slice(-2, -1)})`;
    const box = document.getElementById('day-nav');
    box.innerHTML = daynavHtml(label(neighbor(-1)), label(neighbor(1)), toISODate(date));
    setDaynavState(box, { nextDisabled: toISODate(date) >= today, max: today });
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
