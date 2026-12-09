// 朝の抽選まとめ(無料): 今日の狙い店のうち、抽選・入場の時間が分かる店を、時刻の早い順に並べる
import { escapeHtml } from './format.js';

const V2_URL = new URL('../', import.meta.url);

// lottery_info の最初の時刻(例 "09:30 抽選 ...")を分にする。読めない店は最後
function firstMinutes(text) {
  const m = /(\d{1,2}):(\d{2})/.exec(text);
  return m ? Number(m[1]) * 60 + Number(m[2]) : Infinity;
}

// 「09:30 抽選 09:45 締切」を時刻ごとの1行ずつに分ける
function steps(text) {
  const parts = text.replace(/\s+/g, ' ').trim().split(/(?<![\d:])(?=\d{1,2}:\d{2})/).map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts : [text];
}

// targets: [{ store: { slug, name, ward, lottery_info } }]。抽選情報のある店が無ければ何も出さない
export function lotterySection(targets, numbers) {
  const rows = targets
    .map((t) => ({ store: t.store, text: (t.store.lottery_info || '').trim() }))
    .filter((r) => r.text)
    .sort((a, b) => firstMinutes(a.text) - firstMinutes(b.text) || a.store.name.localeCompare(b.store.name, 'ja'));
  if (!rows.length) return '';
  const items = rows.map(({ store, text }) => {
    const number = numbers[store.slug];
    const name = escapeHtml(store.name);
    const head = number ? `<a href="${escapeHtml(new URL(`s/${number}/`, V2_URL).href)}">${name}</a>` : name;
    return `<li class="lottery-item"><div class="lottery-name">${head}${store.ward ? ` <small>${escapeHtml(store.ward)}</small>` : ''}</div>
      <ul class="lottery-steps">${steps(text).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul></li>`;
  }).join('');
  return `<section class="lottery" aria-label="朝の抽選まとめ">
    <h3 class="lottery-title">朝の抽選まとめ <small>${rows.length}店・時刻の早い順</small></h3>
    <ol class="lottery-list">${items}</ol></section>`;
}
