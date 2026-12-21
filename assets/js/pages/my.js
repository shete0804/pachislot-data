// マイページのログイン・ログアウト
import { fetchStoreDays, fetchStoreNumbers, fetchStoresBySlugs } from '../api.js';
import { client, email, member } from '../auth.js';
import { fetchFavorites, loggedIn } from '../favorites.js';
import { escapeHtml, dayLabel } from '../format.js';
import { isAnniversary } from '../events.js';
import { lockedRecordHtml, nextTarget, pastRecordFor } from '../next-target.js';
import { clearHistory, readHistory } from '../history.js';
import { buildIcs, downloadIcs, targetEntries } from '../ics.js';
import { canPrompt, isInstalled, isIos, onInstallChange, promptInstall } from '../pwa.js';
import { compareHtml, compareStats, lockedCompareHtml } from '../compare.js';
import { initMemo } from './my-memo.js';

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
    message.textContent = '送信中…';
    try {
      const { error } = await (await client()).auth.signInWithOtp({
        email: form.elements.email.value.trim(),
        options: { emailRedirectTo: location.origin + location.pathname },
      });
      if (error) throw error;
      message.textContent = 'メールに送ったリンクを開いてください';
    } catch (error) {
      console.error(error);
      message.textContent = '送れませんでした。メールアドレスを確かめて、少し待ってからもう一度お試しください';
      button.disabled = false;
    }
  });
}

function showAccount() {
  body.innerHTML = `<p class="login-email" style="overflow-wrap:anywhere">${escapeHtml(email)}</p>
    <p class="data-note">${member ? '有料会員' : '無料会員'}</p>
    <button type="button" class="more-button">ログアウト</button>`;
  body.querySelector('button').addEventListener('click', async () => {
    await (await client()).auth.signOut();
    location.reload();
  });
}

// 次の周年までの日数(events.js の isAnniversary で今日から1年先まで数える。2/29 など無い年は飛ばす。無ければ null)
function daysUntil(store) {
  if (!store.anniversary_date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let ahead = 0; ahead <= 366; ahead++) {
    if (isAnniversary(store, new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead))) return ahead;
  }
  return null;
}

