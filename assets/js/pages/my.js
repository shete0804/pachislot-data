// マイページのログイン・ログアウト
import { fetchStoreNumbers, fetchStoresBySlugs } from '../api.js';
import { client, email, member } from '../auth.js';
import { fetchFavorites, loggedIn } from '../favorites.js';
import { escapeHtml } from '../format.js';

const body = document.getElementById('login-body');

function showForm() {
  body.innerHTML = `<form class="login-form">
      <input type="email" name="email" required autocomplete="email" placeholder="example@email.com" aria-label="メールアドレス">
      <button type="submit" class="more-button">ログインリンクを送る</button>
    </form>
    <p class="data-note" role="status"></p>`;
  const form = body.querySelector('form');
  const message = body.querySelector('[role="status"]');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    message.textContent = '送信中...';
    try {
      const { error } = await (await client()).auth.signInWithOtp({
        email: form.elements.email.value.trim(),
        options: { emailRedirectTo: location.origin + location.pathname },
      });
      if (error) throw error;
      message.textContent = 'メールに送ったリンクを開いてください';
    } catch (error) {
      console.error(error);
      message.textContent = `送れませんでした: ${error.message}`;
      button.disabled = false;
    }
  });
}

function showAccount() {
  body.innerHTML = `<p class="login-email">${escapeHtml(email)}</p>
    <p class="data-note">${member ? '有料会員' : '無料会員'}</p>
    <button type="button" class="more-button">ログアウト</button>`;
  body.querySelector('button').addEventListener('click', async () => {
    await (await client()).auth.signOut();
    location.reload();
  });
}

// 次の周年までの日数('MM-DD' から)
function daysUntil(mmdd) {
  const [m, d] = mmdd.split('-').map(Number);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let next = new Date(today.getFullYear(), m - 1, d);
  if (next < today) next = new Date(today.getFullYear() + 1, m - 1, d);
  return Math.round((next - today) / 86400000);
}

function favoriteRow(store, number) {
  const anniv = store.anniversary_date;
  const left = anniv ? daysUntil(anniv) : null;
  const when = anniv
    ? `<b>${left === 0 ? '本日' : `あと${left}日`}</b><small>周年 ${anniv.split('-').map(Number).join('/')}</small>`
    : '<small>周年日不明</small>';
  const inner = `<span class="fav-list__name">${escapeHtml(store.name)}<small>${escapeHtml(`${store.pref || ''} ${store.ward || ''}`)}</small></span>
    <span class="fav-list__when">${when}</span>`;
  return `<li>${number ? `<a href="../s/${number}/">${inner}<span aria-hidden="true">›</span></a>` : `<div>${inner}</div>`}</li>`;
}

async function showFavorites(box) {
  box.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    const slugs = await fetchFavorites();
    const [stores, numbers] = await Promise.all([fetchStoresBySlugs(slugs), fetchStoreNumbers()]);
    const left = (s) => (s.anniversary_date ? daysUntil(s.anniversary_date) : 999);
    stores.sort((a, b) => left(a) - left(b));
    box.innerHTML = stores.length
      ? `<ul class="fav-list">${stores.map((s) => favoriteRow(s, numbers[s.slug])).join('')}</ul>`
      : '<p class="state">店ページの☆から登録できます</p>';
  } catch (error) {
    console.error(error);
    box.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button">再読み込み</button>';
    box.querySelector('button').addEventListener('click', () => showFavorites(box));
  }
}

if (email) showAccount();
else showForm();

document.getElementById('login').insertAdjacentHTML('afterend', `<section class="card" id="favorites">
    <div class="card__band card__band--anniv">★ お気に入り（周年が近い順）</div>
    <div class="card__body"></div>
  </section>`);
const favorites = document.querySelector('#favorites .card__body');
if (loggedIn) showFavorites(favorites);
else favorites.innerHTML = '<p class="state">ログインすると表示されます</p>';
