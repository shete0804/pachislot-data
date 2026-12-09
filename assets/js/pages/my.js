// マイページのログイン・ログアウト
import { fetchStoreDays, fetchStoreNumbers, fetchStoresBySlugs } from '../api.js';
import { client, email, member } from '../auth.js';
import { fetchFavorites, loggedIn } from '../favorites.js';
import { escapeHtml, dayLabel } from '../format.js';
import { nextTarget, pastRecord } from '../next-target.js';
import { clearHistory, readHistory } from '../history.js';
import { buildIcs, downloadIcs, targetEntries } from '../ics.js';
import { canPrompt, isInstalled, isIos, onInstallChange, promptInstall } from '../pwa.js';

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
  const inner = `<span class="fav-list__name">${escapeHtml(store.name)}<small>${escapeHtml(`${store.pref || ''} ${store.ward || ''}`)}</small><small class="fav-list__next">次の狙い日を調べています…</small></span>
    <span class="fav-list__when">${when}</span>`;
  return `<li>${number ? `<a href="../s/${number}/">${inner}<span aria-hidden="true">›</span></a>` : `<div>${inner}</div>`}</li>`;
}

// 各店の次の狙い日と、同じ種類の日の過去の勝率(店ごとに全期間の日別を読む)
async function fillNextTargets(box, stores) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const cells = box.querySelectorAll('.fav-list__next');
  await Promise.all(stores.map(async (store, i) => {
    const cell = cells[i];
    const target = nextTarget(store, today);
    if (!target) {
      cell.textContent = '狙い日の登録なし';
      return;
    }
    const names = target.hits.map((h) => h.label).join('・');
    const head = `次の狙い日 ${target.date.getTime() === today.getTime() ? '本日' : dayLabel(target.date)} ${names}`;
    try {
      const record = pastRecord(store, target.primary, await fetchStoreDays(store.slug), today);
      cell.textContent = record.total
        ? `${head} / 過去${record.total}回中プラス${record.plus}回(${record.rate}%)`
        : `${head} / 過去データなし`;
    } catch (error) {
      console.error(error);
      cell.textContent = `${head} / 勝率を読み込めませんでした`;
    }
  }));
}

async function showFavorites(box) {
  box.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    const slugs = await fetchFavorites();
    const [stores, numbers] = await Promise.all([fetchStoresBySlugs(slugs), fetchStoreNumbers()]);
    const left = (s) => (s.anniversary_date ? daysUntil(s.anniversary_date) : 999);
    stores.sort((a, b) => left(a) - left(b));
    box.innerHTML = stores.length
      ? `<ul class="fav-list">${stores.map((s) => favoriteRow(s, numbers[s.slug])).join('')}</ul>
        <button type="button" class="more-button" id="ics-button">📅 狙い日をカレンダーに登録(前日9時に通知)</button>`
      : '<p class="state">店ページの☆から登録できます</p>';
    if (stores.length) {
      fillNextTargets(box, stores);
      box.querySelector('#ics-button').addEventListener('click', () => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const entries = targetEntries(stores, numbers, today, new URL('../', location.href));
        if (!entries.length) {
          box.querySelector('#ics-button').textContent = '今後90日に狙い日がありません';
          return;
        }
        downloadIcs(buildIcs(entries));
      });
    }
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

// 閲覧履歴(この端末だけ。新しい順)
function showHistory(box) {
  const list = readHistory();
  if (!list.length) {
    box.innerHTML = '<p class="state">店ページを開くとここに残ります</p>';
    return;
  }
  const days = (at) => Math.max(0, Math.round((Date.now() - at) / 86400000));
  box.innerHTML = `<ul class="fav-list">${list.map((h) => `<li><a href="../s/${h.no}/">
      <span class="fav-list__name">${escapeHtml(h.name)}<small>${escapeHtml(`${h.pref} ${h.ward}`.trim())}</small></span>
      <span class="fav-list__when"><small>${days(h.at) ? `${days(h.at)}日前` : '今日'}</small></span><span aria-hidden="true">›</span></a></li>`).join('')}</ul>
    <button type="button" class="more-button">履歴を消す</button>`;
  box.querySelector('button').addEventListener('click', () => {
    clearHistory();
    showHistory(box);
  });
}
document.getElementById('favorites').insertAdjacentHTML('afterend', `<section class="card" id="history">
    <div class="card__band card__band--data">🕘 閲覧履歴（この端末・新しい順）</div>
    <div class="card__body"></div>
  </section>`);
showHistory(document.querySelector('#history .card__body'));

// ホーム画面に追加(インストール済みなら出さない)
function showInstall(box) {
  if (isInstalled()) {
    box.closest('section').hidden = true;
    return;
  }
  box.closest('section').hidden = false;
  if (canPrompt()) {
    box.innerHTML = '<button type="button" class="more-button">ホーム画面に追加</button>';
    box.querySelector('button').addEventListener('click', promptInstall);
  } else if (isIos()) {
    box.innerHTML = '<p class="state">Safariの共有ボタン → 「ホーム画面に追加」</p>';
  } else {
    box.innerHTML = '<p class="state">ブラウザのメニュー → 「ホーム画面に追加」または「アプリをインストール」</p>';
  }
}
document.getElementById('history').insertAdjacentHTML('afterend', `<section class="card" id="install">
    <div class="card__band card__band--data">📲 ホーム画面に追加</div>
    <div class="card__body"></div>
  </section>`);
const install = document.querySelector('#install .card__body');
showInstall(install);
onInstallChange(() => showInstall(install));
