// 現在地と距離(店の一覧と今日の候補3店で共通)。現在地は端末の中だけで使い、どこにも送らない・保存しない

export function distanceKm(lat1, lng1, lat2, lng2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a))); // 丸め誤差で a が 1 をわずかに超えても NaN にしない
}

export function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('unsupported')); return; }
    navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), reject, { enableHighAccuracy: false, timeout: 10000 });
  });
}

// 距離が数でない(座標が壊れている)ときは「NaNkm」にせず「該当なし」(仕様書 A-3)
export const kmText = (km) => (km == null || km === '' || !Number.isFinite(Number(km)) ? '該当なし'
  : `${Math.round(Number(km) * 10) / 10 < 10 ? Number(km).toFixed(1) : Math.round(Number(km))}km`); // 9.96 を「10.0km」にしない(10km と出す)
