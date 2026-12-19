// 店×日: day/?s=<店番号>&d=YYYY-MM-DD(d が無いときはいちばん新しい日)
// その日の成績は全部無料(2026-12-09 A案): 全体の数字、強かった機種・末尾、機種別・台番別・台番号の末尾の表。
// 有料なのは他の日と混ぜた分析(店ページ側)。
import { fetchDayUnits, fetchStore, fetchStoreDays, fetchStoreNumbers } from '../api.js';
import { dayLabel, escapeHtml, NO_DATA, slashDate } from '../format.js';
import { hasNoDiff, machineCard } from './store-day-machines.js';
import { chartCard } from './store-day-chart.js';
import { summaryCard } from './store-day-summary.js';
import { tailCard, unitCard } from './store-day-units.js';
import { fetchReport } from './store-more.js';
import { markChip } from './store-summary.js';
import { card, colored, daysAgo, dayValue, round1, toDate, value } from './store-parts.js';

const FREE_DAYS = 60; // 直近60日は台・機種ごとも全部取る決まり(docs/data_sources.md)。以前の30日は古い値
const SAME_DAY_LINKS = 12;

const href = (number, date) => `?s=${number}&d=${date}`;
const label = (date) => dayLabel(toDate(date));

// 隣の記録が本当に1日違いのときだけ「前日・翌日」と言う。間が空くときは「前の記録日・次の記録日」(日付を見ても食い違わない)
const isAdjacent = (a, b) => a && b && Math.round((toDate(a) - toDate(b)) / 86400000) === 1;

function dayNav(number, prev, next, date = '') {
  const prevName = !prev || isAdjacent(date, prev.date) ? '前日' : '前の記録日';
  const nextName = !next || isAdjacent(next.date, date) ? '翌日' : '次の記録日';
  const link = (row, id, rel, text) => (row
    ? `<a id="${id}" rel="${rel}" href="${href(number, row.date)}">${text}</a>` : '<span></span>');
  return `<nav class="day-nav" aria-label="日の移動">
    ${link(prev, 'prev-day', 'prev', `← ${prevName} ${prev && label(prev.date) !== NO_DATA ? label(prev.date) : ''}`)}
    ${link(next, 'next-day', 'next', `${nextName} ${next && label(next.date) !== NO_DATA ? label(next.date) : ''} →`)}
  </nav>`;
}

// 前日との差(平均差枚)。前日がちょうど1日前で、両方に値があるときだけ出す
function diffFromPrev(day, prevDay) {
  const now = value(day);
  const before = prevDay && value(prevDay);
  if (now == null || before == null) return '';
  const gap = new Date(toDate(day.date) - toDate(prevDay.date)).getTime();
  if (Math.round(gap / 86400000) !== 1) return '';
  return `前日比 ${colored(round1(now - before))}`;
}

function totalCard(day, wins, units, total, prevDay) {
  const tile = (name, num, sub = '') => `<div class="tile"><small>${name}</small><b>${num}</b>${sub && `<small>${sub}</small>`}</div>`;
  // 値が無い・数でない(空文字など)ときは colored が色を付けず「該当なし」だけ出す(仕様書 A-3)
  const totalText = colored(total);
  // 勝ち台数が欠けているときに「undefined勝」「NaN%」を出さない
  const hasRate = Number(units) > 0 && wins != null && wins !== '' && Number.isFinite(Number(wins)) && Number(wins) >= 0 && Number(wins) <= Number(units); // 勝ち台数が台数より多い食い違いで100%超を出さない。 空文字は Number('')=0 で「0%(0勝)」になるので値なし扱い
  return card('data', 'total', '📊 全体の数字', `<div class="stat-tiles stat-tiles--two">
      ${tile('総差枚', totalText)}
      ${tile('平均差枚', dayValue(day), diffFromPrev(day, prevDay))}
      ${tile('平均G', day.avg_g == null || day.avg_g === '' || !Number.isFinite(Number(day.avg_g)) ? '該当なし' : `${Number(day.avg_g).toLocaleString('ja-JP')}G`)}
      ${tile('勝率', hasRate ? `${Math.round((100 * wins) / units)}%` : '該当なし', hasRate ? `(${Number(wins).toLocaleString('ja-JP')}勝/${Number(units).toLocaleString('ja-JP')}台)` : '')}
    </div>`);
}

// "☆機種名 ◯末尾4" の形。機種名に空白があるので、印の前だけで区切る
function bestCard(best) {
  const title = '🏅 強かった機種・台番号の末尾';
  const items = (typeof best === 'string' ? best : '').split(/\s+(?=[☆◎◯○▲△])/).filter(Boolean);
  const isTail = (item) => item.slice(1).startsWith('末尾');
  const group = (name, list) => (list.length
    ? `<h3 class="data-sub">${name}</h3><ul class="day-chips day-chips--wrap">${list.map((i) => `<li>${markChip(i)}</li>`).join('')}</ul>` : '');
  const body = group('機種', items.filter((i) => !isTail(i))) + group('台番号の末尾', items.filter(isTail));
  return card('data', 'best', title, body || '<p class="state">この日の強かった機種・台番号の末尾のデータがありません</p>');
}

