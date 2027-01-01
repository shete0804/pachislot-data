// データベースが止まった・遅いときに使う、サイトに一緒に置いた公開データの控え(build_snapshot.py が公開のたびに作る)。
// 中身は未会員にも公開している値だけ。日別は直近約400日と、6年分の周年日。
const BASE = new URL('../snapshot/', import.meta.url);
const SLOW_MS = 7000; // これより返事が遅ければ控えを出す
const DOWN_MS = 120000; // 控えに切り替えたら、この間はデータベースに聞かない

let downUntil = 0;
export const dbDown = () => Date.now() < downUntil;

// live: データベースから読む。fromCopy: 控えから同じ形で返す(控えに無ければ null)
export async function orSnapshot(live, fromCopy) {
  if (dbDown()) return (await fromCopy()) ?? live();
  const running = live();
  running.catch(() => {}); // 控えを出した後の失敗は捨てる
  let timer;
  try {
    return await Promise.race([running, new Promise((_, reject) => { timer = setTimeout(reject, SLOW_MS, new Error('db slow')); })]);
  } catch (error) {
    if (/: 4\d\d$/.test(error.message)) throw error; // 聞き方の間違いは隠さない
    const copy = await fromCopy();
    if (copy == null) return running;
    console.warn(`データベースの代わりに控えを表示: ${error.message}`);
    downUntil = Date.now() + DOWN_MS;
    return copy;
  } finally {
    clearTimeout(timer);
  }
}

const files = new Map();
function file(name) {
  if (!files.has(name)) {
    files.set(name, fetch(new URL(name, BASE), { signal: AbortSignal.timeout(30000) })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((json) => {
        if (!json) files.delete(name); // 次は読み直す
        return json;
      }));
  }
  return files.get(name);
}

let storeRows;
async function allStores() {
  const json = await file('stores.json');
  if (!json) return null;
  storeRows ||= json.rows.map((row) => Object.fromEntries(json.cols.map((col, i) => [col, row[i]])));
  return storeRows;
}

export async function copyStoresByPref(pref) {
  const rows = (await allStores())?.filter((s) => s.pref === pref);
  return rows?.length ? rows : null;
}

export async function copyStoresBySlugs(slugs) {
  const wanted = new Set(slugs);
  const rows = (await allStores())?.filter((s) => wanted.has(s.slug));
  return rows?.length ? rows : null;
}

export async function copyLatestDate() {
  return (await file('stores.json'))?.latest || null;
}

// 指定した店の日別。dates(Set)を渡せばその日だけ。新しい順ではなく店ごとの日付順
export async function copyDays(slugs, dates) {
  const stores = await copyStoresBySlugs(slugs);
  if (!stores) return null;
  const byPref = await Promise.all([...new Set(stores.map((s) => s.pref))].map(async (pref) => [pref, await file(`days_${pref}.json`)]));
  if (byPref.some(([, json]) => !json)) return null;
  const days = new Map(byPref);
  const rows = [];
  for (const { slug, pref } of stores) {
    for (const [date, diff, g] of days.get(pref)[slug] || []) {
      if (dates && !dates.has(date)) continue;
      rows.push({ slug, date, avg_diff: diff, real_avg_diff: diff, avg_g: g });
    }
  }
  return rows;
}
