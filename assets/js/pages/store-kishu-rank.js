// 店の分析(F-20): 半年(直近180日)で強い機種の番号付きランキング。描くだけで、ここではデータを読まない(配線は別作業)。
// rows = [{machine: 機種名, date: 'YYYY-MM-DD', diff: その日のその機種の平均差枚}] を受け取る。
// 機種ごとに 平均差枚(日ごとの平均の平均)・勝ち日数(平均差枚>0 の日)・日数 を出し、平均差枚の高い順に 1位・2位… と並べる。
import { escapeHtml, signedMai, NO_DATA } from '../format.js';
import { canonName } from './store-kishu.js';

const DAYS = 180;
const DASH = NO_DATA; // 数値が無いときは「該当なし」(他の表と同じ)
const numText = (v, unit) => (Number.isFinite(v) ? `${v.toLocaleString('ja-JP')}${unit}` : DASH); // 数でない値・undefined・null は —
const num = (v) => (v === null || v === undefined || v === '' || typeof v === 'boolean' || (typeof v === 'string' && v.trim() === '') || !Number.isFinite(Number(v)) ? null : Number(v));

// 集計だけ(描画と分けてある)。today を渡すとその日から180日さかのぼる。日付が読めない行・差枚が数でない行は数えない。
export function kishuRankRows(rows, today = new Date()) {
  const end = today instanceof Date && Number.isFinite(today.getTime()) ? today : new Date();
  const from = new Date(end.getFullYear(), end.getMonth(), end.getDate() - DAYS + 1).getTime();
  const to = new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1).getTime();
  const by = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const hit = r && String(r.machine ?? '').trim() ? /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(r.date ?? '')) : null;
    const v = r ? num(r.diff) : null;
    if (!hit || v === null) continue;
    const t = new Date(Number(hit[1]), Number(hit[2]) - 1, Number(hit[3])).getTime();
    const chk = new Date(t); if (chk.getMonth() !== Number(hit[2]) - 1 || chk.getDate() !== Number(hit[3])) continue; // 2026-13-45 や 2月30日のような存在しない日付は、繰り上がって範囲に入ってしまうので数えない
    if (!(t >= from && t < to)) continue; // 日付が読めない(数でない値)行は「t < from」も「t >= to」も偽になって通ってしまうので、範囲に入るものだけ数える
    const key = String(canonName(String(r.machine).trim())).trim(); // 同じ機種の別表記(スロットバラエティー等)は1つにまとめる(機種の総合と同じ)
    const a = by.get(key) || { machine: key, sum: 0, days: 0, wins: 0, gs: 0, gn: 0, us: 0, un: 0, byDate: new Map() };
    const dk = t; const same = a.byDate.get(dk); // 別表記を1つにまとめた結果、同じ日が2行になる時は日数を二重に数えない(その日の平均にする)
    if (same) { same.n += 1; same.s += v; } else a.byDate.set(dk, { s: v, n: 1 });
    const g = num(r.g); if (g !== null && g > 0) { a.gs += g; a.gn += 1; } // 平均G(任意の列 g)。ある日だけで平均する(T2336: 仕様の「平均G」)
    const u = num(r.units); if (u !== null && u > 0) { a.us += u; a.un += 1; } // 台数(任意の列 units)。仕様書 2026-12-15: 平均G → 台数。ある日だけで平均する
    by.set(key, a);
  }
  for (const a of by.values()) for (const d of a.byDate.values()) { const m = d.s / d.n; a.sum += m; a.days += 1; if (m > 0) a.wins += 1; }
  return [...by.values()]
    .map((a) => ({ machine: a.machine, avg: a.sum / a.days, wins: a.wins, days: a.days, g: a.gn ? Math.round(a.gs / a.gn) : null, units: a.un ? Math.round(a.us / a.un) : null, rate: Math.round((a.wins / a.days) * 100) }))
    .sort((a, b) => b.avg - a.avg || b.days - a.days || a.machine.localeCompare(b.machine, 'ja'));
}

export function renderKishuRank(el, rows, today) {
  const list = kishuRankRows(rows, today);
  const html = !list.length
    ? `<p class="state">${NO_DATA}</p>` // 他の画面の「該当なし」と同じ class(state)にそろえる
    : `<ol class="kishu-rank" style="list-style:none;margin:0;padding:0">${list.map((x, i) => {
      const shown = Math.round(x.avg); // 画面は丸めた枚数。「±0枚」になる値(-0.4など)は赤にしない
      const cls = shown > 0 ? ' plus' : shown < 0 ? ' minus' : '';
      return `<li style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;padding:8px 0;border-bottom:1px solid #e5e5e5">`
        + `<span class="rank-no" data-rank-no="${i + 1}" style="min-width:2.4em;font-weight:700">${i + 1}位</span>`
        + `<span class="rank-name" style="flex:1 1 8em;min-width:0;overflow-wrap:break-word;word-break:keep-all">${escapeHtml(x.machine)}</span>`
        + `<span class="num${cls}">平均${Number.isFinite(x.avg) ? escapeHtml(signedMai(Math.round(x.avg))) : DASH}</span>`
        + `<span class="muted">平均${x.g === null ? NO_DATA : `${x.g.toLocaleString('ja-JP')}G`}</span>`
        + `<span class="muted">${numText(x.units, '台')}</span>`
        + `<span class="muted">${numText(x.rate, '%')}<small>(${x.wins}勝/${x.days}日)</small></span></li>`; // 他の表と同じ「n%<small>(n勝/n日)</small>」の書き方
    }).join('')}</ol><p class="muted"><small>平均差枚の高い順 (${Math.max(...list.map((x) => x.days)) < DAYS ? `${Math.max(...list.map((x) => x.days))}日分` : `直近${DAYS}日`})</small></p>`; // 仕様書 A-7: 実際の日数が180日に足りないときは実際の日数を書く // 並び順の下に集計範囲を小さく書く(利用者の決まり)
  const out = `<section data-kishu-rank-top><h3>半年で強い機種</h3>${html}</section>`; // 機種タブの先頭に出す区画
  if (el) el.innerHTML = out;
  return out;
}
