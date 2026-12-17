// 毎月N日・Nのつく日の選択肢に添える平均差枚(全日・全店の集計 v2/assets/day_avg/<県>.json)
const FILES = { 東京都: 'tokyo' };
const BASE = new URL('../../day_avg/', import.meta.url);
const cache = new Map();

// 県ごとの { m1: {avg}, d7: {avg}, ... }。読めない・無い県は空(平均を付けないだけで選択は出す)
export function loadDayAvg(pref) {
  const file = FILES[pref];
  if (!file) return Promise.resolve({});
  if (!cache.has(file)) {
    cache.set(file, fetch(new URL(`${file}.json`, BASE))
      .then((r) => (r.ok ? r.json() : { keys: {} }))
      .then((j) => j.keys || {})
      .catch(() => { cache.delete(file); return {}; }));
  }
  return cache.get(file);
}

// 「平均+45枚」「平均-12枚」。データが無い日は空文字
export function avgText(entry) {
  const avg = Number(entry?.avg);
  if (entry?.avg == null || !Number.isFinite(avg)) return '';
  const n = Math.round(avg);
  return `平均${n > 0 ? '+' : n < 0 ? '-' : ''}${Math.abs(n).toLocaleString('ja-JP')}枚`;
}

// 選択肢の文字: 「1日(平均+45枚)」。平均が無ければ名前だけ
export function optionLabel(name, entry) {
  const text = avgText(entry);
  return text ? `${name}(${text})` : name;
}
