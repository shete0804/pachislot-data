// 機種ページ(k/<番号>/): その機種・シリーズの、選んだ県での「強い店」。
// 上位5店は無料、6位以下は有料(会員は全部)。表示は machine-rank.js(ランキングの機種別・シリーズ別と共通)
import { escapeHtml } from '../format.js';
import { loadIndex } from '../search.js';
import { filterMachineNames, kishuFilterHtml, loadRank, renderRankList } from './machine-rank.js';

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
const { key, name } = app.dataset;

// 機種・シリーズを選ぶ一覧(k/ の一覧ページ。key が無い): 入力で絞り込み、あいうえお順(並びと絞り込みは filterMachineNames の1か所だけ)
function setupPicker() {
  for (const ul of app.querySelectorAll('ul.kishu-list')) {
    const items = [...ul.children];
    const label = (li) => li.textContent.trim().replace(/\s+/g, ' ');
    const byName = new Map(items.map((li) => [label(li), li]));
    const input = document.createElement('div');
    input.innerHTML = kishuFilterHtml(ul.previousElementSibling?.textContent.includes('シリーズ') ? 'シリーズ' : '機種', `pick-filter-${[...app.querySelectorAll('ul.kishu-list')].indexOf(ul)}`);
    const box = input.firstElementChild;
    ul.before(box);
    const apply = () => {
      const shown = filterMachineNames([...byName.keys()], box.value);
      ul.replaceChildren(...shown.map((n) => byName.get(n)));
    };
    box.addEventListener('input', apply);
    apply();
  }
}
if (!key) {
  setupPicker();
} else {
  start();
}

function start() {
app.insertAdjacentHTML('beforeend', '<section id="list" aria-live="polite"></section>');
const list = document.getElementById('list');

let seq = 0;
async function render() {
  const mine = ++seq; // 後から呼んだ分が勝つ
  const prefNo = prefSelect.selectedIndex;
  const pref = prefSelect.value;
  list.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    const [data, index] = await Promise.all([loadRank(prefNo), loadIndex()]);
    if (mine !== seq) return;
    const stores = new Map(index.stores.map((s) => [s.no, s]));
    const shown = await renderRankList(list, {
      data, prefNo, pref, key, name, current: () => mine === seq, storeOf: (no) => stores.get(no),
    });
    if (!shown && mine === seq) {
      list.innerHTML = `<p class="state">${escapeHtml(pref)}の${escapeHtml(name)}で順位に出せる店はありません。上の「順位に出せる店」から別の県を選べます</p>`;
    }
  } catch (error) {
    console.error(error);
    if (mine !== seq) return;
    list.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
    document.getElementById('retry').addEventListener('click', render);
  }
}

document.addEventListener('prefchange', render);
render();
}
