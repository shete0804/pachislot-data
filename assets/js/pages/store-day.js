// 店×日: day/?s=<店番号>&d=YYYY-MM-DD(d が無いときはいちばん新しい日)
// 無料は全体の数字と強かった機種・末尾(直近30日)。機種別の表と台番ごとの表は有料なので、
// データは読まずにダミー値だけを出す。
import { member } from '../auth.js';
import { fetchMemberReport, fetchStore, fetchStoreDays, fetchStoreNumbers } from '../api.js';
import { dayLabel, escapeHtml, signedMai, slashDate } from '../format.js';
import { mask, paywallBox } from '../paywall.js';
import { MACHINE_HEAD } from './store-day-machines.js';
import { UNIT_HEAD } from './store-day-units.js';
import { fetchReport } from './store-more.js';
import { card, daysAgo, dayValue, hiddenValue, table, toDate, upsell } from './store-parts.js';

const FREE_DAYS = 30;
const SAME_DAY_LINKS = 12;

const href = (number, date) => `?s=${number}&d=${date}`;
const label = (date) => dayLabel(toDate(date));

function dayNav(number, prev, next) {
  const link = (row, id, rel, text) => (row
    ? `<a id="${id}" rel="${rel}" href="${href(number, row.date)}">${text}</a>` : '<span></span>');
  return `<nav class="day-nav" aria-label="日の移動">
    ${link(prev, 'prev-day', 'prev', `← 前の日 ${prev ? label(prev.date) : ''}`)}
    ${link(next, 'next-day', 'next', `次の日 ${next ? label(next.date) : ''} →`)}
  </nav>`;
}

function totalCard(day, wins, units, total, recent) {
  const tile = (name, num, sub = '') => `<div class="tile"><small>${name}</small><b>${num}</b>${sub && `<small>${sub}</small>`}</div>`;
  let totalText = '-';
  if (day.avg_diff == null) totalText = hiddenValue();
  // 総差枚のファイルはプラスの日だけ。会員が見るマイナスの日は「-」のまま
  else if (total != null) totalText = `<span class="plus">${signedMai(total)}</span>`;
  return card('data', 'total', '📊 全体の数字', `<div class="stat-tiles stat-tiles--two">
      ${tile('総差枚', totalText)}
      ${tile('平均差枚', dayValue(day))}
      ${tile('平均G', day.avg_g == null ? '-' : `${day.avg_g.toLocaleString('ja-JP')}G`)}
      ${tile('勝率', units ? `${Math.round((100 * wins) / units)}%` : '-', units ? `${wins}/${units}台` : '')}
    </div>${day.avg_diff == null ? upsell('マイナスの日の差枚を見る') : ''}`);
}

// "☆機種名 ◯末尾4" の形。機種名に空白があるので、印の前だけで区切る
function bestCard(best, shown) {
  const title = '🏅 強かった機種・末尾';
  if (!shown) return card('data', 'best', title, paywallBox('31日より前の優秀機種・末尾を見る'));
  const items = (best || '').split(/\s+(?=[☆◎◯○▲△])/).filter(Boolean);
  const isTail = (item) => item.slice(1).startsWith('末尾');
  const group = (name, list) => (list.length
    ? `<h3 class="data-sub">${name}</h3><ul class="day-chips day-chips--wrap">${list.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>` : '');
  const body = group('機種', items.filter((i) => !isTail(i))) + group('末尾', items.filter(isTail));
  return card('data', 'best', title, body || '<p class="state">この日の優秀機種・末尾はありません</p>');
}

function paidCard(id, title, head, text) {
  const dummy = head.map((h, i) => mask(h === '機種' ? '●●●●' : h.includes('差枚') ? '+███' : '███'));
  return card('data', id, title, paywallBox(`${table(head, [dummy, dummy, dummy])}${text}`));
}

function sameDayCard(number, days, date) {
  const rows = days.filter((r) => r.date !== date && r.date.slice(8) === date.slice(8)).slice(0, SAME_DAY_LINKS);
  if (!rows.length) return '';
  return card('data', 'same-day', `📅 ほかの月の${Number(date.slice(8))}日`, `<ul class="day-chips day-chips--links">${rows
    .map((r) => `<li><a href="${href(number, r.date)}">${slashDate(r.date)} ›</a></li>`).join('')}</ul>`);
}

async function load(app, number) {
  const numbers = await fetchStoreNumbers();
  const slug = Object.keys(numbers).find((s) => numbers[s] === number);
  const store = slug && (await fetchStore(slug));
  if (!store) {
    app.innerHTML = '<h1 class="page-title">店が見つかりません</h1><a class="day-link" href="../stores/">店を探す →</a>';
    return;
  }
  const [days, report, older] = await Promise.all([fetchStoreDays(slug), fetchReport(number), fetchMemberReport(number)]);
  const date = new URLSearchParams(location.search).get('d') || days[0]?.date || '';
  const day = days.find((r) => r.date === date);
  // days は新しい順。データが無い日を指定されても、前後の日へは移れるようにする
  const prev = days.find((r) => r.date < date);
  const next = [...days].reverse().find((r) => r.date > date);
  const name = store.name || slug;
  const title = day ? `${slashDate(date)}(${label(date).slice(-2, -1)})` : '';
  document.title = `${name} ${title}の出玉データ | パチスロ周年日検索`;

  const parts = [
    `<h1 class="page-title">${escapeHtml(name)}<small class="page-title__sub">${title}</small></h1>`,
    `<a class="day-link" href="../s/${number}/">この店のページ →</a>`,
    dayNav(number, prev, next),
  ];
  if (!day) {
    parts.push('<p class="state">この日のデータはありません</p>');
  } else {
    const recent = date >= daysAgo(FREE_DAYS);
    const [wins, units, best, total] = (recent && report?.[date]) || [];
    parts.push(totalCard(day, wins, units, total, recent), bestCard(recent ? best : older?.[date], recent || member));
    // 台番号のデータが残っているのは直近30日だけ
    if (recent) {
      parts.push(
        paidCard('machines', '🎰 機種別の表', MACHINE_HEAD, '機種別の表を見る'),
        paidCard('units', '🔢 台番ごとの表', UNIT_HEAD, '台番ごとの表を見る'),
      );
    }
    parts.push(sameDayCard(number, days, date), dayNav(number, prev, next));
  }
  app.innerHTML = parts.join('');
}

export async function showStoreDay(app, number) {
  // 県の選択は、店が決まっているこのページでは使わない
  document.getElementById('pref').hidden = true;
  app.classList.add('store-day');
  app.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    await load(app, number);
  } catch (error) {
    console.error(error);
    app.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">再読み込み</button>';
    app.querySelector('#retry').addEventListener('click', () => showStoreDay(app, number));
  }
}
