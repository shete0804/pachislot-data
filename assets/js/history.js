// 閲覧履歴(この端末の localStorage だけ。サーバーへは送らない)。新しい順・同じ店は1件・最大 LIMIT 件
const KEY = 'v2_store_history';
const LIMIT = 20;

export function readHistory() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((h) => h && Number.isInteger(h.no) && h.name) : [];
  } catch {
    return [];
  }
}

export function recordVisit(no, store) {
  try {
    const rest = readHistory().filter((h) => h.no !== no);
    const entry = { no, name: store.name, pref: store.pref || '', ward: store.ward || '', at: Date.now() };
    localStorage.setItem(KEY, JSON.stringify([entry, ...rest].slice(0, LIMIT)));
  } catch {
    // 保存できない環境(プライベートモードなど)では何もしない
  }
}

export function clearHistory() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // 何もしない
  }
}
