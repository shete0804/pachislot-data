// 日ページ(全国の日): day/?d=YYYY-MM-DD。d が無い・日付として読めないときは今日
import { dayList } from '../daylist.js';
import { dayLabel, toISODate } from '../format.js';
import { pickThreeView } from '../pick3.js';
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
    <nav class="day-nav" aria-label="日の移動">
      <a id="prev-day" rel="prev">← 前日 ${dayLabel(neighbor(-1))}</a>
      <a id="next-day" rel="next">翌日 ${dayLabel(neighbor(1))} →</a>
    </nav>
    <section id="pick3" class="pick3"></section>
    <section id="list" aria-live="polite"></section>`);
  pickThreeView(document.getElementById('pick3'), () => date);
  const showDay = dayList(document.getElementById('list'));

  function render() {
    // ?pref= などは残して d だけ差し替える
    for (const [id, offset] of [['prev-day', -1], ['next-day', 1]]) {
      const url = new URL(location.href);
      url.searchParams.set('d', toISODate(neighbor(offset)));
      document.getElementById(id).href = url.search;
    }
    showDay(prefSelect.value, date);
  }

  document.addEventListener('prefchange', render);
  render();
}
