// Supabase の読み取りだけ。会員でない人は anon で公開の列だけを読む。
// 会員(auth.js の member)だけ、日別データを premium_days_view から合言葉つきで読む。
import { accessToken, client, member } from './auth.js';
import { copyDays, copyLatestDate, copyRanking, copyStoresByPref, copyStoresBySlugs as copyStoresBySlugsBase, dbDown, localStoresByPref, localStoresBySlugs, orSnapshot } from './snapshot.js';

// URL とキーは auth.js と同じもの(build_v2.py などがこのファイルから読むので、ここにも書く)
const SUPABASE_URL = 'https://batrdqucpbscmtbmkavr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_KclTRMvrCrk4dPfDPemYrw_wETpRi2n';

const PAGE_ROWS = 1000; // 1回の応答で返る行数の上限
const SLUGS_PER_REQUEST = 50; // 店名は日本語でURLが長くなるので分ける

// 同じ表・同じ条件の同時リクエストは1つにまとめる(終わったら外す。会員と未会員は token で別扱い)
const LOAD_FAILED_MESSAGE = '読み込めませんでした。再試行してください';
const inflight = new Map();
function select(table, params, token) {
  const id = `${table}?${new URLSearchParams(params)}|${token || ''}`;
  if (inflight.has(id)) return inflight.get(id);
  const promise = selectOnce(table, params, token).catch((error) => {
    error.displayMessage = LOAD_FAILED_MESSAGE; // 画面側はこの文言を出す(再読み込みを促す)
    throw error;
  }).finally(() => inflight.delete(id));
  inflight.set(id, promise);
  return promise;
}

// 成功した結果を localStorage に控え、失敗(timeout・5xx)したら前回の控えを返す。控えが無ければ元のエラーを投げる(画面側が「読み込めませんでした」を出す)
function saveStoresCache(key, rows) {
  const text = JSON.stringify(rows);
  try { sessionStorage.setItem(key, text); } catch { /* 容量・無効でも表示は続ける */ }
  try { localStorage.setItem(key, text); } catch { /* 容量・無効でも表示は続ける */ }
}
function loadStoresCache(key) {
  const readers = [() => sessionStorage.getItem(key), () => localStorage.getItem(key)];
  for (const read of readers) {
    try {
      const saved = JSON.parse(read());
      if (Array.isArray(saved) && saved.length) return saved;
    } catch { /* 次の保存先へ */ }
  }
  return null;
}
async function withSavedFallback(key, load) {
  try {
    const rows = await load();
    saveStoresCache(key, rows);
    return rows;
  } catch (error) {
    const saved = loadStoresCache(key);
    if (saved) return saved;
    throw error;
  }
}

