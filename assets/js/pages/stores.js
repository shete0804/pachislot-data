// geoHier3 (3階層: 地方 → 県(複数) → 市区町村(県が1つの時だけ・複数)。色と字の大きさは card.css の .lv1/.lv2/.lv3)
// ③ 店を探す: 地方 → 県(複数) → 市区町村(県が1つの時だけ・複数)の順に絞る一覧と、キーワードの絞り込み。
// 上部の検索窓で決定したとき(?q=)は、検索結果の全件を出す。
// 店と県は今のサイト(index.html)と同じ DB の stores。市区は店ページと同じ(検索辞書の市区 → 無ければ DB の ward)。
import { fetchAllStores, fetchDays, fetchStoreNumbers } from '../api.js';
import { showLoadError } from '../app-error.js';
import { moreList, recentGrade } from '../components.js';
import { pastAnniversaryDates, pastPatternDates, patternsForDate } from '../events.js';
import { escapeHtml, gradeBadge, loadOpenDates, nameText, openDates } from '../format.js';
import { tier } from '../tier.js';
import { currentPosition, distanceKm, kmText, nearRowHtml, nearStat } from '../geo.js';
import { strengthGrade } from '../rank.js';
import { byKana, fold, loadIndex, resultItem, search, storeUrl, termItem, termLinks, tokensOf } from '../search.js';

const ALL = 'all';   // 県の全部の店
const NONE = 'none'; // 市区が分からない店
const LIST_STEP = 20; // 「もっと見る」1回分
// 店数・件数の表示用。数でない(undefined・非数・空)ときは 0 にして、数でない値を画面に出さない。正常な数はそのまま
const safeNum = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);

