// ③ 店を探す: 県 → 市区 → 店の順に絞る一覧と、キーワードの絞り込み。
// 上部の検索窓で決定したとき(?q=)は、検索結果の全件を出す。
// 店と県は今のサイト(index.html)と同じ DB の stores。市区は店ページと同じ(検索辞書の市区 → 無ければ DB の ward)。
import { fetchAllStores, fetchStoreNumbers } from '../api.js';
import { moreList } from '../components.js';
import { escapeHtml } from '../format.js';
import { fold, loadIndex, resultItem, search, storeUrl, tokensOf } from '../search.js';

const ALL = 'all';   // 県の全部の店
const NONE = 'none'; // 市区が分からない店
const LIST_STEP = 20; // 「もっと見る」1回分

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
const query = (new URLSearchParams(location.search).get('q') || '').trim();
const box = document.createElement('section');
box.id = query ? 'results' : 'browse';

// 探し方の切替(店名 / 機種 / シリーズ)。?by=machine&m=機種名
const MODES = [['', '店名で'], ['machine', '機種で'], ['series', 'シリーズで']];
const by = new URLSearchParams(location.search).get('by');
const mode = by === 'machine' || by === 'series' ? by : '';
app.insertAdjacentHTML('beforeend', `<nav class="sub-tabs find-tabs" aria-label="探し方">${MODES.map(([key, label]) =>
  `<a href="./${key ? `?by=${key}` : ''}"${key === mode ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`);
app.append(box);

let seq = 0;

function showError(target, retry) {
  target.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
  target.querySelector('#retry').addEventListener('click', retry);
}

// ---- 検索結果(?q=) ----

async function renderSearch() {
  const mine = ++seq;
  const pref = prefSelect.value;
  box.innerHTML = '<p class="state">読み込み中...</p>';
  let result;
  try {
    result = await search(query, pref);
  } catch (error) {
    console.error(error);
    if (mine === seq) showError(box, renderSearch);
    return;
  }
  if (mine !== seq) return;
  const { hits, byMachine } = result;
  const back = '<a class="day-link" href="./">県・市区から探す →</a>';
  if (!hits.length) {
    box.innerHTML = `${back}<p class="state">「${escapeHtml(query)}」に当てはまる店はありません</p>`;
    return;
  }
  box.innerHTML = `${back}<h2 class="list-title">「${escapeHtml(query)}」の店</h2>
    <p class="list-sub">${hits.length}店・${escapeHtml(pref)}が先${byMachine ? '・台数が多い順' : '・店名順'}</p>`;
  moreList(box, hits, resultItem, LIST_STEP);
}

// ---- 県 → 市区 → 店 ----

let loading;
function loadStores() {
  loading ||= (async () => {
    const [rows, numbers, index] = await Promise.all([fetchAllStores(), fetchStoreNumbers(), loadIndex()]);
    if (!Object.keys(numbers).length) throw new Error('store_no.json');
    const wards = new Map(index.stores.map((s) => [s.no, s.ward]));
    return rows.map((row) => {
      const no = numbers[row.slug];
      const ward = wards.get(no) || row.ward || '';
      return { ...row, no, ward, nameKey: fold(row.name), areaKey: fold(`${row.pref || ''}${ward}`) };
    }).sort((a, b) => a.name.localeCompare(b.name, 'ja'));
  })();
  loading.catch(() => { loading = undefined; });
  return loading;
}

const wardKey = (store) => store.ward || NONE;
const wardLabel = (key) => (key === NONE ? '市区の登録なし' : key);

// [市区, 店数] を店が多い順に。市区が分からない店は最後
function wardCounts(stores) {
  const counts = new Map();
  for (const s of stores) counts.set(wardKey(s), (counts.get(wardKey(s)) || 0) + 1);
  return [...counts].sort((a, b) => Number(a[0] === NONE) - Number(b[0] === NONE)
    || b[1] - a[1] || a[0].localeCompare(b[0], 'ja'));
}

// 周年日と特定日(無料の固定情報だけ)
function daysHtml({ anniversary_date: anniv, event_days: events }) {
  const parts = [];
  if (anniv) parts.push(`🎉 周年 ${anniv.split('-').map(Number).join('/')}`);
  const patterns = (events || '').split(/[、,]/).map((s) => s.trim()).filter((s) => s && s !== '情報募集中');
  if (patterns.length) parts.push(`📅 ${patterns.join('・')}`);
  return parts.length ? `<span class="result__area">${escapeHtml(parts.join(' / '))}</span>` : '';
}

// 店番号がまだ無い店は店ページが無いので、押せない見た目で出す
function storeRow(store) {
  const tag = store.no ? 'a' : 'div';
  return `<${tag} class="result${store.no ? '' : ' result--off'}"${store.no ? ` href="${storeUrl(store.no)}"` : ''}>
    <span class="result__name">${escapeHtml(store.name)}</span>
    ${store.ward ? `<span class="result__area">${escapeHtml(store.ward)}</span>` : ''}${daysHtml(store)}
  </${tag}>`;
}

const param = (name) => new URLSearchParams(location.search).get(name) || '';

function setUrl(values, push = false) {
  const url = new URL(location.href);
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  history[push ? 'pushState' : 'replaceState'](null, '', url);
}

// 選んでいる県の中の表示(市区の選択 / 店の一覧 / 絞り込みの結果)
function renderStep(stores, step, input) {
  const pref = prefSelect.value;
  const wards = wardCounts(stores);
  // URL の市区が今の県に無ければ、市区の選択を出す
  const asked = param('ward');
  const ward = asked === ALL || wards.some(([key]) => key === asked) ? asked : '';
  const one = ward && ward !== ALL;
  const inWard = one ? stores.filter((s) => wardKey(s) === ward) : stores;
  const place = one ? `${pref} ${wardLabel(ward)}` : pref;
  input.placeholder = one ? `${wardLabel(ward)}の店名で絞り込む` : `${pref}の店名・市区で絞り込む`;
  const tokens = tokensOf(input.value);

  step.innerHTML = ward ? '<button type="button" class="back-button">← 市区を選び直す</button>' : '';
  step.querySelector('.back-button')?.addEventListener('click', () => {
    input.value = '';
    setUrl({ ward: '', k: '' }, true);
    renderStep(stores, step, input);
  });

  if (tokens.length || ward) {
    const hits = tokens.length
      ? inWard.filter((s) => tokens.every((t) => s.nameKey.includes(t) || s.areaKey.includes(t)))
      : inWard;
    step.insertAdjacentHTML('beforeend', hits.length
      ? `<h2 class="list-title">${escapeHtml(place)}の店</h2><p class="list-sub" data-count="${hits.length}">${hits.length}店・店名順</p>`
      : `<p class="state" data-count="0">${escapeHtml(place)}に当てはまる店はありません</p>`);
    if (hits.length) moreList(step, hits, storeRow, LIST_STEP);
    return;
  }

  step.insertAdjacentHTML('beforeend', `<h2 class="chip-title">② 市区を選ぶ(${escapeHtml(pref)} ${stores.length}店・店が多い順)</h2>
    <button type="button" class="more-button all-button" data-ward="${ALL}">${escapeHtml(pref)}の全部の店(${stores.length}店)</button>
    <div class="chips chips--ward">${wards.map(([key, count]) => `<button type="button" data-ward="${escapeHtml(key)}">${escapeHtml(wardLabel(key))}<small>${count}店</small></button>`).join('')}</div>`);
  for (const button of step.querySelectorAll('button[data-ward]')) {
    button.addEventListener('click', () => {
      setUrl({ ward: button.dataset.ward }, true);
      renderStep(stores, step, input);
      input.scrollIntoView({ block: 'start' });
    });
  }
}

async function renderBrowse() {
  const mine = ++seq;
  box.innerHTML = '<p class="state">読み込み中...</p>';
  let all;
  try {
    all = await loadStores();
  } catch (error) {
    console.error(error);
    if (mine === seq) showError(box, renderBrowse);
    return;
  }
  if (mine !== seq) return;
  const pref = prefSelect.value;
  const stores = all.filter((s) => s.pref === pref);
  const prefs = [...prefSelect.options].map((o) => o.value);

  box.innerHTML = `<h2 class="chip-title">① 県を選ぶ</h2>
    <div class="chips chips--pref">${prefs.map((p) => `<button type="button" data-pref="${p}" aria-pressed="${p === pref}">${p}<small>${all.filter((s) => s.pref === p).length}店</small></button>`).join('')}</div>
    <input type="search" class="filter" aria-label="一覧を店名・市区で絞り込む" autocomplete="off" enterkeyhint="done">
    <div class="step"></div>`;
  const input = box.querySelector('.filter');
  const step = box.querySelector('.step');
  input.value = param('k');
  input.addEventListener('input', () => {
    setUrl({ k: input.value.trim() });
    renderStep(stores, step, input);
  });
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
  for (const button of box.querySelectorAll('button[data-pref]')) {
    button.addEventListener('click', () => {
      if (button.dataset.pref === prefSelect.value) return;
      prefSelect.value = button.dataset.pref;
      prefSelect.dispatchEvent(new Event('change')); // 保存と prefchange は nav.js
    });
  }
  renderStep(stores, step, input);
}

// ---- 機種で / シリーズで(置いている店は全部無料) ----

const KIND = mode === 'series' ? 'シリーズ' : '機種';

// 選んだ県で、その機種(ids)を置いている店と台数。台数が多い順
function holders(index, ids, pref) {
  const wanted = new Set(ids);
  return index.stores.filter((s) => s.pref === pref).map((store) => {
    const machines = [];
    for (let i = 0; i < store.units.length; i += 2) {
      if (wanted.has(store.units[i])) machines.push({ name: index.machines[store.units[i]].name, count: store.units[i + 1] });
    }
    machines.sort((a, b) => b.count - a.count);
    return { store, machines, total: machines.reduce((sum, m) => sum + m.count, 0) };
  }).filter((h) => h.machines.length)
    .sort((a, b) => b.total - a.total || a.store.name.localeCompare(b.store.name, 'ja'));
}

async function renderMachines() {
  const mine = ++seq;
  box.innerHTML = '<p class="state">読み込み中...</p>';
  let index;
  try {
    index = await loadIndex();
  } catch (error) {
    console.error(error);
    if (mine === seq) showError(box, renderMachines);
    return;
  }
  if (mine !== seq) return;
  const pref = prefSelect.value;
  const items = mode === 'series' ? index.series : index.machines.map((m, i) => ({ name: m.name, ids: [i] }));
  const chosen = items.find((item) => item.name === param('m'));

  if (chosen) {
    const hits = holders(index, chosen.ids, pref);
    const rank = new URL('../ranking/', location.href);
    rank.hash = `${mode}/${encodeURIComponent(chosen.name)}`;
    box.innerHTML = `<button type="button" class="back-button">← ${KIND}を選び直す</button>
      <h2 class="list-title">${escapeHtml(chosen.name)}がある店</h2>
      <p class="list-sub">${escapeHtml(pref)}・${hits.length}店・台数が多い順</p>
      ${hits.length ? `<a class="day-link" href="${escapeHtml(rank.href)}">強い店ランキング →</a>` : ''}`;
    box.querySelector('.back-button').addEventListener('click', () => {
      setUrl({ m: '' }, true);
      renderMachines();
    });
    moreList(box, hits, resultItem, LIST_STEP);
    return;
  }

  // 置いている店が多い順の一覧
  const counted = items.map((item) => ({ ...item, stores: holders(index, item.ids, pref).length, key: fold(item.name) }))
    .filter((item) => item.stores)
    .sort((a, b) => b.stores - a.stores || a.name.localeCompare(b.name, 'ja'));
  box.innerHTML = `<h2 class="chip-title">${KIND}を選ぶ(${escapeHtml(pref)}・置いている店が多い順)</h2>
    <input type="search" class="filter" aria-label="${KIND}名で絞り込む" placeholder="${KIND}名で絞り込む" autocomplete="off" enterkeyhint="done">
    <div class="step"></div>`;
  const input = box.querySelector('.filter');
  const step = box.querySelector('.step');
  const draw = () => {
    const tokens = tokensOf(input.value);
    const shown = counted.filter((item) => tokens.every((t) => item.key.includes(t)));
    step.innerHTML = shown.length ? '' : `<p class="state">当てはまる${KIND}はありません</p>`;
    if (shown.length) {
      moreList(step, shown, (item) => `<button type="button" class="result result--pick" data-name="${escapeHtml(item.name)}">
        <span class="result__name">${escapeHtml(item.name)}</span><span class="result__area">${item.stores}店 →</span></button>`, LIST_STEP);
    }
  };
  input.addEventListener('input', draw);
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
  step.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-name]');
    if (!button) return;
    setUrl({ m: button.dataset.name }, true);
    renderMachines();
    window.scrollTo(0, 0);
  });
  draw();
}

if (mode) {
  document.addEventListener('prefchange', renderMachines);
  window.addEventListener('popstate', renderMachines);
  renderMachines();
} else if (query) {
  document.getElementById('q').value = query;
  document.addEventListener('prefchange', renderSearch);
  renderSearch();
} else {
  document.addEventListener('prefchange', () => {
    setUrl({ ward: '', k: '' });
    renderBrowse();
  });
  window.addEventListener('popstate', renderBrowse);
  renderBrowse();
}
