// アノスロ型の店カード・順位札・もっと見る
import { escapeHtml, gradeBadge, realTag, signedMai, slashDate } from './format.js';
import { strengthGrade } from './rank.js';

export const rankBadge = (text) => `<span class="pill pill--rank">🏆 ${escapeHtml(text)}</span>`;

// 差枚の大きな数字。値が無い日は「-」。マイナスの日は実差枚の札を付ける
export const diffNumberHtml = (avgDiff) => (avgDiff == null ? '<span class="big-num">-</span>'
  : `<span class="big-num ${avgDiff >= 0 ? 'plus' : 'minus'}">${signedMai(avgDiff)}</span>${realTag(avgDiff)}`);

// 周年・特定日の強さランク。直近の記録(recent)のプラスだった割合で決め、3回未満は判定しない
export const recentGrade = (recs) => strengthGrade((recs || []).filter((r) => r.avg_diff > 0).length, (recs || []).length);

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
  const wins = recs.filter((r) => r.avg_diff > 0).length;
  const rate = `${Math.round((wins / recs.length) * 100)}%`;
  return `平均 <b class="recent-num">${maiHtml(avg)}</b>・勝率 <b class="recent-num">${rate}</b><small class="recent-sample">（${wins}勝 / ${recs.length}日）</small>`;
}

// 直近の実績
function recentHtml(recs, unit) {
  if (!recs.length) return '';
  return `<div class="card__recent">直近${recs.length}${unit} ${periodText(recs)}</div>`;
}

// card: { kind: 'anniv'|'event'|'data', title, chips[], name, area, rank, lastLabel, last, figure, recent, summary, href }
// href が無いカードは「タップで店の詳細」を出さない。summary(期間の集計の文)か recent(直近の記録)を下に出す。
// figure を渡すと、前回の数字の代わりにそれを出す。
export function storeCard(card) {
  const icon = { anniv: '🎉', event: '📅', data: '🏆' }[card.kind];
  const unit = card.kind === 'anniv' ? '年' : '回';
  // 強さランクは周年・特定日のカードだけ(順位の根拠の数字を出すカード kind=data には付けない)
  const grade = card.kind === 'data' ? '' : gradeBadge(recentGrade(card.recent));
  const band = `<div class="card__band card__band--${card.kind}">${icon} ${escapeHtml(card.title)}${(card.chips || []).map((c) => ` <span class="pill">${escapeHtml(c)}</span>`).join('')}${grade && ` ${grade}`}</div>`;
  if (card.compact) {
    // 低いカード: 左に店名・エリア・順位、右に前回の枚数
    const right = card.figure ?? (card.last
      ? `${diffNumberHtml(card.last.avg_diff)}<span class="pill pill--data">${escapeHtml(card.lastLabel)} ${slashDate(card.last.date).replace(/^\d+\//, '')}</span>`
      : `<span class="pill">${escapeHtml(card.lastLabel)}の記録なし</span>`);
    return `<article class="card card--compact${card.href ? ' card--link' : ''}" data-kind="${card.kind}">
    ${band}
    <div class="card__body card__body--compact">
      <div class="card__main">
        <div class="card__name">${escapeHtml(card.name)}${card.area ? ` <span class="card__area">${escapeHtml(card.area)}</span>` : ''}</div>
        ${card.rank ? rankBadge(card.rank) : ''}
      </div>
      <div class="card__side">${right}</div>
    </div>
    ${card.summary ? `<div class="card__recent">${card.summary}</div>` : recentHtml(card.recent || [], unit)}
    ${card.href ? `<a class="card__go" href="${escapeHtml(card.href)}">店の詳細</a>` : ''}
  </article>`;
  }
  const main = `${card.rank ? rankBadge(card.rank) : ''}
      <div class="card__name">${escapeHtml(card.name)}</div>
      ${card.area ? `<div class="card__area">${escapeHtml(card.area)}</div>` : ''}
      ${card.figure ?? lastNumberHtml(card.lastLabel, card.last)}`;
  // lead(順位の根拠の数字)を渡すと、左に大きく出し、右に店名・ほかの数字を出す
  const body = card.lead
    ? `<div class="card__body card__body--lead"><div class="card__lead">${card.lead}</div><div class="card__main">${main}</div></div>`
    : `<div class="card__body">${main}</div>`;
  return `<article class="card${card.href ? ' card--link' : ''}" data-kind="${card.kind}">
    ${band}
    ${body}
    ${card.extra || ''}
    ${card.summary ? `<div class="card__recent">${card.summary}</div>` : recentHtml(card.recent || [], unit)}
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