// 地方 → 県。ヘッダーの県の選択肢にある県だけを出す(全国に広げても表だけ足せばよい)
const REGIONS = [
  ['北海道・東北', ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県']],
  ['関東', ['東京都', '神奈川県', '埼玉県', '千葉県', '茨城県', '栃木県', '群馬県']],
  ['甲信越・北陸', ['新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県']],
  ['東海', ['愛知県', '静岡県', '岐阜県', '三重県']],
  ['近畿', ['大阪府', '京都府', '兵庫県', '滋賀県', '奈良県', '和歌山県']],
  ['中国・四国', ['鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県']],
  ['九州・沖縄', ['福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県']],
];

const app = document.getElementById('app');
const prefSelect = document.getElementById('pref');
const query = (new URLSearchParams(location.search).get('q') || '').trim();
const box = document.createElement('section');
box.id = query ? 'results' : 'browse';

// 探し方の切替(店名 / 機種 / シリーズ)。?by=machine&m=機種名
const MODES = [['', '店名で'], ['machine', '機種で'], ['series', 'シリーズで']];
const by = new URLSearchParams(location.search).get('by');
const mode = by === 'machine' || by === 'series' ? by : '';
app.insertAdjacentHTML('beforeend', `<div class="tiers">${tier('kind', '探し方', `<nav class="sub-tabs find-tabs" aria-label="探し方">${MODES.map(([key, label]) =>
  `<a href="./${key ? `?by=${key}` : ''}"${key === mode ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>`)}</div>`);
app.append(box);

let seq = 0;
let syncing = false; // 県のボタンからヘッダーの県を合わせている間は prefchange で作り直さない

// 失敗表示は app-error.js の共通部品。ボタンの文字は「再試行」にして、押すと取り直す(読み込み中のまま止めない)
function showError(target, retry) {
  showLoadError(target, retry, '読み込めませんでした');
  const button = target.querySelector('button');
  if (button) button.textContent = '再試行';
}

// 返らない通信で「読み込み中…」のまま止めない。一定秒で失敗にして catch → showError(再試行)へ
const LOAD_TIMEOUT_MS = 15000;
function withTimeout(promise, ms = LOAD_TIMEOUT_MS) {
  let timer;
  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), ms);
  });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

// ---- 検索結果(?q=) ----

async function renderSearch() {
  const mine = ++seq;
  const pref = prefSelect.value;
  box.innerHTML = '<p class="state">読み込み中…</p>';
  let result;
  try {
    result = await withTimeout(search(query, pref));
  } catch (error) {
    console.warn(error); // 画面にエラー表示を出すので、監査の JS エラーには数えない
    if (mine === seq) showError(box, renderSearch);
    return;
  }
  if (mine !== seq) return;
  const { hits, byMachine } = result;
  if (byMachine) { // 見出しの「台数が多い順」どおりに並べる(選んだ県が先 → 台数が多い順 → 店名順。台数なしの店は後ろ)
    const other = (h) => Number(h.store.pref !== pref);
    hits.sort((a, b) => other(a) - other(b) || safeNum(b.total) - safeNum(a.total)
      || String(a.store.name || '').localeCompare(String(b.store.name || ''), 'ja'));
  }
  const back = `<a class="day-link" href="./">県・市区町村から探す</a>${termLinks(query).map(termItem).join('')}`;
  if (!hits.length) {
    box.innerHTML = termLinks(query).length ? back
      : `${back}<p class="state">「${escapeHtml(query)}」に当てはまる店はありません</p>`;
    return;
  }
  box.innerHTML = `${back}<h2 class="list-title">「${escapeHtml(query)}」の店</h2>
    <p class="list-sub">${safeNum(hits.length)}店${pref ? `・${escapeHtml(pref)}が先` : ''}${byMachine ? '・台数が多い順' : '・店名順'}</p>`;
  moreList(box, hits, resultItem, LIST_STEP);
}

// ---- 県 → 市区 → 店 ----

// 閉店の店(closed_stores.json の状態が「閉店」で始まるもの)の slug。読めない時は空
async function loadClosedSlugs() {
  try {
    const response = await fetch(new URL('../../closed_stores.json', import.meta.url));
    const json = response.ok ? await response.json() : {};
    return new Set(Object.keys(json).filter((k) => String(json[k]?.['状態'] || '').startsWith('閉店')));
  } catch {
    return new Set();
  }
}

let loading;
function loadStores() {
  loading ||= (async () => {
    const once = () => Promise.all([fetchAllStores({ withLocal: true }),fetchStoreNumbers(), loadIndex(), loadClosedSlugs()]);
    const [allRows, numbers, index, closed] = await once().catch(() => once()); // 失敗したら1回だけ取り直す(前回分は api.js が返す)
    if (!Object.keys(numbers).length) throw new Error('store_no.json');
    const rows = allRows.filter((row) => !closed.has(row.slug)); // 閉店の店は一覧・地図・近い順に出さない
    const wards = new Map(index.stores.map((s) => [s.no, s.ward]));
    return rows.map((row) => {
      const no = numbers[row.slug];
      const ward = wards.get(no) || row.ward || '';
      return { ...row, no, ward, nameKey: fold(row.name), areaKey: fold(`${row.pref || ''}${ward}`) };
    }).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ja')); // 店名が空でも落ちない
  })();
  loading.catch(() => { loading = undefined; });
  return loading;
}

const wardKey = (store) => store.ward || NONE;
const wardLabel = (key) => (key === NONE ? '市区町村の登録なし' : key);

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
  const [am, ad] = String(anniv || '').split('-').map(Number);
  if (am > 0 && ad > 0) parts.push('🎉 周年日あり'); // 周年は月日を書かない(決まり)。形が崩れた日付は出さない
  const patterns = String(events || '').split(/[、,]/).map((s) => s.trim()).filter((s) => s && s !== '情報募集中');
  if (patterns.length) parts.push(`📅 ${patterns.join('・')}`);
  return parts.length ? `<span class="result__area">${escapeHtml(parts.join(' / '))}</span>` : '';
}

// 店番号がまだ無い店は店ページが無いので、押せない見た目で出す
function storeRow(store, withPref = false) {
  const tag = store.no ? 'a' : 'div';
  return `<${tag} class="result${store.no ? '' : ' result--off'}"${store.no ? ` href="${storeUrl(store.no)}"` : ''}>
    <span class="result__name">${nameText(store.name)}</span>
    ${store.ward ? `<span class="result__area">${escapeHtml(withPref ? [store.pref, store.ward].filter(Boolean).join(' ') : store.ward)}</span>` : ''}${daysHtml(store)}
  </${tag}>`;
}

// 新店情報: 開店日(日まで分かる店)が今日から90日以内の店。新しい順
const NEW_STORE_DAYS = 90;
function newStores(stores) {
  const opened = (s) => openDates.get(String(s.no)) || '';
  const age = (s) => (Date.now() - new Date(`${opened(s)}T00:00:00`).getTime()) / 86400000;
  return stores.filter((s) => opened(s).length === 10 && age(s) >= 0 && age(s) <= NEW_STORE_DAYS)
    .sort((a, b) => opened(b).localeCompare(opened(a)));
}

function newStoreRow(store) {
  const [, month, day] = openDates.get(String(store.no)).split('-').map(Number);
  return `<a class="result" href="${storeUrl(store.no)}">
    <span class="result__name">${nameText(store.name)}</span>
    <span class="result__area">${escapeHtml([store.ward, `${month}/${day}オープン`].filter(Boolean).join(' ・ '))}</span>
  </a>`;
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

// 選んでいる県の中の表示(市区町村の選択 / 店の一覧 / 絞り込みの結果)。
// 市区町村は県が1つの時だけ。URL の ward は選んだ市区町村のカンマ区切り(all = 県の全部)
function renderStep(storesIn, step, input, prefs) {
  const stores = Array.isArray(storesIn) ? storesIn : []; // 配列でなくても length は必ず数
  const single = prefs.length === 1;
  const pref = prefs.join('・');
  const wards = single ? wardCounts(stores) : [];
  const asked = param('ward').split(',').filter(Boolean);
  const all = single && asked.includes(ALL);
  const picked = single && !all ? asked.filter((key) => wards.some(([w]) => w === key)) : [];
  const inWard = picked.length ? stores.filter((s) => picked.includes(wardKey(s))) : stores;
  const place = picked.length ? `${pref} ${picked.map(wardLabel).join('・')}` : pref;
  input.placeholder = picked.length ? `${place}の店名で絞り込む` : `${pref}の店名${single ? '・市区町村' : ''}で絞り込む`;
  const tokens = tokensOf(input.value);
  const listed = !single || all || picked.length || tokens.length; // 一覧まで出すか(県が1つで市区町村が未選択の間は選択だけ)

  step.innerHTML = '';
  if (single) {
    const label = `市区町村(${escapeHtml(pref)} ${safeNum(stores.length)}店・店が多い順・複数選べる)`;
    step.insertAdjacentHTML('beforeend', `<div class="lv lv3 lv-city"><div class="tiers">${tier('area', label, `<button type="button" class="more-button all-button" data-ward="${ALL}" aria-pressed="${all}">${escapeHtml(pref)}の全部の店(${stores.length}店)</button>
      <div class="chips chips--ward">${wards.map(([key, rawCount]) => { const count = safeNum(rawCount); return `<button type="button" data-ward="${escapeHtml(key)}" aria-pressed="${picked.includes(key)}">${escapeHtml(wardLabel(key))}<small>${count}店</small></button>`; }).join('')}</div>`)}</div></div>`);
    for (const button of step.querySelectorAll('button[data-ward]')) {
      button.addEventListener('click', () => {
        const key = button.dataset.ward;
        const next = key === ALL ? (all ? [] : [ALL]) : (picked.includes(key) ? picked.filter((w) => w !== key) : [...picked, key]);
        setUrl({ ward: next.join(',') }, true);
        renderStep(stores, step, input, prefs);
      });
    }
  }

  if (!listed) return;
  const hits = tokens.length
    ? inWard.filter((s) => tokens.every((t) => s.nameKey.includes(t) || s.areaKey.includes(t)))
    : inWard;
  step.insertAdjacentHTML('beforeend', hits.length
    ? `<h2 class="list-title">${escapeHtml(place)}の店</h2><p class="list-sub" data-count="${safeNum(hits.length)}">${safeNum(hits.length)}店・店名順</p>`
    : `<p class="state" data-count="0">${escapeHtml(place)}に当てはまる店はありません</p>`);
  if (hits.length) moreList(step, hits, single ? storeRow : (store) => storeRow(store, true), LIST_STEP);
}

// ---- 地図と現在地から近い順(現在地は端末の中だけで使い、送らない) ----

// 座標が空文字・非数の店は距離が 非数 になるので、地図・近い順から外す(「非数km」を出さない)
// 日本の外・(0,0) の座標は入力ミスなので外す(地図が世界に引き伸ばされるのを防ぐ)
const hasPos = (s) => s.lat != null && s.lng != null && s.lat !== '' && s.lng !== ''
  && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng))
  && Number(s.lat) >= 20 && Number(s.lat) <= 46 && Number(s.lng) >= 122 && Number(s.lng) <= 154;

let leafletLoading;
function loadLeaflet() {
  leafletLoading ||= new Promise((resolve, reject) => {
    if (window.L) { resolve(window.L); return; }
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
    document.head.append(css);
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.onload = () => resolve(window.L);
    script.onerror = () => { leafletLoading = undefined; reject(new Error('leaflet')); };
    document.head.append(script);
  });
  return leafletLoading;
}

let activeMap = null;

function setupGeo(root, all, stores, pref) {
  const out = root.querySelector('.geo-box');
  const mapEl = root.querySelector('.geo-map');
  let here = null;
  let hereLayer = null;
  let map = null;
  let Lf = null;
  if (activeMap) { activeMap.remove(); activeMap = null; }
  let pendingView = false; // 地図の読み込み前に押された時、読み込み後に現在地へ合わせる
  let nearSeq = 0;
  const grades = new Map(); // slug → 強さ札(空は判定不能)
  const settled = new Set(); // 集計を試みて終わった店(札が取れなかった店は「該当なし」で出す)
  // 結果は pick3.js と同じ1行(ランク・平均差枚・回数・店名・距離)
  const nearRow = (item) => {
    const s = item.store;
    return nearRowHtml({ href: s.no ? storeUrl(s.no) : '', name: nameText(s.name), km: item.km, stat: grades.get(s.slug) || (settled.has(s.slug) ? nearStat([]) : undefined) });
  };

  // 強さ札の元記録は daylist.js と同じ(周年は過去の周年日、特定日は新しい順に6回分)。取れない・3回未満は札なし
  async function loadGrades(items) {
    const today = new Date();
    const plans = items.filter((i) => !grades.has(i.store.slug)).map(({ store }) => {
      const [m, d] = String(store.anniversary_date || '').split('-').map(Number);
      const anniv = m > 0 && d > 0 ? pastAnniversaryDates(new Date(today.getFullYear(), m - 1, d)) : [];
      return { slug: store.slug, dates: anniv.length ? anniv : pastPatternDates(patternsForDate(today), today, 18) }; // daylist.js と同じ全店集計(差枚が空の日を飛ばすため多めに読む)
    });
    const dates = [...new Set(plans.flatMap((p) => p.dates))];
    if (!plans.length || !dates.length) return false;
    const rows = await fetchDays(plans.map((p) => p.slug), dates);
    for (const p of plans) {
      const mine = new Set(p.dates);
      grades.set(p.slug, nearStat(rows.filter((r) => r.slug === p.slug && mine.has(r.date)).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))), strengthGrade));
    }
    return true;
  }

  async function locate() {
    const c = await currentPosition(); // 押すたびに取り直す(移動後に古い位置で近い順を出さない)。失敗時は前の位置を残す
    if (c?.latitude == null || c?.longitude == null || !Number.isFinite(Number(c.latitude)) || !Number.isFinite(Number(c.longitude))) throw new Error('badposition'); // 現在地が数でないと全店の距離が 非数 になる
    here = { lat: Number(c.latitude), lng: Number(c.longitude) };
    return here;
  }

  function drawHere(zoom) {
    if (!map || !here) { if (zoom) pendingView = true; return; }
    if (hereLayer) hereLayer.remove();
    hereLayer = Lf.circleMarker([here.lat, here.lng], { radius: 8, color: '#1a73e8', fillOpacity: 0.8 }).addTo(map).bindPopup('現在地');
    if (zoom) map.setView([here.lat, here.lng], 14);
  }

  let radius = 15; // 距離の初期値(km)。ボタンを押したあとにプルダウンで選ぶ
  const RADII = [1, 3, 5, 10, 15, 20, 30, 50];

  function drawNear() {
    const list = out.querySelector('.geo-list');
    const items = all.filter(hasPos).map((store) => ({ store, km: distanceKm(here.lat, here.lng, store.lat, store.lng) }))
      .filter((item) => Number.isFinite(item.km) && item.km <= radius)
      .sort((a, b) => a.km - b.km);
    const mine = ++nearSeq;
    const paint = () => {
      list.innerHTML = items.length ? `<p class="list-sub" data-count="${safeNum(items.length)}">${safeNum(items.length)}店・近い順</p>`
        : `<p class="state" data-count="0">${radius}km以内の店はありません</p>`;
      if (items.length) moreList(list, items, nearRow, LIST_STEP);
    };
    paint();
    // 読み込みに失敗した・40店より後ろ・記録の日が無い店が、いつまでも「集計中」にならないよう、終わったら「該当なし」にする
    loadGrades(items.slice(0, 40)).catch(() => false).then((changed) => {
      for (const { store } of items) if (!grades.has(store.slug)) settled.add(store.slug);
      if (mine === nearSeq) paint();
    });
  }

  async function showNear() {
    out.hidden = false;
    out.innerHTML = '<p class="state">現在地を確認中…</p>';
    try {
      await locate();
    } catch (error) {
      out.innerHTML = `<p class="state">現在地を取得できません${error?.code === 1 ? '(端末の位置情報の許可をご確認ください)' : error?.message === 'unsupported' ? '(この端末では使えません)' : error?.code === 3 ? '(時間内に取れませんでした。もう一度押してください)' : '(もう一度押してください)'}</p>`;
      return;
    }
    drawHere(true);
    out.innerHTML = `<h2 class="list-title">📍 現在地から近い順</h2><label class="geo-radius">距離 <select aria-label="距離">${RADII.map((r) => `<option value="${r}"${r === radius ? ' selected' : ''}>${r}km</option>`).join('')}</select>以内</label><div class="geo-list"></div>`;
    out.querySelector('select').addEventListener('change', (event) => {
      radius = Number(event.target.value) || 15;
      drawNear();
    });
    drawNear();
    // 地図の下半分(現在地の点)・距離の選択・一覧1枚目が同じ画面に入る位置まで送る。送り過ぎて地図を画面外に出さない
    const mapBox = mapEl.getBoundingClientRect();
    const first = out.querySelector('.card');
    const bottom = (first || out.querySelector('.geo-list') || out).getBoundingClientRect().bottom;
    const nav = parseFloat(getComputedStyle(document.body).paddingBottom) > 0 && window.innerWidth < 768 ? 70 : 0; // 下の固定ナビ分
    const toShowFirst = bottom - (window.innerHeight - nav) + 12; // 一覧1枚目の下端が見えるまでの送り量
    const maxKeepMap = mapBox.top + mapBox.height / 2; // これ以上送ると地図の下半分が上に消える
    const delta = Math.max(0, Math.min(toShowFirst, maxKeepMap));
    window.scrollTo({ top: window.scrollY + delta, behavior: 'smooth' });
  }

  loadLeaflet().then((L) => {
    if (!mapEl.isConnected) return;
    Lf = L;
    map = L.map(mapEl);
    activeMap = map;
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
    const points = [];
    for (const st of stores.filter(hasPos)) {
      const marker = L.marker([st.lat, st.lng], {
        icon: L.divIcon({ className: 'geo-pin', html: '<span></span>', iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -11] }),
        keyboard: false,
      }).addTo(map);
      const name = nameText(st.name);
      marker.bindPopup(`${st.no ? `<a href="${storeUrl(st.no)}">${name}</a>` : name}<br>${escapeHtml(st.ward || '')}`);
      points.push([st.lat, st.lng]);
    }
    if (points.length) map.fitBounds(points, { padding: [20, 20], maxZoom: 14 });
    else map.setView([35.68, 139.76], 10);
    drawHere(pendingView);
    pendingView = false;
  }).catch((error) => { // 読み込み失敗も、描画中の例外も、地図枠に出す(一覧と現在地の検索は動かし続ける)
    console.warn(error); // 画面にエラー表示を出すので、監査の JS エラーには数えない
    if (mapEl.isConnected) mapEl.innerHTML = '<p class="state">地図を読み込めませんでした</p>';
  });

  root.addEventListener('click', (event) => {
    if (event.target.closest('button[data-geo]')) showNear();
  });
}

const regionOf = (pref) => (REGIONS.find(([, list]) => list.includes(pref)) || [])[0] || '';

// 選んでいる県(複数)。URL の p(カンマ区切り)→ 無ければヘッダーの県
function selectedPrefs(options) {
  const asked = param('p').split(',').filter((p) => options.includes(p));
  return asked.length ? asked : [prefSelect.value || options.find(Boolean) || '']; // 県の選択が空でも「の店名で…」にならないよう先頭の県にする
}

async function renderBrowse() {
  const mine = ++seq;
  box.innerHTML = '<p class="state">読み込み中…</p>';
  let all;
  try {
    [all] = await withTimeout(Promise.all([loadStores(), loadOpenDates()]));
  } catch (error) {
    loading = undefined; // 固まった読み込みを使い回さず、再試行で取り直す
    console.warn(error); // 画面にエラー表示を出すので、監査の JS エラーには数えない
    if (mine === seq) showError(box, renderBrowse);
    return;
  }
  if (mine !== seq) return;
  const options = [...prefSelect.options].map((o) => o.value);
  const prefs = selectedPrefs(options);
  const regions = REGIONS.map(([name, list]) => [name, list.filter((p) => options.includes(p))]).filter(([, list]) => list.length);
  const count = (list) => all.filter((s) => list.includes(s.pref)).length;
  const guess = regionOf(prefs[0]);
  // 地方が決まらない県(表に無い県)でも「県(・複数選べる)」と空欄にならないよう、先頭の地方に寄せる
  const region = regions.some(([name]) => name === param('r')) ? param('r') : (regions.some(([name]) => name === guess) ? guess : (regions[0]?.[0] || ''));
  const regionPrefs = (regions.find(([name]) => name === region) || [, []])[1];
  const stores = all.filter((s) => prefs.includes(s.pref));
  const picks = (name) => prefs.filter((p) => (regions.find(([r]) => r === name) || [, []])[1].includes(p)).length; // 地方が見つからなくても落ちない

  const mapBlock = `<section class="geo-panel" aria-labelledby="map-heading"><h2 class="geo-panel__title" id="map-heading">🗺 地図で探す<small>${escapeHtml(prefs.join('・'))}・地図に載る ${safeNum(stores.filter(hasPos).length)}店 / 全${safeNum(stores.length)}店</small></h2>
    <div class="geo-map"></div>
    <div class="geo-tools"><button type="button" class="geo-here" data-geo="near">📍 現在地から探す</button></div>
    <div class="geo-box" hidden aria-live="polite"></div></section>`;
  const fresh = newStores(stores);
  const newBlock = fresh.length ? '<section class="new-stores"><h2 class="list-title">🆕 新店情報</h2><p class="list-sub">開店日の新しい順</p></section>' : '';
  box.innerHTML = `${newBlock}${mapBlock}<div class="lv lv1 lv-region"><div class="tiers">${tier('region', '地方', `<div class="chips chips--region">${regions.map(([name, list]) => `<button type="button" data-region="${name}" aria-pressed="${name === region}">${name}<small>${safeNum(picks(name)) ? `選択中${safeNum(picks(name))}県 / ` : ''}地方全体${safeNum(count(list))}店</small></button>`).join('')}</div>`)}</div></div>
    <div class="lv lv2 lv-pref"><div class="tiers">${tier('cond', `県(${escapeHtml(region)}・複数選べる)`, `<div class="chips chips--pref">${regionPrefs.map((p) => `<button type="button" data-pref="${p}" aria-pressed="${prefs.includes(p)}">${p}<small>${safeNum(count([p]))}店</small></button>`).join('')}</div>`)}</div></div>
    <input type="search" class="filter" aria-label="一覧を店名・市区町村で絞り込む" autocomplete="off" enterkeyhint="done">
    <div class="step"></div>`;
  if (fresh.length) moreList(box.querySelector('.new-stores'), fresh, newStoreRow, LIST_STEP);
  setupGeo(box.querySelector('.geo-panel'), all, stores, prefs.join('・'));
  const input = box.querySelector('.filter');
  const step = box.querySelector('.step');
  input.value = param('k');
  input.addEventListener('input', () => {
    setUrl({ k: input.value.trim() });
    renderStep(stores, step, input, prefs);
  });
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') input.blur(); });
  for (const button of box.querySelectorAll('button[data-region]')) {
    button.addEventListener('click', () => {
      setUrl({ r: button.dataset.region }, true);
      renderBrowse();
    });
  }
  for (const button of box.querySelectorAll('button[data-pref]')) {
    button.addEventListener('click', () => {
      const pref = button.dataset.pref;
      const next = prefs.includes(pref) ? prefs.filter((p) => p !== pref) : [...prefs, pref];
      if (!next.length) return; // 県は最低1つ残す
      // 県が変わると市区町村の選択は意味が変わるので外す。県が1つになったらヘッダーの県も合わせる
      setUrl({ p: next.length > 1 ? next.join(',') : '', ward: '', k: '', r: region }, true);
      if (next.length === 1 && next[0] !== prefSelect.value) {
        syncing = true;
        prefSelect.value = next[0];
        prefSelect.dispatchEvent(new Event('change')); // 保存は nav.js
        syncing = false;
      }
      renderBrowse();
    });
  }
  renderStep(stores, step, input, prefs);
}

// ---- 機種で / シリーズで(置いている店は全部無料) ----

const KIND = mode === 'series' ? 'シリーズ' : '機種';

// 選んだ県で、その機種(ids)を置いている店と台数。台数が多い順
function holders(index, ids, pref) {
  const wanted = new Set(ids);
  return index.stores.filter((s) => s.pref === pref).map((store) => {
    const machines = [];
    const units = Array.isArray(store.units) ? store.units : []; // 台数の表が無い店があっても落ちない
    for (let i = 0; i < units.length; i += 2) {
      if (wanted.has(units[i]) && index.machines[units[i]] && Number(units[i + 1]) > 0) machines.push({ name: index.machines[units[i]].name, count: Number(units[i + 1]) });
    }
    machines.sort((a, b) => b.count - a.count);
    return { store, machines, total: machines.reduce((sum, m) => sum + m.count, 0) };
  }).filter((h) => h.machines.length)
    .sort((a, b) => b.total - a.total || String(a.store.name || '').localeCompare(String(b.store.name || ''), 'ja'));
}

async function renderMachines() {
  const mine = ++seq;
  box.innerHTML = '<p class="state">読み込み中…</p>';
  let index;
  try {
    index = await withTimeout(loadIndex());
  } catch (error) {
    console.warn(error); // 画面にエラー表示を出すので、監査の JS エラーには数えない
    if (mine === seq) showError(box, renderMachines);
    return;
  }
  if (mine !== seq) return;
  const pref = prefSelect.value || [...prefSelect.options].map((o) => o.value).find(Boolean) || ''; // 県が空でも「・0店」にしない
  const items = mode === 'series' ? index.series : index.machines.map((m, i) => ({ name: m.name, ids: [i] }));
  const chosen = items.find((item) => item.name === param('m'));

  if (chosen) {
    const hits = holders(index, chosen.ids, pref);
    const rank = new URL('../ranking/', location.href);
    rank.hash = `${mode}/${encodeURIComponent(chosen.name)}`;
    box.innerHTML = `<button type="button" class="back-button">← ${KIND}を選び直す</button>
      <h2 class="list-title">${escapeHtml(chosen.name)}がある店</h2>
      <p class="list-sub">${escapeHtml(pref)}・${safeNum(hits.length)}店・台数が多い順</p>
      ${hits.length ? `<a class="day-link" href="${escapeHtml(rank.href)}">強い店ランキング</a>` : ''}`;
    box.querySelector('.back-button').addEventListener('click', () => {
      setUrl({ m: '' }, true);
      renderMachines();
    });
    if (hits.length) moreList(box, hits, resultItem, LIST_STEP);
    else box.insertAdjacentHTML('beforeend', `<p class="state">${escapeHtml(pref)}に${escapeHtml(chosen.name)}がある店はありません</p>`);
    return;
  }

  // あいうえお順の一覧
  const counted = items.map((item) => { const h = holders(index, item.ids, pref); return { ...item, stores: h.length, units: h.reduce((sum, x) => sum + x.total, 0), key: fold(item.name) }; })
    .filter((item) => item.stores)
    .sort((a, b) => byKana(a.name, b.name));
  box.innerHTML = `<div class="tiers">${tier('cond', `${KIND}(${escapeHtml(pref)}・あいうえお順)`, `<input type="search" class="filter" aria-label="${KIND}名で絞り込む" placeholder="${KIND}名で絞り込む" autocomplete="off" enterkeyhint="done">`)}</div>
    <div class="step"></div>`;
  const input = box.querySelector('.filter');
  const step = box.querySelector('.step');
  const draw = () => {
    const tokens = tokensOf(input.value);
    const shown = counted.filter((item) => tokens.every((t) => item.key.includes(t)));
    step.innerHTML = shown.length ? '' : `<p class="state">当てはまる${KIND}はありません</p>`;
    if (shown.length) {
      moreList(step, shown, (item) => `<button type="button" class="result result--pick" data-name="${escapeHtml(item.name)}">
        <span class="result__name">${escapeHtml(item.name)}</span><span class="result__area">${safeNum(item.units)}台・${safeNum(item.stores)}店 →</span></button>`, LIST_STEP, mode === 'series' ? 'シリーズ' : '機種');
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
  const qInput = document.getElementById('q'); // 検索窓が無いページでも落ちない
  if (qInput) qInput.value = query;
  document.addEventListener('prefchange', renderSearch);
  renderSearch();
} else {
  document.addEventListener('prefchange', () => {
    if (syncing) return;
    setUrl({ p: '', r: '', ward: '', k: '' }); // ヘッダーで県を変えたら、その県1つに戻す
    renderBrowse();
  });
  window.addEventListener('popstate', renderBrowse);
  renderBrowse();
}
