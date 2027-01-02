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

// 全国の店(stores_local.json)。無い・読めない時は [] を返す
let localRows;
async function localStores() {
  try {
    const json = await file('stores_local.json');
    if (!json || !Array.isArray(json.cols) || !Array.isArray(json.rows)) return [];
    localRows ||= json.rows.map((row) => Object.fromEntries(json.cols.map((col, i) => [col, row[i]])));
    return localRows;
  } catch {
    return [];
  }
}

export async function localStoresByPref(pref) {
  return (await localStores()).filter((s) => s.pref === pref);
}

export async function localStoresBySlugs(slugs) {
  const wanted = new Set(slugs);
  return (await localStores()).filter((s) => wanted.has(s.slug));
}

export async function copyStoresByPref(pref) {
  const [base, local] = await Promise.all([allStores(), localStoresByPref(pref)]);
  const rows = base?.filter((s) => s.pref === pref) || [];
  const have = new Set(rows.map((s) => s.slug));
  const all = [...rows, ...local.filter((s) => !have.has(s.slug))];
  return all.length ? all : null;
}

export async function copyStoresBySlugs(slugs) {
  const wanted = new Set(slugs);
  const rows = (await allStores())?.filter((s) => wanted.has(s.slug)) || [];
  const have = new Set(rows.map((s) => s.slug));
  const extra = (await localStoresBySlugs(slugs)).filter((s) => !have.has(s.slug));
  const all = [...rows, ...extra];
  return all.length ? all : null;
}

export async function copyLatestDate() {
  return (await file('stores.json'))?.latest || null;
}

// 指定した店の日別。dates(Set)を渡せばその日だけ。新しい順ではなく店ごとの日付順
export async function copyDays(slugs, dates) {
  const stores = await copyStoresBySlugs(slugs);
  if (!stores) return null;
  // 日別は県別ファイルだけ読む(全県は読まない)。snapshot_index.json に分けたファイル名があればそれを全部読む
  // 目録が読めた時は目録にある物だけ読む(無い県は取りに行かず空)。days_<県>.json の推測は目録が読めない時だけ
  const indexFile = await file('snapshot_index.json');
  const index = indexFile?.days || {};
  const byPref = await Promise.all([...new Set(stores.map((s) => s.pref))].map(async (pref) => {
    const listed = Array.isArray(index[pref]) && index[pref].length ? index[pref] : null;
    const names = listed || (indexFile?.days ? [] : [`days_${pref}.json`]);
    const parts = await Promise.all(names.map((name) => file(name)));
    return [pref, Object.assign({}, ...parts.filter(Boolean))]; // 読めないファイルは空として扱う
  }));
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

// 直近の順位(データベースの get_overall_ranking / get_recent_trend_ranking と同じ数え方)。pref が無ければ全県
export async function copyRanking(name, pref) {
  const slugs = (await allStores())?.filter((s) => !pref || s.pref === pref).map((s) => s.slug);
  const days = slugs?.length ? await copyDays(slugs) : null;
  if (!days) return null;
  const since = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10); // 日本の日付
  const [long, short] = [since(30), since(7)];
  const bySlug = new Map();
  for (const d of days) {
    if (d.date < long) continue;
    if (!bySlug.has(d.slug)) bySlug.set(d.slug, []);
    bySlug.get(d.slug).push(d);
  }
  const mean = (list) => (list.length ? Math.round((list.reduce((a, b) => a + b, 0) / list.length) * 10) / 10 : null);
  const values = (list) => list.map((d) => d.avg_diff).filter((v) => v != null);
  const rows = [...bySlug].map(([slug, list]) => {
    const all = values(list);
    if (name === 'get_overall_ranking') {
      const plus = all.filter((v) => v > 0);
      return all.length ? { slug, avg_diff: mean(all), avg_diff_positive: mean(plus), total_days: calcWinRate(list).days, win_days: calcWinRate(list).wins } : null;
    }
    const recent = values(list.filter((d) => d.date >= short));
    return recent.length >= 2 ? { slug, avg_short: mean(recent), avg_long: mean(all), diff: Math.round((mean(recent) - mean(all)) * 10) / 10 } : null;
  }).filter(Boolean);
  const key = name === 'get_overall_ranking' ? 'avg_diff' : 'diff';
  return rows.length ? rows.sort((a, b) => b[key] - a[key]) : null;
}
