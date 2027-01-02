// 上部の検索窓。店名・市区・機種名で探して店ページへ移る。
// 辞書は build_v2.py が作る assets/search_index.json(最初に検索窓へ触れたときだけ読む)。
import { escapeHtml, nameText } from './format.js';

const INDEX_URL = new URL('../search_index.json', import.meta.url);
const CLOSED_URL = new URL('../closed_stores.json', import.meta.url);
const STORES_URL = new URL('../../stores/', import.meta.url);
const SUGGEST_ROWS = 8;

// 全角半角・大文字小文字・ひらがなカタカナ・空白と中点の違いを無視する
export const fold = (text) => String(text ?? '').normalize('NFKC').toLowerCase()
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
    // 返ってこないと永久に待つので、一定秒(12秒)で打ち切って失敗にする(本体と body の読み込みの両方を含む)
    const LOAD_TIMEOUT_MS = 12000;
    const getJson = async (url) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), LOAD_TIMEOUT_MS);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        return { res, json: res.ok ? await res.json() : null };
      } finally {
        clearTimeout(timer);
      }
    };
    const { res, json } = await getJson(INDEX_URL);
    if (!res.ok) throw new Error(`search_index: ${res.status}`);
    const data = json;
    // 閉店の店(closed_stores.json の状態が「閉店」で始まるもの。キーは店名)は検索・機種の一覧に出さない。読めない時は除かない
    let closed = new Set();
    try {
      const { res: cr, json: cj } = await getJson(CLOSED_URL);
      if (cr.ok) {
        closed = new Set(Object.keys(cj).filter((k) => String(cj[k]?.['状態'] || '').startsWith('閉店')));
      }
    } catch { /* 読めなくても検索は動かす */ }
    data.stores = (data.stores || []).filter((s) => Array.isArray(s) && !closed.has(s[1])); // 行が壊れていても落ちない
    return {
      machines: (data.machines || []).map((name) => ({ name, key: fold(name) })),
      series: (data.series || []).map(([name, ids]) => ({ name, ids, key: fold(name) })),
      stores: data.stores.map(([no, name, pref, ward, units]) => (
        { no, name, pref, ward, units: units || [], nameKey: fold(name), areaKey: fold(`${pref ?? ''}${ward ?? ''}`) })),
    };
  })();
  loading.catch(() => { loading = undefined; }); // 失敗したら次の入力で読み直す
  return loading;
}

export const tokensOf = (query) => query.normalize('NFKC').split(/\s+/).map(fold).filter(Boolean);

// 「7のつく日」「毎月15日」「土曜日」「5月周年」「5/12」などの言葉 → 日付条件ページ(date/)の該当の条件。
// 言葉が全体に当てはまるときだけ(店名の一部としては探さない)。fold 済みの文字(ひらがなはカタカナ)で見る
const DATE_URL = new URL('../../date/', import.meta.url);
const WEEK = '日月火水木金土';
export function termLinks(query) {
  const key = fold(query);
  const links = [];
  const add = (hash, label) => links.push({ label, href: `${DATE_URL.href}#${hash}` });
  let m;
  if ((m = key.match(/^(\d)ノ?ツク[日ヒビ]?$/)) || (m = key.match(/^(\d)ノ日$/))) add(`nday/d${m[1]}`, `${m[1]}のつく日`);
  if ((m = key.match(/^毎月(\d{1,2})日?$/)) || (m = key.match(/^(\d{1,2})日$/))) {
    if (m[1] >= 1 && m[1] <= 31) add(`nday/m${Number(m[1])}`, `毎月${Number(m[1])}日`);
  }
  if ((m = key.match(/^([日月火水木金土])曜日?$/))) add(`week/w${WEEK.indexOf(m[1])}`, `${m[1]}曜日`);
  if ((m = key.match(/^(\d{1,2})月ノ?周年$/)) && m[1] >= 1 && m[1] <= 12) add(`anniv/${Number(m[1])}`, `${Number(m[1])}月の周年`);
  else if (key === '周年' || key === '周年日') add('anniv', '周年');
  if ((m = key.match(/^(\d{1,2})[/月](\d{1,2})日?$/))) {
    const [month, day] = [Number(m[1]), Number(m[2])];
    if (month >= 1 && month <= 12 && day >= 1 && day <= new Date(2024, month, 0).getDate()) {
      add(`date/${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}/0/0`, `${month}/${day}`); // 周年は月日を書かない決まりなので「の周年」を付けない
    }
  }
  return links;
}

