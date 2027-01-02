// 県の切替。今のサイトと同じく ?pref= → 前回選んだ県 → 東京都 の順で決め、localStorage の 'pref' に残す。
// 全ページで読むので、上部の検索窓もここから読み込む。
import './search.js';
import './pwa.js';

const select = document.getElementById('pref');

// 県の処理はすべて select がある時だけ(無いページでは飛ばす)
if (select) {
  // 選択肢は全都道府県(北から順)。HTML に書いてある分はそのまま使い、足りない県を足す
  const ALL_PREFS = ['北海道', '青森県', '岩手県', '宮城県', '秋田県', '山形県', '福島県', '東京都', '神奈川県', '埼玉県', '千葉県', '茨城県', '栃木県', '群馬県', '新潟県', '富山県', '石川県', '福井県', '山梨県', '長野県', '愛知県', '静岡県', '岐阜県', '三重県', '大阪府', '京都府', '兵庫県', '滋賀県', '奈良県', '和歌山県', '鳥取県', '島根県', '岡山県', '広島県', '山口県', '徳島県', '香川県', '愛媛県', '高知県', '福岡県', '佐賀県', '長崎県', '熊本県', '大分県', '宮崎県', '鹿児島県', '沖縄県'];
  const have = new Map([...select.options].map((o) => [o.value, o]));
  select.append(...ALL_PREFS.map((p) => have.get(p) || new Option(p, p)));

  const values = select ? [...select.options].map((o) => o.value) : [];

  // 「神奈川」「神奈川県」どちらで来ても県名に揃える
  const normalize = (v) => values.find((p) => p === v || p.slice(0, -1) === v);

  const read = (get) => {
    try { return normalize(get()); } catch { return undefined; }
  };

  const save = (pref) => {
    try { localStorage.setItem('pref', pref); } catch { /* 保存できない環境では覚えないだけ */ }
  };

  // 県の決定: ?pref= → 前回選んだ県(localStorage) → 東京都
  const urlPref = read(() => new URLSearchParams(location.search).get('pref'));
  const pref = urlPref || read(() => localStorage.getItem('pref')) || '東京都';

  select.value = pref;
  if (urlPref) save(urlPref);
  select.addEventListener('change', () => {
    save(select.value);
    // ?pref= が残っていると再読み込みで戻るので書き換える
    const url = new URL(location.href);
    if (url.searchParams.has('pref')) {
      url.searchParams.set('pref', select.value);
      history.replaceState(null, '', url);
    }
    document.dispatchEvent(new CustomEvent('prefchange', { detail: select.value }));
  });
}

// 左上の☰。入口は固定メニューから写すので、どの階層のページでも行き先が合う。
// 店ページなど作り置きの HTML には「機種から探す」の入口が無いので、他のページと同じ6項目になるよう補う
const nav = document.querySelector('.global-nav');
const storesLink = nav && [...nav.querySelectorAll('a')].find((a) => /stores\/$/.test(a.getAttribute('href') || ''));
if (storesLink && ![...nav.querySelectorAll('a')].some((a) => (a.getAttribute('href') || '').endsWith('stores/?by=machine'))) {
  const kishuLink = storesLink.cloneNode(true);
  kishuLink.removeAttribute('aria-current');
  kishuLink.setAttribute('href', `${storesLink.getAttribute('href')}?by=machine`);
  const icon = kishuLink.querySelector('.global-nav__icon');
  if (icon) icon.textContent = '🎰';
  if (kishuLink.lastElementChild) kishuLink.lastElementChild.textContent = '機種から探す';
  storesLink.after(kishuLink);
}
const entries = [...document.querySelectorAll('.global-nav a')];
// 店を探す画面で ?by=machine|series のときは「機種から探す」を選択中にする
if (['machine', 'series'].includes(new URLSearchParams(location.search).get('by'))) {
  const here = entries.find((a) => a.getAttribute('aria-current') === 'page' && /stores\/$/.test(a.getAttribute('href') || ''));
  const kishu = entries.find((a) => (a.getAttribute('href') || '').endsWith('stores/?by=machine'));
  if (here && kishu) { here.removeAttribute('aria-current'); kishu.setAttribute('aria-current', 'page'); }
}
const menu = document.createElement('dialog');
menu.className = 'side-menu';
menu.setAttribute('aria-label', 'メニュー');
menu.innerHTML = '<button type="button" class="side-menu__close">✕ 閉じる</button>';
menu.append(...entries.map((a) => a.cloneNode(true)));
const last = entries.at(-1); // 最後の入口がマイページ(my/ ・ログイン欄がある)
if (last) {
  const login = last.cloneNode(true);
  login.removeAttribute('aria-current');
  login.href += '#login';
  login.innerHTML = '<span aria-hidden="true">🔑</span><span>ログイン</span>';
  menu.append(login);
}

const opener = document.createElement('button');
opener.type = 'button';
opener.className = 'menu-button'; // ハンバーガー(hamburger)ボタン。クラス名は既存の検査が使う
opener.textContent = '☰';
opener.setAttribute('aria-label', 'メニューを開く');
opener.addEventListener('click', () => menu.showModal());
const bar = document.querySelector('.site-header__in'); if (bar) bar.prepend(opener);
document.body.append(menu);

// 閉じる: ✕、外側、行き先を押したとき(同じページ内の移動では画面が残るため)
menu.addEventListener('click', (e) => {
  if (e.target === menu || e.target.closest('a, .side-menu__close')) menu.close();
});
