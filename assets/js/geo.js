// 現在地と距離(店の一覧と今日の候補3店で共通)。現在地は端末の中だけで使い、どこにも送らない・保存しない
import { gradeBadge, signedMai } from './format.js';
import { strengthGrade } from './rank.js';
import { countsAsDay, diffOf, winStats } from './winrate.js';

const hasNum = (v) => v != null && String(v).trim() !== '' && Number.isFinite(Number(v));

export function distanceKm(lat1, lng1, lat2, lng2) {
  if (![lat1, lng1, lat2, lng2].every((x) => hasNum(x) && Number.isFinite(Number(x)))) return null; // NaNガード
  // 現在地や店の座標が無い(null/undefined/空)ときは NaN にせず null を返す(kmText が「該当なし」にする)
  if (![lat1, lng1, lat2, lng2].every(hasNum)) return null;
  [lat1, lng1, lat2, lng2] = [lat1, lng1, lat2, lng2].map(Number);
  if (Math.abs(lat1) > 90 || Math.abs(lat2) > 90 || Math.abs(lng1) > 180 || Math.abs(lng2) > 180) return null; // 範囲外の座標(壊れた値)は距離を出さない
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a))); // 丸め誤差で a が 1 をわずかに超えても NaN にしない
}

export function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('unsupported')); return; }
    navigator.geolocation.getCurrentPosition((p) => (p && p.coords && hasNum(p.coords.latitude) && hasNum(p.coords.longitude) ? resolve(p.coords) : reject(new Error('invalid'))), reject, { enableHighAccuracy: false, timeout: 10000 });
  });
}

// 距離が数でない(座標が壊れている)ときは数でない値の文字を出さず「該当なし」(仕様書 A-3)
export const kmText = (km) => (km == null || String(km).trim() === '' || !Number.isFinite(Number(km)) ? '該当なし'
  : `${Math.round(Number(km) * 10) / 10 < 10 ? Number(km).toFixed(1) : Math.round(Number(km))}km`); // 9.96 を「10.0km」にしない(10km と出す)

// ---- 「現在地から探す」の結果1行(店の一覧と今日の候補3店で共通) ----
// 店の強さ=rank.js の strengthGrade(勝ち数/日数)。直近6回(差枚が取れた日だけ)の平均差枚。別の計算は作らない
export function nearStat(recs, grader = strengthGrade) {
  const counted = (recs || []).filter(countsAsDay).slice(0, 6); // 共通の数え方(winrate.js)
  const valued = counted.filter((r) => diffOf(r) !== null);
  const ws = winStats(counted);
  const n = ws.days;
  const avg = valued.length ? valued.reduce((s, r) => s + diffOf(r), 0) / valued.length : null;
  return { n, avg, grade: grader(ws.wins, n) };
}

// 1行: 平均差枚 回数 店名 [ランク] …… 距離。ランクは他の画面と同じく後ろ。折り返さない(店名だけ省略記号)。name は整形・エスケープ済みの文字
export function nearRowHtml({ href, name, km, stat }) {
  const tag = href ? 'a' : 'div';
  const grade = !stat ? '' : stat.grade ? gradeBadge(stat.grade, '') : '<span class="near-row__nograde" title="3回未満はランクをつけません" aria-label="ランクなし(3回未満)">-</span>';
  const avg = !stat ? '集計中' : stat.avg == null ? '平均 該当なし' : `平均${signedMai(stat.avg)}`;
  const count = !stat ? '' : `<span class="near-row__n">${stat.n}回</span>`;
  return `<${tag} class="near-row${href ? ' near-row--link' : ''}"${href ? ` href="${href}"` : ''}><span class="near-row__avg">${avg}</span>${count}<span class="near-row__name">${name}</span>${grade}<span class="near-row__km">${kmText(km)}</span></${tag}>`;
}
