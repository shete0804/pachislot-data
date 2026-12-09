// 読み込み結果を覚える入れ物(ランキング・機種ページで共通)
// 成功した読み込みだけを覚える(県を切り替えても集計は読み直さない)
const cache = new Map();
export function once(key, load, { persist = false } = {}) {
  if (!cache.has(key)) {
    const run = persist ? () => remembered(key, load) : load;
    cache.set(key, run().catch((error) => {
      cache.delete(key);
      throw error;
    }));
  }
  return cache.get(key);
}

// 公開の集計(未ログインでも同じ応答が返るもの)だけ、このタブの中に10分覚える。
// 店ページから戻る・再読み込みでも通信を待たずに出す。保存できなくても(容量・プライベート表示)そのまま読み直す
const KEEP_MS = 10 * 60 * 1000;
async function remembered(key, load) {
  const name = `rank-cache:${key}`;
  try {
    const saved = JSON.parse(sessionStorage.getItem(name));
    if (saved && Date.now() - saved.at < KEEP_MS) return saved.value;
  } catch { /* 読めなければ読み直す */ }
  const value = await load();
  try {
    sessionStorage.setItem(name, JSON.stringify({ at: Date.now(), value }));
  } catch { /* 保存できなくてよい */ }
  return value;
}
