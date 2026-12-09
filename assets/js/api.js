// Supabase の読み取りだけ。会員でない人は anon で公開の列だけを読む。
// 会員(auth.js の member)だけ、日別データを premium_days_view から合言葉つきで読む。
import { accessToken, client, member } from './auth.js';

// URL とキーは auth.js と同じもの(build_v2.py などがこのファイルから読むので、ここにも書く)
const SUPABASE_URL = 'https://batrdqucpbscmtbmkavr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_KclTRMvrCrk4dPfDPemYrw_wETpRi2n';

const PAGE_ROWS = 1000; // 1回の応答で返る行数の上限
const SLUGS_PER_REQUEST = 50; // 店名は日本語でURLが長くなるので分ける

async function select(table, params, token) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?${new URLSearchParams(params)}`;
  for (let attempt = 0; ; attempt++) {
    try {
      const headers = { apikey: SUPABASE_KEY };
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch(url, { headers });
      if (!res.ok) throw new Error(`${table}: ${res.status}`);
      return await res.json();
    } catch (error) {
      if (attempt >= 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
}

// 日別データ。会員はマイナスの日の実数を avg_diff に入れて返すので、画面側は同じ計算でよい
async function selectDays(params) {
  if (!member) return select('public_days_view', params);
  const rows = await select('premium_days_view', { ...params, select: `${params.select},real_avg_diff` }, await accessToken());
  return rows.map(({ real_avg_diff: real, ...row }) => ({ ...row, avg_diff: row.avg_diff ?? real }));
}

// in.(...) の値。店名にカンマやかっこがあっても壊れないように引用符で囲む
const inList = (values) => `in.(${values.map((v) => `"${String(v).replace(/["\\]/g, '\\$&')}"`).join(',')})`;

export function fetchStores(pref) {
  return select('stores', {
    select: 'slug,name,ward,anniversary_date,event_days',
    pref: `eq.${pref}`,
    order: 'slug',
  });
}

// 全県の店(今のサイトと同じく、1000行ずつ最後まで読む)
export async function fetchAllStores() {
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
}

// 指定した店だけ(お気に入りの一覧)
export async function fetchStoresBySlugs(slugs) {
  const parts = [];
  for (let i = 0; i < slugs.length; i += SLUGS_PER_REQUEST) {
    parts.push(select('stores', {
      select: 'slug,name,pref,ward,anniversary_date',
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
// order は付けない: 関数が返す順(総合=平均差枚の高い順、好調=伸びの大きい順)をそのまま順位に使うので、金額の列は受け取らない
export async function fetchRanking(name, params, columns) {
  const rows = [];
  for (;;) {
    const part = await select(`rpc/${name}`, { ...params, select: columns, limit: PAGE_ROWS, offset: rows.length });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}

// ④日別: 公開データがあるいちばん新しい日('YYYY-MM-DD')
export async function fetchLatestDate() {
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

// 指定した店×指定した日の公開データ。avg_diff が null の日は非公開(マイナス)。
export async function fetchDays(slugs, dates) {
  if (!slugs.length || !dates.length) return [];
  const size = Math.max(1, Math.min(SLUGS_PER_REQUEST, Math.floor(PAGE_ROWS / dates.length)));
  const requests = [];
  for (let i = 0; i < slugs.length; i += size) {
    requests.push(selectDays({
      select: 'slug,date,avg_diff',
      slug: inList(slugs.slice(i, i + size)),
      date: inList(dates),
    }));
  }
  return (await Promise.all(requests)).flat();
}

// 店ページ: 1店の登録内容
export async function fetchStore(slug) {
  const [row] = await select('stores', { select: 'slug,name,pref,anniversary_date,event_days', slug: `eq.${slug}` });
  return row;
}

// 店ページ: 1店の全期間の公開データ(新しい順)
export async function fetchStoreDays(slug) {
  const rows = [];
  for (;;) {
    const part = await selectDays({
      select: 'date,avg_diff,avg_g', slug: `eq.${slug}`, order: 'date.desc', limit: PAGE_ROWS, offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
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

// 機種・シリーズの全順位(形は v2_build/series.py)
export const fetchMemberRank = (prefNo) => memberFile(`machine/${prefNo}.json`);

// 店ページ: 周年日の実績(マイナスの値も返す公開の RPC。今のサイトと同じ)
export const fetchAnniversaryValues = (slug) => select('rpc/get_anniversary_values', { p_slug: slug });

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
