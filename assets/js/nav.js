// 県の切替。今のサイトと同じく ?pref= → 前回選んだ県 → 東京都 の順で決め、localStorage の 'pref' に残す。
// 全ページで読むので、上部の検索窓もここから読み込む。
import './search.js';

const select = document.getElementById('pref');
const values = [...select.options].map((o) => o.value);

// 「神奈川」「神奈川県」どちらで来ても県名に揃える
const normalize = (v) => values.find((p) => p === v || p.slice(0, -1) === v);

function read(get) {
  try { return normalize(get()); } catch { return undefined; }
}

function save(pref) {
  try { localStorage.setItem('pref', pref); } catch { /* 保存できない環境では覚えないだけ */ }
}

const fromUrl = read(() => new URLSearchParams(location.search).get('pref'));
select.value = fromUrl || read(() => localStorage.getItem('pref')) || '東京都';
if (fromUrl) save(fromUrl);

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