export function termItem({ label, href }) {
  return `<a class="result" href="${escapeHtml(href)}">
    <span class="result__name">${escapeHtml(label)}</span>
    <span class="result__area">この日の店を日付条件で探す</span>
  </a>`;
}

// 空白で区切った語がすべて当たる店。語ごとに 店名 → 市区 → 機種名 の順に当てる。
// 並び: 選んでいる県が先 → 店名で当たった店、市区、機種 → 機種はその台数が多い順
export async function search(query, pref) {
  const tokens = tokensOf(query);
  if (!tokens.length) return { hits: [], byMachine: false };
  const { machines, series, stores } = await loadIndex();
  // 機種名に当たる機種 + シリーズ名に当たるシリーズの全機種(「沖スロ」のように機種名に無い言葉も通る)
  const machineIds = tokens.map((t) => new Set([
    ...machines.flatMap((m, i) => (m.key.includes(t) ? [i] : [])),
    ...series.filter((s) => s.key.includes(t)).flatMap((s) => s.ids || []),
  ]));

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
        if (!machines[store.units[i]]) continue; // 辞書に無い機種番号で落ちない
        found.set(store.units[i], Number(store.units[i + 1]) || 0);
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
    || String(a.store.name || '').localeCompare(String(b.store.name || ''), 'ja'));
  return { hits, byMachine: hits.some((h) => h.level === 2) };
}

export const storeUrl = (no) => new URL(`../../s/${no}/`, import.meta.url).href;

export function resultItem({ store, machines, total }) {
  const area = [store.pref, store.ward].filter(Boolean).join(' ');
  const machine = machines.length && Number(total) > 0 // 台数が0・非数なら「0台」「NaN台」を出さない
    ?`<span class="result__machine">${escapeHtml(machines[0].name)}${machines.length > 1 ? ` ほか${machines.length - 1}機種` : ''} <b>${total}台</b></span>`
    : '';
  const tag = store.no ? 'a' : 'div'; // 店番号が無い店は「s/undefined/」へ飛ばさず、押せない見た目で出す
  return `<${tag} class="result${store.no ? '' : ' result--off'}"${store.no ? ` href="${storeUrl(store.no)}"` : ''}>
    <span class="result__name">${nameText(store.name)}</span>
    ${area ? `<span class="result__area">${escapeHtml(area)}</span>` : ''}${machine}
  </${tag}>`;
}

function attach(form) {
  const input = form.querySelector('input');
  if (!input) return; // 入力欄が無い検索窓では何もしない
  const prefSelect = document.getElementById('pref') || { value: '' }; // 県の選択が無いページでも落ちない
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
    current = { query, pref: prefSelect.value, hits: result.hits };
    const all = new URL(STORES_URL);
    all.searchParams.set('q', query.trim());
    const terms = termLinks(query).map(termItem).join('');
    box.innerHTML = result.hits.length
      ? `${terms}${result.hits.slice(0, SUGGEST_ROWS).map(resultItem).join('')}
         ${result.hits.length > SUGGEST_ROWS ? `<a class="suggest__all" href="${escapeHtml(all.href)}">すべて見る(${result.hits.length}店)</a>` : ''}`
      : `${terms}<p class="state">当てはまる店はありません</p>`;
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
    let hits = current.query === query && current.pref === prefSelect.value ? current.hits : null; // 県を変えた後の古い結果を使わない
    try {
      hits ||= (await search(query, prefSelect.value)).hits;
    } catch (error) {
      console.error(error);
    }
    if (hits?.length === 1 && hits[0].store.no) {
      location.assign(storeUrl(hits[0].store.no));
      return;
    }
    const term = termLinks(query)[0];
    if (term && !hits?.length) { // 店に当たらない「7のつく日」などは日付条件のページへ
      location.assign(term.href);
      return;
    }
    const url = new URL(STORES_URL);
    url.searchParams.set('q', query.trim());
    location.assign(url);
  });
}

const form = document.querySelector('.search-bar');
if (form) attach(form);
