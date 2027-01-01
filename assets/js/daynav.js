// 日付送りの共通部品: 「昨日」「今日」「明日」のボタン列
// 使い方: 表示したい所に dayQuickNavHtml(いま見ている日, 今日) を入れ、押された所で pickedDay(event) を読む
// 日付入力の未来禁止は呼び出し側の入力欄で行う(明日ボタンはそのまま残す)

import { dayLabel } from './format.js';

const isoOk =(iso) => /^\d{4}-\d{2}-\d{2}$/.test(String(iso ?? ''));

// ISO 日付(YYYY-MM-DD)に日数を足す。端末の時差に左右されないよう UTC で計算する
export function shiftISO(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

// ボタン列のHTML。baseISO と同じ日のボタンは押された状態(aria-pressed)にする
export function dayQuickNavHtml(baseISO, todayISO) {
  if (!isoOk(todayISO)) return '';
  const items = [['昨日', -1], ['今日', 0], ['明日', 1]];
  const buttons = items.map(([label, diff]) => {
    const iso = shiftISO(todayISO, diff);
    const current = iso === baseISO;
    return `<button type="button" class="day-quick__btn${current ? ' is-current' : ''}" data-day-quick="${iso}" aria-pressed="${current}">${label}</button>`;
  });
  return `<div class="day-quick" role="group">${buttons.join('')}</div>`;
}

// クリックイベント(または要素)から、押されたボタンの日付(YYYY-MM-DD)を取り出す。該当なしは null
export function pickedDay(eventOrElement) {
  const el = eventOrElement?.target ?? eventOrElement;
  const btn = el?.closest ? el.closest('[data-day-quick]') : null;
  const iso = btn?.dataset?.dayQuick;
  return isoOk(iso) ? iso : null;
}

// 前後の日ボタン + 日付入力。ボタンは「← 12/17(木)」「12/19(土) →」の形
// prevLabel / nextLabel は「12/17(木)」のような日付文字列(矢印はここで付ける)。dateValue は YYYY-MM-DD
// 押されたとき: ボタンは data-daynav-step(-1 / 1)、日付入力は data-daynav-date で取り出せる
const escAttr = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 'YYYY-MM-DD' → '12/20(日)'
export function dateLabel(iso) {
  if (!isoOk(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return dayLabel(new Date(y, m - 1, d));
}

// 次の月の末日(YYYY-MM-DD)。先の日付はここまで
export function nextMonthEndISO(now = new Date()) {
  const t = new Date(now.getFullYear(), now.getMonth() + 2, 0);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

export function daynavHtml(prevLabel, nextLabel, dateValue) {
  const val = isoOk(dateValue) ? dateValue : '';
  return `<div class="daynav" style="display:flex;align-items:center;justify-content:space-between;gap:6px;width:100%;max-width:720px;box-sizing:border-box">`
    + `<button type="button" class="daynav__btn daynav__prev" data-daynav-step="-1" style="flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:left">← ${escAttr(prevLabel)}</button>`
    + `<span class="daynav__datebox" style="position:relative;flex:0 1 auto;min-width:0;display:inline-flex;align-items:center;justify-content:center;padding:6px 10px;border:1px solid #ccc;border-radius:6px;white-space:nowrap"><span data-daynav-label>${escAttr(dateLabel(val))}</span>`
    + `<input type="date" class="daynav__date" data-daynav-date value="${val}" aria-label="日付" style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;box-sizing:border-box"></span>`
    + `<button type="button" class="daynav__btn daynav__next" data-daynav-step="1" style="flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:right">${escAttr(nextLabel)} →</button>`
    + `</div>`;
}

// ボタンの無効化と日付入力の範囲を設定する。opts: { prevDisabled, nextDisabled, min, max }
export function setDaynavState(root, opts = {}) {
  const el = root?.querySelector ? root : null;
  if (!el) return;
  const prev = el.querySelector('[data-daynav-step="-1"]');
  const next = el.querySelector('[data-daynav-step="1"]');
  const input = el.querySelector('[data-daynav-date]');
  if (prev) prev.disabled = !!opts.prevDisabled;
  if (next) next.disabled = !!opts.nextDisabled;
  if (input) {
    if (isoOk(opts.min)) input.min = opts.min; else input.removeAttribute('min');
    if (isoOk(opts.max)) input.max = opts.max; else input.removeAttribute('max');
    const label = el.querySelector('[data-daynav-label]');
    if (label) {
      label.textContent = dateLabel(input.value);
      if (!input.dataset.labelBound) {
        input.dataset.labelBound = '1';
        input.addEventListener('change', () => { label.textContent = dateLabel(input.value); });
      }
    }
  }
}

// クリック/変更イベントから { step } または { date } を取り出す。該当なしは null
export function daynavAction(eventOrElement) {
  const el = eventOrElement?.target ?? eventOrElement;
  const btn = el?.closest ? el.closest('[data-daynav-step]') : null;
  if (btn && !btn.disabled) return { step: Number(btn.dataset.daynavStep) };
  const inp = el?.closest ? el.closest('[data-daynav-date]') : null;
  if (inp && isoOk(inp.value)) return { date: inp.value };
  return null;
}
