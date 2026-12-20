// 条件の選択肢に添える「1位の差枚」(条件ごとの1位 v2/assets/condition_tops/<県>.json)
// 形: d0 などの key ごとに shop と avg6 を持つ。旧表記の「平均+N枚」は画面に出さない
const FILES = { 東京都: 'tokyo' };
const BASE = new URL('../../condition_tops/', import.meta.url);
const cache = new Map();
let loadedOk = false; // 1度でも読めたら true。読めない時は条件名だけを出す

// 県ごとの条件→1位。読めない・無い県は空(数字を付けないだけで選択は出す)
export function loadDayAvg(pref) {
  const file = FILES[pref];
  if (!file) return Promise.resolve({});
  if (!cache.has(file)) {
    cache.set(file, fetch(new URL(`${file}.json`, BASE))
      .then((r) => { if (!r.ok) throw new Error('http'); return r.json(); })
      .then((j) => { loadedOk = true; return (j && typeof j === 'object') ? j : {}; })
      .catch(() => { cache.delete(file); return {}; }));
  }
  return cache.get(file);
}

// 「1位 +281枚」「1位 -40枚」。avg6 が無ければ「データなし」。読めていない時は空文字
export function avgText(entry) {
  const v = entry?.avg6;
  const n = v == null ? NaN : Math.round(Number(v));
  if (Number.isFinite(n)) return `1位 ${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toLocaleString('ja-JP')}枚`;
  return (entry || loadedOk) ? 'データなし' : '';
}

// 選択肢の文字: 「毎月1日(1位 +281枚)」。読めなければ名前だけ
export function optionLabel(name, entry) {
  const text = avgText(entry);
  return text ? `${name}(${text})` : name;
}
