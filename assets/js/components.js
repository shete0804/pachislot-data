// アノスロ型の店カード・順位札・もっと見る
import { member } from './auth.js';
import { escapeHtml, signedMai, slashDate } from './format.js';
import { mask, paywallBox } from './paywall.js';

export const rankBadge = (text) => `<span class="pill pill--rank">🏆 ${escapeHtml(text)}</span>`;

// 差枚の大きな数字。公開の値が null の日は非公開(マイナス)なので赤のぼかし。
export const diffNumberHtml = (avgDiff) => {
  if (avgDiff != null) return `<span class="big-num ${avgDiff >= 0 ? 'plus' : 'minus'}">${signedMai(avgDiff)}</span>`;
  return member ? '<span class="big-num">-</span>' : `<span class="big-num minus">-${mask('███')}枚</span>`;
};

// 前回1回分の数字
function lastNumberHtml(label, rec) {
  if (!rec) return `<div class="card__figure"><span class="pill">${escapeHtml(label)}の記録なし</span></div>`;
  return `<div class="card__figure">${diffNumberHtml(rec.avg_diff)} <span class="pill pill--data">${escapeHtml(label)} ${slashDate(rec.date)}</span></div>`;
}

// 値が全部そろっているときだけの平均(欠けた日があると偏るので null)
export function fullAverage(recs) {
  const values = recs.map((r) => r.avg_diff);
  if (!values.length || values.includes(null)) return null;
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length);
}
export const maiHtml = (v) => (v == null ? '-' : `<span class="${v >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`);

// 平均差枚と勝率の文
export function periodText(recs) {
  const avg = fullAverage(recs);
  const rate = avg == null ? '-' : `${Math.round((recs.filter((r) => r.avg_diff > 0).length / recs.length) * 100)}%`;
  return `平均 ${maiHtml(avg)}・勝率 ${rate}`;
}

// 会員に出す直近の実績
function recentHtml(recs, unit) {
  if (!recs.length) return '';
  return `<div class="card__recent">直近${recs.length}${unit} ${periodText(recs)}</div>`;
}

// card: { kind: 'anniv'|'event'|'data', title, chips[], name, area, rank, lastLabel, last, figure, paid, href }
// href が無いカードは「タップで店の詳細」を出さない。paid は黄色枠の中身(省くと直近6年・6回、null は枠なし)。
// memberText(会員向けの文)があれば、黄色枠の代わりにそれを出す。
// figure を渡すと、前回の数字の代わりにそれを出す。recent(会員の直近の記録)があれば黄色枠の代わりに実績を出す。
export function storeCard(card) {
  const icon = { anniv: '🎉', event: '📅', data: '🏆' }[card.kind];
  const unit = card.kind === 'anniv' ? '年' : '回';
  return `<article class="card${card.href ? ' card--link' : ''}" data-kind="${card.kind}">
    <div class="card__band card__band--${card.kind}">${icon} ${escapeHtml(card.title)}${(card.chips || []).map((c) => ` <span class="pill">${escapeHtml(c)}</span>`).join('')}</div>
    <div class="card__body">
      ${card.rank ? rankBadge(card.rank) : ''}
      <div class="card__name">${escapeHtml(card.name)}</div>
      ${card.area ? `<div class="card__area">${escapeHtml(card.area)}</div>` : ''}
      ${card.figure ?? lastNumberHtml(card.lastLabel, card.last)}
    </div>
    ${card.memberText ? `<div class="card__recent">${card.memberText}</div>`
    : card.recent ? recentHtml(card.recent, unit)
    : card.paid === null ? '' : paywallBox(card.paid || `直近6${unit} 平均 ${mask('+███')}枚・勝率 ${mask('██')}%`)}
    ${card.href ? `<a class="card__go" href="${escapeHtml(card.href)}">タップで店の詳細</a>` : ''}
  </article>`;
}

// 最初の step 件を出し、「もっと見る」で step 件ずつ足す
export function moreList(root, items, render, step = 10) {
  const list = document.createElement('div');
  list.className = 'card-grid';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'more-button';
  let shown = 0;
  const grow = () => {
    list.insertAdjacentHTML('beforeend', items.slice(shown, shown + step).map(render).join(''));
    shown = Math.min(items.length, shown + step);
    button.textContent = `もっと見る(残り${items.length - shown}店)`;
    button.hidden = shown >= items.length;
  };
  button.addEventListener('click', grow);
  root.append(list, button);
  grow();
}