function favoriteRow(store, number) {
  const left = daysUntil(store);
  const when = left !== null
    ? `<b>${left === 0 ? '今日が周年' : `次の周年まで<br>あと${left}日`}</b>` // 375px: 右の「ページを開く」ボタンと並ぶので2行にして店名の幅を残す
    : '<small>周年日 該当なし</small>'; // 周年日が無い店を空欄にしない
  const inner = `<span class="fav-list__name">${escapeHtml(store.name)}<small>${escapeHtml([store.pref, store.ward].filter(Boolean).join(' '))}</small><small class="fav-list__next">次の狙い目を調べています…</small></span>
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
    let target = null;
    try {
      target = nextTarget(store, today);
    } catch (error) {
      console.error(error); // 1店の計算失敗で「調べています…」のまま固まらせない
      cell.textContent = '次の狙い目を調べられませんでした';
      return;
    }
    if (!target) {
      cell.textContent = '次の狙い目 該当なし';
      return;
    }
    const names = (target.hits || []).map((h) => h && h.label).filter(Boolean).join('・');
    const head = `次の狙い目 ${target.date.getTime() === today.getTime() ? '今日' : dayLabel(target.date)}${names ? ` ${names}` : ''}`;
    try {
      const record = await pastRecordFor(member, store, target.primary, () => fetchStoreDays(store.slug), today);
      if (record.locked) {
        cell.innerHTML = `${escapeHtml(head)} / ${lockedRecordHtml()}`;
        return;
      }
      cell.textContent = record.total && Number.isFinite(Number(record.rate)) && Number.isFinite(Number(record.plus))
        ? `${head} / 過去の勝率 ${record.rate}%(${record.plus}勝/${record.total}日)`
        : `${head} / 過去の勝率 該当なし`;
    } catch (error) {
      console.error(error);
      cell.textContent = `${head} / 勝率を読み込めませんでした`;
    }
  }));
}

async function showFavorites(box) {
  box.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    const slugs = await fetchFavorites({ strict: true });
    const [stores, numbers] = await Promise.all([fetchStoresBySlugs(slugs), fetchStoreNumbers()]);
    const lefts = new Map(stores.map((s) => [s, daysUntil(s) ?? 999])); // 比較のたびに最大366日分を数え直さない
    stores.sort((a, b) => lefts.get(a) - lefts.get(b));
    box.innerHTML = stores.length
      ? `<ul class="fav-list">${stores.map((s) => favoriteRow(s, numbers[s.slug])).join('')}</ul>
        <button type="button" class="more-button" id="ics-button">📅 狙い目をカレンダーに登録(前日9時に通知)</button>`
      : '<p class="state">店ページの☆から登録できます</p>';
    showCompare(compareBox, stores);
    if (stores.length) {
      fillNextTargets(box, stores);
      box.querySelector('#ics-button').addEventListener('click', () => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const entries = targetEntries(stores, numbers, today, new URL('../', location.href));
        if (!entries.length) {
          const icsButton = box.querySelector('#ics-button');
          const label = icsButton.textContent;
          icsButton.textContent = 'この先の狙い目はありません';
          setTimeout(() => { icsButton.textContent = label; }, 3000); // 文言を残したままにしない
          return;
        }
        downloadIcs(buildIcs(entries));
      });
    }
  } catch (error) {
    console.error(error);
    const expired = error && error.message === 'ログインが切れています'; // 再読み込みでは直らないので、ログインし直す案内にする
    box.innerHTML = expired
      ? '<p class="state">ログインが切れています。上の「ログアウト」を押して、もう一度ログインしてください</p>'
      : '<p class="state">読み込めませんでした</p><button type="button" class="more-button">もう一度読み込む</button>';
    box.querySelector('button')?.addEventListener('click', () => showFavorites(box));
    showCompare(compareBox, null);
  }
}

// 2店比較(有料)。会員だけ、お気に入りから2店を選んで比べる。日別は選んだ店だけ読み、店ごとに覚えておく
const daysCache = new Map();
async function loadStats(store) {
  if (!daysCache.has(store.slug)) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    daysCache.set(store.slug, fetchStoreDays(store.slug).then((days) => compareStats(store, days, today)));
  }
  try {
    return { store, stats: await daysCache.get(store.slug) };
  } catch (error) {
    daysCache.delete(store.slug);
    throw error;
  }
}

function showCompare(box, stores) {
  if (!member) {
    box.innerHTML = lockedCompareHtml();
    return;
  }
  if (!stores) {
    box.innerHTML = '<p class="state">読み込めませんでした</p>';
    return;
  }
  if (stores.length < 2) {
    box.innerHTML = '<p class="state">お気に入りを2店以上登録すると比べられます</p>';
    return;
  }
  const options = (selected) => stores.map((s, i) => `<option value="${i}"${i === selected ? ' selected' : ''}>${escapeHtml(s.name)}</option>`).join('');
  box.innerHTML = `<label class="ward-pick">店1<select name="a" aria-label="1店目">${options(0)}</select></label>
    <label class="ward-pick">店2<select name="b" aria-label="2店目">${options(1)}</select></label>
    <div class="cmp-result"></div>`;
  const [selectA, selectB] = box.querySelectorAll('select');
  const result = box.querySelector('.cmp-result');
  let version = 0;
  async function render() {
    const mine = ++version;
    const [a, b] = [stores[selectA.value], stores[selectB.value]];
    if (a === b) {
      result.innerHTML = '<p class="state">違う2店を選んでください</p>';
      return;
    }
    result.innerHTML = '<p class="state">読み込み中…</p>';
    try {
      const [left, right] = await Promise.all([loadStats(a), loadStats(b)]);
      if (mine === version) result.innerHTML = compareHtml(left, right);
    } catch (error) {
      console.error(error);
      if (mine !== version) return;
      result.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button">もう一度読み込む</button>';
      result.querySelector('button').addEventListener('click', render);
    }
  }
  selectA.addEventListener('change', render);
  selectB.addEventListener('change', render);
  render();
}

if (email) showAccount();
else showForm();

document.getElementById('login').insertAdjacentHTML('afterend', `<section class="card" id="favorites">
    <div class="card__band card__band--anniv">★ お気に入り（周年が近い順）</div>
    <div class="card__body"></div>
  </section>`);
document.getElementById('favorites').insertAdjacentHTML('afterend', `<section class="card" id="compare">
    <div class="card__band card__band--event">⚖ 2店比較（お気に入りの2店）</div>
    <div class="card__body"></div>
  </section>`);
const compareBox = document.querySelector('#compare .card__body');
const favorites = document.querySelector('#favorites .card__body');
if (loggedIn) {
  compareBox.innerHTML = '<p class="state">読み込み中…</p>'; // お気に入りを読むまで2店比較の枠を空欄にしない
  showFavorites(favorites);
} else {
  favorites.innerHTML = '<p class="state">ログインすると表示されます</p>';
  showCompare(compareBox, null);
}

initMemo();

// 閲覧履歴(この端末だけ。新しい順)
function showHistory(box) {
  const list = readHistory().filter((h) => h && h.no !== null && h.no !== '' && Number.isInteger(Number(h.no)) && h.name); // 店番号か店名が無い履歴は出さない(../s/undefined/ を作らない)
  if (!list.length) {
    box.innerHTML = '<p class="state">店ページを開くとここに残ります</p>';
    return;
  }
  const days = (at) => Math.max(0, Math.round((Date.now() - at) / 86400000));
  box.innerHTML = `<ul class="fav-list">${list.map((h) => `<li><a href="../s/${h.no}/">
      <span class="fav-list__name">${escapeHtml(h.name)}<small>${escapeHtml([h.pref, h.ward].filter(Boolean).join(' '))}</small></span>
      <span class="fav-list__when"><small>${!h.at || !Number.isFinite(Number(h.at)) ? '' : days(Number(h.at)) ? `${days(Number(h.at))}日前` : '今日'}</small></span><span aria-hidden="true">›</span></a></li>`).join('')}</ul>
    <button type="button" class="more-button">履歴を消す</button>`;
  box.querySelector('button').addEventListener('click', () => {
    clearHistory();
    showHistory(box);
  });
}
document.getElementById('compare').insertAdjacentHTML('afterend', `<section class="card" id="history">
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
