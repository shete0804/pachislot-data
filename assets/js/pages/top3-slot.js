// 3位以内のカードに付ける有料3項目の枠(ランキングの機種別・シリーズ別と、機種ページで共通)
import { fetchMemberTop3, fetchTop3Stores } from '../api.js';
import { member } from '../auth.js';
import { mask, paywallBox } from '../paywall.js';
import { escapeHtml } from '../format.js';
import { once } from './cache.js';

// 3位以内のカードの有料3項目(その日に強い機種・強い末尾・直近6回の勝ち負け。「その日」は今日と同じ日にち)。
// 枠の場所だけカードに置き、あとから埋める。データが無い店は枠ごと消す。
// 会員でない人には中身を取りに行かず、ダミー値の黄色枠だけを出す(本物の数字は静的ファイルにも未ログインの応答にもない)
export const top3Slot = (number) => (number ? `<div class="top3" data-no="${number}"></div>` : '');
const top3Row = (label, value) => `<span class="top3__row"><span class="top3__label">${label}</span>${value}</span>`;
const top3Lock = () => paywallBox([
  top3Row('強い機種', mask('████████ / ████████')),
  top3Row('強い末尾', mask('末尾█ / 末尾█')),
  top3Row('直近6回(新しい順)', mask('□□□□□□')),
].join(''), '今日に強い機種・末尾(有料)');
const top3Open = (day, item) => {
  const rows = [];
  if (item.m) rows.push(top3Row('強い機種', escapeHtml(item.m.join(' / '))));
  if (item.t) rows.push(top3Row('強い末尾', escapeHtml(item.t.join(' / '))));
  if (item.r) {
    const marks = item.r.map(([ym, win]) => `<span class="top3__${win ? 'win' : 'lose'}" title="20${String(ym).slice(0, 2)}年${Number(String(ym).slice(2))}月">${win ? '○' : '×'}</span>`).join('');
    rows.push(top3Row('直近6回(新しい順)', marks));
  }
  return `<div class="paywall paywall--open" data-label="${day}日に強い機種・末尾">${rows.join('')}</div>`;
};
export async function fillTop3(list, current) {
  const slots = [...list.querySelectorAll('.top3[data-no]')];
  if (!slots.length) return;
  const has = await once('top3-has', fetchTop3Stores);
  if (!current()) return;
  const day = new Date().getDate();
  await Promise.all(slots.map(async (slot) => {
    const number = Number(slot.dataset.no);
    if (!has.has(number)) {
      slot.remove();
    } else if (!member) {
      slot.innerHTML = top3Lock();
    } else {
      const item = (await once(`top3:${number}`, () => fetchMemberTop3(number)))?.d?.[day];
      if (item) slot.innerHTML = top3Open(day, item);
      else slot.remove();
    }
  }));
}
