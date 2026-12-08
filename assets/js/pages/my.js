// マイページのログイン・ログアウト
import { client, email, member } from '../auth.js';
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

if (email) showAccount();
else showForm();
