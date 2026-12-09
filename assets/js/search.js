// 上部の検索窓。店名・市区・機種名で探して店ページへ移る。
// 辞書は build_v2.py が作る assets/search_index.json(最初に検索窓へ触れたときだけ読む)。
import { escapeHtml } from './format.js';

const INDEX_URL = new URL('../search_index.json', import.meta.url);
const STORES_URL = new URL('../../stores/', import.meta.url);
const SUGGEST_ROWS = 8;

// 全角半角・大文字小文字・ひらがなカタカナ・空白と中点の違いを無視する
export const fold = (text) => String(text).normalize('NFKC').toLowerCase()
  .replace(/[\s・]/g, '')
  .replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));

// あいうえお順の比較。先頭の「L」「スマスロ」「パチスロ」などの付き物を外して読みで並べる(漢字は読みが無いので後ろ)
const SORT_HEAD = /^(?:l|p|s|スマスロ|パチスロ|スロット|スマパチ|パチンコ|新台|e|ぱちんこ)+(?=.)/;
export const sortKey = (name) => {
  const key = fold(name).replace(SORT_HEAD, '').replace(/^[^0-9a-zァ-ヶ一-鿿]+/, '');
  return key || fold(name);
};
const COLLATOR = new Intl.Collator('ja');
export const byKana = (a, b) => COLLATOR.compare(sortKey(a), sortKey(b)) || COLLATOR.compare(a, b);

let loading;
export function loadIndex() {
  loading ||= (async () => {
    const res = await fetch(INDEX_URL);
    if (!res.ok) throw new Error(`search_index: ${res.status}`);
    const data = await res.json();
    return {
      machines: data.machines.map((name) => ({ name, key: fold(name) })),
      series: (data.series || []).map(([name, ids]) => ({ name, ids })),
      stores: data.stores.map(([no, name, pref, ward, units]) => (
        { no, name, pref, ward, units, nameKey: fold(name), areaKey: fold(pref + ward) })),
    };
  })();
  loading.catch(() => { loading = undefined; }); // 失敗したら次の入力で読み直す
  return loading;
}

export const tokensOf = (query) => query.normalize('NFKC').split(/\s+/).map(fold).filter(Boolean);

// 空白で区切った語がすべて当たる店。語ごとに 店名 → 市区 → 機種名 の順に当てる。
// 並び: 選んでいる県が先 → 店名で当たった店、市区、機種 → 機種はその台数が多い順
export async function search(query, pref) {
  const tokens = tokensOf(query);
  if (!tokens.length) return { hits: [], byMachine: false };
  const { machines, stores } = await loadIndex();
  const machineIds = tokens.map((t) => new Set(machines.flatMap((m, i) => (m.key.includes(t) ? [i] : []))));

  const hits = [];
  for (const store of stores) {
    let level = 0;
    const found = new Map(); // 機種番号 → 台数
    const ok = tokens.every((token, n) => {
      if (store.nameKey.includes(token)) return true;
      if (store.areaKey.includes(token)) {
        level = Math.max(level, 1);
        return true;
      }
      let hit = false;
      for (let i = 0; i < store.units.length; i += 2) {
        if (!machineIds[n].has(store.units[i])) continue;
        found.set(store.units[i], store.units[i + 1]);
        hit = true;
      }
      if (hit) level = 2;
      return hit;
    });
    if (!ok) continue;
    const list = [...found].sort((a, b) => b[1] - a[1]);
    hits.push({
      store,
      level,
      total: list.reduce((sum, [, count]) => sum + count, 0),
      machines: list.map(([i, count]) => ({ name: machines[i].name, count })),
    });
  }
  const other = (h) => Number(h.store.pref !== pref);
  hits.sort((a, b) => other(a) - other(b) || a.level - b.level || b.total - a.total
    || a.store.name.localeCompare(b.store.name, 'ja'));
  return { hits, byMachine: hits.some((h) => h.level === 2) };
}

export const storeUrl = (no) => new URL(`../../s/${no}/`, import.meta.url).href;

export function resultItem({ store, machines, total }) {
  const area = [store.pref, store.ward].filter(Boolean).join(' ');
  const machine = machines.length
    ? `<span class="result__machine">${escapeHtml(machines[0].name)}${machines.length > 1 ? ` ほか${machines.length - 1}機種` : ''} <b>${total}台</b></span>`
    : '';
  return `<a class="result" href="${storeUrl(store.no)}">
    <span class="result__name">${escapeHtml(store.name)}</span>
    ${area ? `<span class="result__area">${escapeHtml(area)}</span>` : ''}${machine}
  </a>`;
}

function attach(form) {
  const input = form.querySelector('input');
  const prefSelect = document.getElementById('pref');
  const box = document.createElement('div');
  box.className = 'suggest';
  box.hidden = true;
  form.append(box);

  let seq = 0;
  let current = { query: null, hits: [] };

  const close = () => {
    seq++;
    box.hidden = true;
  };

  async function suggest() {
    const mine = ++seq;
    const query = input.value;
    if (!tokensOf(query).length) {
      box.hidden = true;
      return;
    }
    let result;
    try {
      result = await search(query, prefSelect.value);
    } catch (error) {
      console.error(error);
      if (mine !== seq) return;
      box.innerHTML = '<p class="state">読み込めませんでした</p>';
      box.hidden = false;
      return;
    }
    if (mine !== seq) return; // 読み込み中に打ち足した
    current = { query, hits: result.hits };
    const all = new URL(STORES_URL);
    all.searchParams.set('q', query.trim());
    box.innerHTML = result.hits.length
      ? `${result.hits.slice(0, SUGGEST_ROWS).map(resultItem).join('')}
         ${result.hits.length > SUGGEST_ROWS ? `<a class="suggest__all" href="${escapeHtml(all.href)}">すべて見る(${result.hits.length}店) →</a>` : ''}`
      : '<p class="state">当てはまる店はありません</p>';
    box.hidden = false;
  }

  input.addEventListener('focus', () => loadIndex().catch(() => {}));
  input.addEventListener('input', suggest);
  input.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  document.addEventListener('pointerdown', (event) => { if (!form.contains(event.target)) close(); });
  document.addEventListener('prefchange', () => { if (!box.hidden) suggest(); });

  // 決定: 1店に決まるならその店へ。ほかは「店を探す」で全件を出す
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = input.value;
    if (!tokensOf(query).length) return;
    let hits = current.query === query ? current.hits : null;
    try {
      hits ||= (await search(query, prefSelect.value)).hits;
    } catch (error) {
      console.error(error);
    }
    if (hits?.length === 1) {
      location.assign(storeUrl(hits[0].store.no));
      return;
    }
    const url = new URL(STORES_URL);
    url.searchParams.set('q', query.trim());
    location.assign(url);
  });
}

const form = document.querySelector('.search-bar');
if (form) attach(form);