function sameDayCard(number, days, date) {
  const rows = days.filter((r) => r.date && r.date !== date && String(r.date).slice(8) === date.slice(8)).slice(0, SAME_DAY_LINKS);
  if (!rows.length) return '';
  return card('data', 'same-day', `📅 ほかの月の${Number(date.slice(8))}日`, `<ul class="day-chips day-chips--links">${rows
    .map((r) => `<li><a class="tap-link" href="${href(number, r.date)}">${slashDate(r.date)}</a></li>`).join('')}</ul>`);
}

async function load(app, number) {
  const numbers = await fetchStoreNumbers();
  const slug = Object.keys(numbers).find((s) => numbers[s] === number);
  const store = slug && (await fetchStore(slug));
  if (!store) {
    app.innerHTML = '<h1 class="page-title">店が見つかりません</h1><a class="day-link" href="../stores/">店を探す</a>';
    return;
  }
  const [days, report] = await Promise.all([fetchStoreDays(slug), fetchReport(number).catch(() => null)]); // 強かった機種・勝率の取得に失敗しても、ページ全体を「読み込めませんでした」にしない(その部分だけ「該当なし」)
  const asked = new URLSearchParams(location.search).get('d') || '';
  // 形が日付でない値(d=abc など)は、文字の大小比較で前日・翌日が狂うので、いちばん新しい日として扱う。2026-13-45 のような形だけ正しい日は従来どおり「データがありません」
  const date = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : days[0]?.date || '';
  const day = days.find((r) => r.date === date);
  // days は新しい順。データが無い日を指定されても、前後の日へは移れるようにする
  const prev = days.find((r) => r.date < date);
  const next = [...days].reverse().find((r) => r.date > date);
  const name = store.name || slug;
  // データが無い日でも、読める日付なら見出しに出す(空欄にしない)
  const title = /^\d{4}-\d{2}-\d{2}$/.test(date) ? `${slashDate(date)}${(/\((.)\)$/.exec(label(date)) || [])[1] ? `(${/\((.)\)$/.exec(label(date))[1]})` : ''}` : ''; // 2026-13-45 のような無い日で、曜日の所に「な」(該当なし の1字)を出さない
  document.title = `${name} ${title ? `${title}の` : ''}出玉データ | パチスロ周年日検索`;

  const parts = [
    `<h1 class="page-title">${escapeHtml(name)}${title ? `<small class="page-title__sub">${title}</small>` : ''}</h1>`, // 日付が読めないとき空の見出し部品を出さない
    `<a class="day-link" href="../s/${number}/">この店のページ</a>`,
    dayNav(number, prev, next, date),
  ];
  if (!day) {
    parts.push('<p class="state">データなし(この日は取得も補完もできていません。分母にも入れていません)</p>'); // 利用者の決まり: 埋められない日だけ「データなし」と表示する
  } else {
    const recent = date >= daysAgo(FREE_DAYS);
    let [wins, units, best, total] = report?.[date] || [];
    // 台番の取得に失敗しても、上の全体の数字は残す(下は「データなし」)
    const rows = recent ? await fetchDayUnits(slug, date).catch(() => null) : null;
    // 日別の報告が取れなかった日は、台番のデータから勝ち台数・台数・総差枚を数える(「該当なし」のままにしない)
    const missing = (v) => v == null || v === '' || !Number.isFinite(Number(v));
    if (rows?.length && !hasNoDiff(rows) && (missing(wins) || missing(units) || missing(total))) {
      const ds = rows.filter((u) => u.diff != null && u.diff !== '' && Number.isFinite(Number(u.diff))).map((u) => Number(u.diff));
      if (ds.length) {
        // 勝ち台数と台数は組で入れ替える(片方だけ置くと勝率が食い違う)。総差枚だけ欠けた日も台番の合計で埋める
        if (missing(wins) || missing(units)) {
          wins = ds.filter((v) => v > 0).length;
          units = ds.length;
        }
        if (missing(total)) total = ds.reduce((s, v) => s + v, 0);
      }
    }
    parts.push(totalCard(day, wins, units, total, prev), bestCard(best));
    // 台番号のデータは直近60日分(FREE_DAYS)
    if (recent) {
      const units = rows;
      if (units?.length) parts.push(summaryCard(units), machineCard(units, number), unitCard(units), chartCard(units), tailCard(units));
      else parts.push(card('data', 'machines', '🎰 機種別の表・台番別の表', units === null ? '<p class="state">機種別の表・台番別の表を読み込めませんでした。時間をおいて開き直してください</p>' : '<p class="state">機種別の表・台番別の表: データなし</p>')); // 取得の失敗(null)を「データなし」(取得も補完もできない日)と同じ文にしない
    } else {
      // 古い日は「記録なし」ではなく、台番別の表を見られる範囲を伝える(仕様書 2026-12-14)
      parts.push(card('data', 'machines', '🎰 機種別の表・台番別の表',
        `<p class="state">台番別のデータは直近${FREE_DAYS}日分(${slashDate(daysAgo(FREE_DAYS))}以降)だけ残っています。この日は全体の数字までです。</p>`));
    }
    parts.push(sameDayCard(number, days, date), dayNav(number, prev, next, date));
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
    app.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
    app.querySelector('#retry').addEventListener('click', () => showStoreDay(app, number));
  }
}
