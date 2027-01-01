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

// 日ごとの一覧(日ページ)の控え。成功した一覧の画面を localStorage に残し、
// 次に開いた時や通信が遅い・失敗の時は前回の一覧を先に出す(裏の読み込みが終われば差し替わる)。並び順は描いた時のまま
const DAY_PREFIX = 'day-list:';
const DAY_KEEP = 8; // 日ごとの控えは新しい8件まで
export function saveDayList(key, html) {
  try {
    localStorage.setItem(DAY_PREFIX + key, JSON.stringify({ at: Date.now(), html }));
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(DAY_PREFIX));
    if (keys.length > DAY_KEEP) {
      keys.map((k) => [k, JSON.parse(localStorage.getItem(k) || '{}').at || 0]).sort((a, b) => a[1] - b[1])
        .slice(0, keys.length - DAY_KEEP).forEach(([k]) => localStorage.removeItem(k));
    }
  } catch { /* 保存できなくてよい */ }
}
export function loadDayList(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(DAY_PREFIX + key));
    return saved && typeof saved.html === 'string' ? saved : null;
  } catch { return null; }
}
