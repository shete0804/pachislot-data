// Supabase の読み取りだけ。URL と publishable(anon) キーは今のサイト(index.html)と同じ。
// 有料の列(real_avg_diff)や premium_days_view はここでは読まない。
// ログイン状態は持たない(いつも anon)。会員判定は auth.js を作るときに足す。
const SUPABASE_URL = 'https://batrdqucpbscmtbmkavr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_KclTRMvrCrk4dPfDPemYrw_wETpRi2n';

const PAGE_ROWS = 1000; // 1回の応答で返る行数の上限
const SLUGS_PER_REQUEST = 50; // 店名は日本語でURLが長くなるので分ける

async function select(table, params) {
  const url = `${SUPABASE_URL}/rest/v1/${table}?${new URLSearchParams(params)}`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { apikey: SUPABASE_KEY } });
      if (!res.ok) throw new Error(`${table}: ${res.status}`);
      return await res.json();
    } catch (error) {
      if (attempt >= 1) throw error;
      await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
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
      select: 'slug,name,pref,ward,anniversary_date,event_days',
      order: 'slug',
      limit: PAGE_ROWS,
      offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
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
    const part = await select('public_days_view', {
      select: 'slug,avg_diff,avg_g', date: `eq.${date}`, order: 'slug', limit: PAGE_ROWS, offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}

// 指定した店×指定した日の公開データ。avg_diff が null の日は非公開(マイナス)。
export async function fetchDays(slugs, dates) {
  if (!slugs.length || !dates.length) return [];
  const size = Math.max(1, Math.min(SLUGS_PER_REQUEST, Math.floor(PAGE_ROWS / dates.length)));
  const requests = [];
  for (let i = 0; i < slugs.length; i += size) {
    requests.push(select('public_days_view', {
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
    const part = await select('public_days_view', {
      select: 'date,avg_diff,avg_g', slug: `eq.${slug}`, order: 'date.desc', limit: PAGE_ROWS, offset: rows.length,
    });
    rows.push(...part);
    if (part.length < PAGE_ROWS) return rows;
  }
}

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
