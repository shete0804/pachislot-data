// お気に入り。classic.html と同じ Supabase の favorites 表(user_id, slug)を読み書きする。端末内には持たない。
import { client, email } from './auth.js';

export const loggedIn = Boolean(email);

async function table() {
  const sb = await client();
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error('ログインが切れています');
  return { rows: () => sb.from('favorites'), userId: session.user.id };
}

function unwrap({ data, error }) {
  if (error) throw error;
  return data;
}

export async function fetchFavorites() {
  const { rows, userId } = await table();
  return unwrap(await rows().select('slug').eq('user_id', userId)).map((r) => r.slug);
}

export async function setFavorite(slug, on) {
  const { rows, userId } = await table();
  unwrap(await (on
    ? rows().insert({ user_id: userId, slug })
    : rows().delete().eq('user_id', userId).eq('slug', slug)));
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
    on = (await fetchFavorites()).includes(slug);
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
      location.href = loginUrl;
      return;
    }
    button.disabled = true;
    try {
      // 最初の読み込みに失敗していたら、今の状態を読み直すだけにする
      if (!known) {
        await read();
      } else {
        await setFavorite(slug, !on);
        on = !on;
        show();
      }
    } catch (error) {
      console.error(error);
      button.textContent = '保存できませんでした。もう一度押してください';
    }
    button.disabled = false;
  });
  return button;
}
