// 日付送りの共通部品: 「昨日」「今日」「明日」のボタン列
// 使い方: 表示したい所に dayQuickNavHtml(いま見ている日, 今日) を入れ、押された所で pickedDay(event) を読む
// 日付入力の未来禁止は呼び出し側の入力欄で行う(明日ボタンはそのまま残す)

const isoOk = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(String(iso ?? ''));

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
