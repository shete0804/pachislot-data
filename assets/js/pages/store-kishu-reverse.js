// 店の分析: 機種からの逆引き(この機種が強い日)。曜日別と末尾(Nのつく日)別の平均差枚・勝率・日数を出す。
// rows = [{date: 'YYYY-MM-DD', diff: 差枚, units?: 台数}] (選んだ機種の1日ぶんの行)。ここではデータを読まない(配線は別作業)。
import { escapeHtml, signedMai } from '../format.js';

const NONE = '該当なし'; // 仕様書 A-3
const WEEK = ['日', '月', '火', '水', '木', '金', '土'];
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// 曜日(0-6)・末尾(0-9)ごとに、日ごとの差枚を集める。日付・差枚が読めない行は数えない。
export function kishuReverseGroups(rows) {
  const week = WEEK.map(() => []);
  const tail = Array.from({ length: 10 }, () => []);
  for (const r of Array.isArray(rows) ? rows : []) {
    const hit = r && /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(String(r.date ?? ''));
    const v = r && num(r.diff);
    if (!hit || v === null) continue;
    const d = new Date(Date.UTC(Number(hit[1]), Number(hit[2]) - 1, Number(hit[3])));
    if (Number.isNaN(d.getTime())) continue;
    week[d.getUTCDay()].push(v);
    tail[Number(hit[3]) % 10].push(v);
  }
  return { week, tail };
}

const stat = (arr) => (arr.length ? {
  n: arr.length,
  avg: arr.reduce((a, v) => a + v, 0) / arr.length,
  win: arr.filter((v) => v > 0).length / arr.length,
} : null);

function table(title, head, labels, groups) {
  const stats = groups.map(stat);
  const best = stats.reduce((b, s, i) => (s && (b < 0 || s.avg > stats[b].avg) ? i : b), -1);
  const body = labels.map((label, i) => {
    const s = stats[i];
    if (!s) return `<tr><th scope="row">${escapeHtml(label)}</th><td class="num" colspan="3">${NONE}</td></tr>`;
    const cls = s.avg > 0 ? ' plus' : s.avg < 0 ? ' minus' : '';
    return `<tr${i === best ? ' class="best"' : ''}><th scope="row">${escapeHtml(label)}</th>`
      + `<td class="num${cls}">${escapeHtml(signedMai(Math.round(s.avg)))}</td>`
      + `<td class="num">${Math.round(s.win * 100)}%<small>(${Math.round(s.win * s.n)}勝/${s.n}日)</small></td><td class="num">${s.n}日</td></tr>`; // 仕様書 A-2: 勝率は「n%(n勝/n日)」
  }).join('');
  return `<section class="kishu-reverse-block"><h4>${escapeHtml(title)}</h4>`
    + `<div class="table-scroll" style="overflow-x:auto"><table class="kishu-reverse">`
    + `<thead><tr><th scope="col">${escapeHtml(head)}</th><th scope="col">平均差枚</th><th scope="col">勝率</th><th scope="col">日数</th></tr></thead>`
    + `<tbody>${body}</tbody></table></div></section>`;
}

export function renderKishuReverse(el, rows) {
  const { week, tail } = kishuReverseGroups(rows);
  const html = week.every((a) => !a.length)
    ? `<p class="muted">${NONE}</p>`
    : table('曜日別', '曜日', WEEK.map((w) => `${w}曜日`), week)
      + table('末尾別(Nのつく日)', '日', tail.map((_, i) => `${i}のつく日`), tail);
  if (el) el.innerHTML = html;
  return html;
}
