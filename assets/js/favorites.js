// お気に入り。classic.html と同じ Supabase (supabase) の favorites 表(user_id, slug)を読み書きする。端末内は読み込み失敗時のフォールバックだけ。
import { client, email } from './auth.js';

export const loggedIn = Boolean(email);

async function table() {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  const session = data && data.session;
  if (!session || !session.user) throw new Error('ログインが切れています');
  return { rows: () => sb.from('favorites'), userId: session.user.id };
}

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

// 端末内の控え。正本は Supabase。読み込みに失敗した時の表示用だけに使う
const CACHE_KEY = 'favorites_cache';
function readCache() {
  try {
    const list = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((s) => typeof s === 'string' && s) : []; // 壊れた控え(null・数字)を店の指定に混ぜない
  } catch { return []; }
}
function writeCache(slugs) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(slugs)); } catch { /* 保存できない環境では控えない */ }
}

// strict: true なら読み込み失敗を投げる(「0件」と「読めなかった」を取り違えないため。マイページと☆ボタンが使う)
export async function fetchFavorites({ strict = false } = {}) {
  try {
    const { rows, userId } = await table();
    const data = unwrap(await rows().select('slug').eq('user_id', userId));
    const slugs = (Array.isArray(data) ? data : []).map((r) => r && r.slug).filter((s, i, a) => typeof s === 'string' && s && a.indexOf(s) === i); // 重複も除く。空の返事・null行・slugなしを混ぜない
    writeCache(slugs);
    return slugs;
  } catch (error) {
    console.error(error);
    if (strict) throw error;
    return readCache();
  }
}

export async function setFavorite(slug, on) {
  if (typeof slug !== 'string' || !slug) throw new Error('店の指定がありません'); // 空・数字のslugをDBへ送らない
  const { rows, userId } = await table();
  const result = await (on
    ? rows().insert({ user_id: userId, slug })
    : rows().delete().eq('user_id', userId).eq('slug', slug));
  if (!(on && result.error && result.error.code === '23505')) unwrap(result); // 別の端末で登録済み(重複)なら登録済みとして扱い、「保存できません」にしない
  const cached = readCache().filter((s) => s !== slug);
  writeCache(on ? [...cached, slug] : cached);
}

// 店ページの☆ボタン。ログインしていない人が押すとマイページ(ログイン)へ
export function favoriteButton(slug, loginUrl) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'fav-button';
  let on = false;
  let known = false;
  const show = () => {
    button.textContent = on ? '★ お気に入り登録中' : '☆ お気に入りに登録';
    button.setAttribute('aria-pressed', String(on));
  };
  const read = async () => {
    on = (await fetchFavorites({ strict: true })).includes(slug);
    known = true;
    show();
  };
  show();
  if (loggedIn) {
    button.disabled = true;
    read().catch(console.error).finally(() => { button.disabled = false; });
  }
  button.addEventListener('click', async () => {
    if (!loggedIn) {
      if (loginUrl) location.href = loginUrl; // 行き先が無い時に「undefined」へ飛ばない
      return;
    }
    button.disabled = true;
    let reading = false;
    try {
      // 最初の読み込みに失敗していたら、今の状態を読み直すだけにする
      if (!known) {
        reading = true;
        await read();
      } else {
        await setFavorite(slug, !on);
        on = !on;
        show();
      }
    } catch (error) {
      console.error(error);
      button.textContent = reading ? '読み込めませんでした。もう一度押してください' : '保存できませんでした。もう一度押してください'; // 読み直しの失敗を「保存」の失敗と言わない
    }
    button.disabled = false;
  });
  return button;
}