async function selectOnce(table, params, token) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?${new URLSearchParams(params)}`;
  const headers = { apikey: SUPABASE_KEY };
  if (token) headers.Authorization = `Bearer ${token}`;
  // 時間切れ12秒(daylist.js の15秒の取り直しの前に止めて、古い通信を残さない)。5xx・時間切れ・通信失敗は最大3回まで再試行(待ちは 800ms, 1600ms, 2400ms)。4xx は即投げる
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      if (!res.ok) {
        const error = new Error(`${table}: ${res.status}`);
        error.retry = res.status >= 500;
        throw error;
      }
      return await res.json();
    } catch (error) {
      const retry = error.retry ?? true; // 時間切れ・通信失敗は再試行する
      if (!retry || attempt >= 3 || dbDown()) { // 控えを表示中は再試行で負荷を足さない
        if (error.name === 'AbortError') throw new Error(`${table}: timeout`);
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
    } finally {
      clearTimeout(timer);
    }
  }
}

// 日別データ。会員はマイナスの日の実数を avg_diff に入れて返すので、画面側は同じ計算でよい
// 未会員も public_days_view の real_avg_diff(server/free_minus_2026-12-13.sql)で実差枚を受け取る。
// その列がまだ本番に無い間(400)は、列なしで読み直す(avg_diff が null の日は非公開のまま)
let publicHasReal = true;
async function selectDays(params) {
  const withReal = { ...params, select: `${params.select},real_avg_diff` };
  let rows;
  if (member) {
    rows = await select('premium_days_view', withReal, await accessToken());
  } else if (publicHasReal) {
    try {
      rows = await select('public_days_view', withReal);
    } catch (error) {
      // 400(列なし)・500・timeout は、このページ表示の間は以後ずっと列なし(同じ500を繰り返さない)
      if (/: (400|5\d\d|timeout)$/.test(error.message)) publicHasReal = false;
    }
  }
  rows ??= await select('public_days_view', params); // real_avg_diff なしの再取得。これも失敗したら orSnapshot の控えへ
  // real_avg_diff は行に残す(store-parts.js の value() も avg_diff ?? real_avg_diff で読む)
  return rows.map((row) => ({ ...row, avg_diff: row.avg_diff ?? row.real_avg_diff }));
}

// in.(...) の値。店名にカンマやかっこがあっても壊れないように引用符で囲む
const inList = (values) => `in.(${values.map((v) => `"${String(v).replace(/["\\]/g, '\\$&')}"`).join(',')})`;

// 成功した店一覧は sessionStorage に残し、再取得が失敗したら前回の分を返す(stores: timeout で読み込み中のままになるのを防ぐ)
export async function fetchStores(pref) {
  const rows = await orSnapshot(() => fetchStoresLive(pref), () => copyStoresByPref(pref)).catch(() => []); // 控えも無ければ空配列
  try {
    // 公開DBに無い店(localStoresByPref)を足す。同じ slug は公開DB側を残す。読み込み失敗時は公開DBの結果のまま
    const local = await localStoresByPref(pref);
    const have = new Set(rows.map((s) => s.slug));
    const extra = (local || []).filter((s) => s && s.slug && !have.has(s.slug));
    return extra.length ? [...rows, ...extra] : rows;
  } catch {
    return rows;
  }
}
async function fetchStoresLive(pref) {
  const key = `stores_cache_v1:${pref}`;
  try {
    const rows = await select('stores', {
      select: 'slug,name,ward,anniversary_date,event_days,lottery_info',
      pref: `eq.${pref}`,
      order: 'slug',
    });
    try { sessionStorage.setItem(key, JSON.stringify(rows)); } catch { /* 容量・無効でも表示は続ける */ }
    return rows;
  } catch (error) {
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(key)); } catch { /* 保存分が無い・壊れている */ }
    if (Array.isArray(saved) && saved.length) return saved;
    throw error; // 保存分が無ければ orSnapshot の控えへ。控えも無ければ fetchStores が空配列にする
  }
}

// 県の店別180日集計(表 store_stats_180)。1000行ずつ最後まで読み、失敗時は前回の分(localStorage)を返す
export const fetchStoreStats180 = (pref) => withSavedFallback(`store_stats_180_cache_v1:${pref}`, async () => {
  const rows = [];
  for (;;) {
    const part = await select('store_stats_180', {
      select: 'slug,sample_count,total_days,win_days,win_rate,avg_diff,avg_diff_positive',
      pref: `eq.${pref}`, order: 'slug', limit: PAGE_ROWS, offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}).catch(() => []); // 500 で控えも無ければ空配列(店ページを止めない)

// 全県の店(今のサイトと同じく、1000行ずつ最後まで読む)
const ALL_PREFS = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '東京都', '神奈川県', '埼玉県', '千葉県', '茨城県', '栃木県', '群馬県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '愛知県', '静岡県', '岐阜県', '三重県', '大阪府', '京都府', '兵庫県', '滋賀県', '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'];
// 公開DBに無い店(控えの stores_local.json)。DB の読み込みと並べて読み、読めない・無い時は空(一覧を遅くも壊しもしない)
async function localStoresAll() {
  try {
    return (await Promise.all(ALL_PREFS.map((p) => localStoresByPref(p)))).flat();
  } catch {
    return [];
  }
}
// withLocal を true で呼んだ時だけ控えの店(stores_local.json)を足す。店の一覧(stores.js)だけが true。他の画面は読まない(控えが未公開でも404を出さない)
export async function fetchAllStores({ withLocal = false } = {}) {
  const [rows, local] = await Promise.all([fetchAllStoresDb(), withLocal ? localStoresAll() : []]);
  const have = new Set(rows.map((s) => s.slug));
  const extra = local.filter((s) => s && s.slug && !have.has(s.slug));
  return extra.length ? [...rows, ...extra] : rows;
}
const fetchAllStoresDb = () => withSavedFallback('all_stores_cache_v1', async () => {
  const rows = [];
  for (;;) {
    const part = await select('stores', {
      select: 'slug,name,pref,ward,anniversary_date,event_days,lat,lng',
      order: 'slug',
      limit: PAGE_ROWS,
      offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
});

// slug で店を返す控え。公開DB側の結果に local の店を足す(同じ slug は公開DB側を残す)。local の読み込みが失敗したら公開DB側のまま返す
export async function copyStoresBySlugs(slugs) {
  const base = await copyStoresBySlugsBase(slugs);
  try {
    const have = new Set((base || []).map((s) => s.slug));
    const extra = (await localStoresBySlugs(slugs)).filter((s) => !have.has(s.slug));
    const all = [...(base || []), ...extra];
    return all.length ? all : null;
  } catch {
    return base;
  }
}

// 指定した店だけ(お気に入りの一覧)
export const fetchStoresBySlugs = (slugs) => orSnapshot(() => fetchStoresBySlugsLive(slugs), () => copyStoresBySlugs(slugs));
async function fetchStoresBySlugsLive(slugs) {
  const parts = [];
  for (let i = 0; i < slugs.length; i += SLUGS_PER_REQUEST) {
    parts.push(select('stores', {
      select: 'slug,name,pref,ward,anniversary_date,event_days',
      slug: inList(slugs.slice(i, i + SLUGS_PER_REQUEST)),
    }));
  }
  return (await Promise.all(parts)).flat();
}

// 店ページの番号 {slug: 番号}(build_v2.py が作る)。読めなくても一覧は出せるので空にする
export async function fetchStoreNumbers() {
  try {
    const res = await fetch(new URL('../../store_no.json', import.meta.url));
    return res.ok ? await res.json() : {};
  } catch {
    return {};
  }
}

// ④ランキングの集計(読むだけの RPC を GET で呼ぶ)。1000行ずつ最後まで読む。
// order は付けない: 関数が返す順(直近30日=平均差枚の高い順、直近7日の好調=伸びの大きい順)をそのまま順位に使うので、金額の列は受け取らない
export const fetchRanking = (name, params, columns) => orSnapshot(() => fetchRankingLive(name, params, columns), () => copyRanking(name, params.target_pref));
async function fetchRankingLive(name, params, columns) {
  const rows = [];
  for (;;) {
    const part = await select(`rpc/${name}`, { ...params, select: columns, limit: PAGE_ROWS, offset: rows.length });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}

// ④日別: 公開データがあるいちばん新しい日('YYYY-MM-DD')
export const fetchLatestDate = () => orSnapshot(fetchLatestDateLive, copyLatestDate);
async function fetchLatestDateLive() {
  const [row] = await select('public_days_view', { select: 'date', order: 'date.desc', limit: 1 });
  return row?.date || '';
}

// ④日別: その日の全店の公開データ。1000行を超えるので最後まで読む
export async function fetchDayAll(date) {
  const rows = [];
  for (;;) {
    const part = await selectDays({
      select: 'slug,avg_diff,avg_g', date: `eq.${date}`, order: 'slug', limit: PAGE_ROWS, offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}

// ④日別の総差枚と勝率。今のサイトと同じ読み方(総差枚は日別のビューの列、勝率は全員に公開の day_win_stats)。
// 列や表が読めなくても日別の一覧は出せるので、空にする
const missingExtras = new Set(); // 表や列そのものが無いと分かったら、以後は問い合わせない
async function dayExtra(table, columns, date, token) {
  const rows = [];
  const key = `${table}:${columns}`;
  if (missingExtras.has(key)) return rows;
  try {
    for (;;) {
      const part = await select(table, { select: columns, date: `eq.${date}`, order: 'slug', limit: PAGE_ROWS, offset: rows.length }, token);
      rows.push(...part);
      if (part.length < PAGE_ROWS) return rows;
    }
  } catch (error) {
    console.warn(error);
    if (/: (400|404)$/.test(error.message)) missingExtras.add(key);
    return [];
  }
}
export const fetchDayTotals = async (date) => (member
  ? dayExtra('premium_days_view', 'slug,total_diff', date, await accessToken())
  : dayExtra('public_days_view', 'slug,total_diff', date));
export const fetchDayWins = (date) => dayExtra('day_win_stats', 'slug,unit_count,win_count', date);

// ランキングに添える稼働: 店ごとの「since 以降の平均G」の平均(Gが無い日・0の日は除く)。Map(slug → G)
export async function fetchAvgG(slugs, since) {
  const size = 30; // 1店31日以内 × 30店 < 1回の上限
  const requests = [];
  for (let i = 0; i < slugs.length; i += size) {
    requests.push(selectDays({ select: 'slug,avg_g', slug: inList(slugs.slice(i, i + size)), date: `gte.${since}`, limit: PAGE_ROWS }));
  }
  const sum = new Map();
  for (const r of (await Promise.all(requests)).flat()) {
    if (!r.avg_g || !Number.isFinite(Number(r.avg_g))) continue; // 文字・NaN の G数は足さない(「0123」「NaN」にならない)
    const t = sum.get(r.slug) || [0, 0];
    sum.set(r.slug, [t[0] + Number(r.avg_g), t[1] + 1]);
  }
  return new Map([...sum].map(([slug, [total, n]]) => [slug, Math.round(total / n)]));
}

// 指定した店×指定した日の公開データ。avg_diff が null の日は非公開(マイナス)。
// T2989: 店×日の in 検索は重く 500 になるので、1回の店数を小さく分け、失敗した束は半分に割って再試行する。
const DAYS_SLUGS_PER_REQUEST = 15;
async function fetchDaysChunk(slugs, dates) {
  try {
    return await selectDays({ select: 'slug,date,avg_diff', slug: inList(slugs), date: inList(dates) });
  } catch (error) {
    if (dbDown()) throw error; // 止まっている時に半分に割って聞き直さない
    if (slugs.length <= 1) {
      console.warn(error);
      return [];
    }
    const half = Math.ceil(slugs.length / 2);
    const parts = await Promise.all([fetchDaysChunk(slugs.slice(0, half), dates), fetchDaysChunk(slugs.slice(half), dates)]);
    return parts.flat();
  }
}
// T3046: 店が多いときは店ごとに分けず、日付だけで1日1回(1000行を超える日は続きのページ)読み、店で振り分ける。
const bulkByDate = new Map(); // 日付 → Promise(同じ日は1回だけ問い合わせ、失敗したら消して次は読み直す)
function fetchDaysBulkOne(date) {
  if (!bulkByDate.has(date)) {
    bulkByDate.set(date, fetchDaysBulkRaw(date).catch((error) => { bulkByDate.delete(date); throw error; }));
  }
  return bulkByDate.get(date);
}
async function fetchDaysBulkRaw(date) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_ROWS) {
    const part = await selectDays({ select: 'slug,date,avg_diff', date: `eq.${date}`, order: 'slug.asc', limit: PAGE_ROWS, offset });
    rows.push(...part);
    if (part.length < PAGE_ROWS || offset > PAGE_ROWS * 20) return rows;
  }
}
export async function fetchDaysBulk(slugs, dates) {
  const wanted = new Set(slugs);
  const parts = await Promise.all(dates.map((date) => fetchDaysBulkOne(date)));
  return parts.flat().filter((row) => wanted.has(row.slug));
}
export async function fetchDays(slugs, dates) {
  if (!slugs.length || !dates.length) return [];
  if (!member) {
    const merged = await fetchDaysCopyFirst(slugs, dates).catch((error) => {
      if (/: 4\d\d$/.test(error?.message || '')) throw error;
      return null;
    });
    if (merged) return merged;
  }
  return orSnapshot(() => fetchDaysLive(slugs, dates), () => copyDays(slugs, new Set(dates)));
}
// T3174: 未会員は控え(copyDays)を先に読み、DBには控えの最新日より新しい日と、控えに無い古い日だけ聞く。
// 控えが読めない時は null を返し、呼び出し側が従来のDB読みに戻る。DBへの同時読み込みは DAYS_DB_PARALLEL 本まで。
const DAYS_DB_PARALLEL = 4;
async function fetchDaysCopyFirst(slugs, dates) {
  const [copyAll, latest] = await Promise.all([copyDays(slugs), copyLatestDate()]);
  if (!copyAll || !latest) return null;
  const wanted = new Set(dates);
  const rows = copyAll.filter((r) => wanted.has(r.date));
  // 控えの通常の範囲(最新日から約400日)より古い日は、控えに全店分の行が揃っていない日だけDBに聞く
  const cutoff = new Date(Date.parse(`${latest}T00:00:00Z`) - 400 * 86400000).toISOString().slice(0, 10);
  const perDate = new Map();
  for (const r of rows) perDate.set(r.date, (perDate.get(r.date) || 0) + 1);
  const later = dates.filter((d) => d > latest || (d < cutoff && (perDate.get(d) || 0) < slugs.length));
  if (!later.length) return rows;
  const size = Math.max(1, Math.min(later.length > 7 ? 5 : DAYS_SLUGS_PER_REQUEST, Math.floor(PAGE_ROWS / later.length)));
  const tasks = [];
  if (later.length <= 200 && Math.ceil(slugs.length / size) > later.length) {
    const want = new Set(slugs);
    for (const d of later) tasks.push(async () => (await fetchDaysBulkOne(d)).filter((r) => want.has(r.slug)));
  } else {
    for (let i = 0; i < slugs.length; i += size) tasks.push(() => fetchDaysChunk(slugs.slice(i, i + size), later));
  }
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) results.push(await tasks[next++]());
  };
  await Promise.all(Array.from({ length: Math.min(DAYS_DB_PARALLEL, tasks.length) }, worker));
  const have = new Set(rows.map((r) => `${r.slug}|${r.date}`));
  for (const r of results.flat()) {
    if (!have.has(`${r.slug}|${r.date}`)) rows.push(r);
  }
  return rows;
}
async function fetchDaysLive(slugs, dates) {
  const perRequest = dates.length > 7 ? 5 : DAYS_SLUGS_PER_REQUEST;
  const size = Math.max(1, Math.min(perRequest, Math.floor(PAGE_ROWS / dates.length)));
  // 店ごとに分けると日付の数より多く問い合わせる場合は、日付ごとの一括取得にする(失敗したら店ごとに戻す)
  if (dates.length <= 200 && Math.ceil(slugs.length / size) > dates.length) {
    try {
      return await fetchDaysBulk(slugs, dates);
    } catch (error) {
      if (dbDown()) throw error;
      console.warn(error);
    }
  }
  const requests = [];
  for (let i = 0; i < slugs.length; i += size) requests.push(fetchDaysChunk(slugs.slice(i, i + size), dates));
  return (await Promise.all(requests)).flat();
}

// 店ページ: 1店の登録内容
export const fetchStore = (slug) => orSnapshot(() => fetchStoreLive(slug), async () => (await copyStoresBySlugs([slug]))?.[0]);
async function fetchStoreLive(slug) {
  const [row] = await select('stores', { select: 'slug,name,pref,anniversary_date,event_days', slug: `eq.${slug}` });
  return row;
}

// 店ページ: 1店の全期間の公開データ(新しい順)
export const fetchStoreDays = (slug) => orSnapshot(() => fetchStoreDaysLive(slug), async () => {
  const rows = await copyDays([slug]);
  return rows && uniqueDays(rows);
}).catch(() => []); // 500 で控えも無ければ空配列(店ページを JS エラーで止めない)
async function fetchStoreDaysLive(slug) {
  const rows = [];
  for (;;) {
    const part = await selectDays({
      select: 'date,avg_diff,avg_g', slug: `eq.${slug}`, order: 'date.desc', limit: PAGE_ROWS, offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return uniqueDays(rows);
  }
}

// T1015: 同じ日が2行あると勝日数・日数が二重に数えられ「直近30日で49日」になる。1日1行にし、今日より先の日は除く。
// 同じ日が複数あるときは、差枚が取れている行を優先する(新しい順は保つ)。
function uniqueDays(rows) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const byDate = new Map();
  for (const r of rows) {
    if (!r.date || r.date > today) continue;
    const have = byDate.get(r.date);
    if (!have || (have.avg_diff == null && r.avg_diff != null)) byDate.set(r.date, r);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

// 会員向けの中身。非公開の Storage(server/member_storage.sql)にあり、
// 会員でない人は読みに行かない。置き場がまだ無いときは null
async function memberFile(path) {
  if (!member) return null;
  try {
    const { data, error } = await (await client()).storage.from('member').download(path);
    if (error) throw error;
    return JSON.parse(await data.text());
  } catch (error) {
    console.warn(error);
    return null;
  }
}

// 長い期間の差枚の分布と全機種の表(形は upload_member_report.py)
export const fetchMemberKishu = (number) => memberFile(`kishu/${number}.json`);

// 登録されていない強い日と登録された特定日の比較(build_hidden.py)
export const fetchMemberHidden = (number) => memberFile(`hidden/${number}.json`);

// 特定日の本物度の根拠の数字(build_real_days.py)
export const fetchMemberReal = (number) => memberFile(`real/${number}.json`);

// 熱い日の根拠(次の周年・特定日に強かった機種・台番号の末尾・台番。build_evidence.py)
export const fetchMemberEvidence = (number) => memberFile(`evidence/${number}.json`);

// 傾向の傾向(特定日の強さの変化・周年の翌日。build_trend_change.py)
export const fetchMemberChange = (number) => memberFile(`change/${number}.json`);

// 凹み台リスト(同じ機種で負けが続いている台。build_dent_units.py)
export const fetchMemberDent = (number) => memberFile(`dent/${number}.json`);

// 新台の成績(その店に新しく入った機種の導入後の数字。build_new_machines.py)
export const fetchMemberNewMachine = (number) => memberFile(`new_machine/${number}.json`);

// 避けた方がいい日(回収が強い日。build_avoid_days.py)
export const fetchMemberAvoid = (number) => memberFile(`avoid/${number}.json`);

// 機種・シリーズの全順位(形は v2_build/series.py)
export const fetchMemberRank = (prefNo) => memberFile(`machine/${prefNo}.json`);

// プラス台の割合の全順位(形は v2_build/plus_rank.py)
export const fetchMemberPlus = (prefNo) => memberFile(`plus/${prefNo}.json`);

// 穴場(勝率が高く平均Gが少ない店)の全順位(形は v2_build/hole_rank.py)
export const fetchMemberHole = (prefNo) => memberFile(`hole/${prefNo}.json`);

// ランキング3位以内の有料2項目(強い機種・強い末尾。形は v2_build/top3.py)
export const fetchMemberTop3 = (number) => memberFile(`top3/${number}.json`);

// その有料2項目がある店の番号(公開。数字は入っていない。枠を出す店かの判定だけに使う)。読めなければ空
export async function fetchTop3Stores() {
  try {
    const res = await fetch(new URL('../rank/top3.json', import.meta.url));
    return res.ok ? new Set(await res.json()) : new Set();
  } catch {
    return new Set();
  }
}

// 店×日の台番ごとのデータ(その日の成績。2026-12-09 A案で無料)。Storage の公開バケット kishu の
// kishu/<店キー>/<ISO週>.json.gz(店キー = "s" + SHA-1(店名)の先頭16桁。kishu_upload.py の store_key と同じ)。
// その日のデータが無い(ファイルが無い・日が無い)ときは [](画面は「データなし」)、通信・解凍・JSON の失敗は null(画面は「読み込めませんでした」)
const isoWeek = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7)); // その週の木曜
  const week = Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
};
async function storeKey(slug) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(slug));
  return `s${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16)}`;
}
export async function fetchDayUnits(slug, date) {
  try {
    const url = `${SUPABASE_URL}/storage/v1/object/public/kishu/${await storeKey(slug)}/${isoWeek(date)}.json.gz`;
    let res = await fetch(url, { headers: { apikey: SUPABASE_KEY } });
    // 5xx(544 など一時的な失敗)は待ち時間を置いて最大2回まで再取得する
    for (let retry = 1; res.status >= 500 && retry <= 2; retry += 1) {
      await new Promise((resolve) => setTimeout(resolve, 600 * retry));
      res = await fetch(url, { headers: { apikey: SUPABASE_KEY } });
    }
    // その週のファイルが無い = その日の台番データが未登録(「読み込めませんでした」にしない)。
    // Storage は無いファイルに HTTP 404 ではなく 400 + 本文 {"statusCode":"404"} を返す(実測 2026-12-22)ので両方を見る
    if (res.status === 404) return [];
    if (res.status === 400) {
      const body = await res.json().catch(() => null);
      return body && String(body.statusCode) === '404' ? [] : null;
    }
    if (!res.ok) return null; // 通信・サーバーの失敗
    const text = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
    return JSON.parse(text).days?.[date]?.units || []; // ファイルにその日が無ければ空
  } catch (error) {
    console.warn(error);
    return null;
  }
}

// 店の古い日(直近の保持期間より前)の日別。Storage の kishu/<店キー>/history.json.gz
// 形式: {v:1, cols:[列名...], rows:[[値...]...]}(行の末尾の None は省略)。days と同じ列名のオブジェクトの配列を返す。
// 読めないとき(ファイルが無い等)は null。まだ画面からは使っていない
export async function fetchStoreHistory(slug) {
  try {
    const url = `${SUPABASE_URL}/storage/v1/object/public/kishu/${await storeKey(slug)}/history.json.gz`;
    if (dbDown()) return null;
    const res = await fetch(url, { headers: { apikey: SUPABASE_KEY }, signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const text = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).text();
    const { cols, rows } = JSON.parse(text);
    if (!Array.isArray(cols) || !Array.isArray(rows)) return null;
    return rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i] ?? null])));
  } catch (error) {
    console.warn(error);
    return null;
  }
}

// 店ページ: 周年日の実績(マイナスの値も返す公開の RPC。今のサイトと同じ)
export const fetchAnniversaryValues = (slug) => orSnapshot(() => select('rpc/get_anniversary_values', { p_slug: slug }), async () => {
  const [store] = (await copyStoresBySlugs([slug])) || [];
  const rows = store && await copyDays([slug]);
  return rows ? rows.filter((r) => r.date.slice(5) === store.anniversary_date) : null;
});

// 店ページ「近くの店」: 座標がある全店
export async function fetchLocatedStores() {
  const rows = [];
  for (;;) {
    const part = await select('stores', {
      select: 'slug,name,lat,lng,access', lat: 'not.is.null', lng: 'not.is.null', order: 'name,slug', limit: PAGE_ROWS, offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}

// 周年日×機種・末尾の会員向けの中身(build_anniv_member.py)
export const fetchMemberAnniv = (number) => memberFile(`anniv/${number}.json`);

// 周年の前日・当日・翌日の成績(build_anniv_around.py)
export const fetchMemberAnnivAround = (number) => memberFile(`anniv_around/${number}.json`);

// 台番号の末尾×日付末尾の会員向けの中身(build_tail_matrix_member.py。日付ごとの末尾別の集計)
export const fetchMemberTailMatrix = (number) => memberFile(`tail_matrix/${number}.json`);
