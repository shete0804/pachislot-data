// 店ページの出玉データ。数字はページに埋め込まず、開くたびに Supabase から読む。
// 集計と有料の範囲は classic.html の店舗詳細(会員でない人の表示)と同じ。
// 会員には日別データから出せる有料の数字を出し、それ以外の有料の所はダミー値をぼかして出す。
import {
  fetchMemberChange, fetchMemberDent, fetchMemberEvidence, fetchMemberNewMachine, fetchMemberAvoid, fetchMemberAnnivAround, fetchMemberAnniv, fetchMemberTailMatrix, fetchMemberHidden, fetchMemberKishu, fetchMemberReal, fetchDayUnits, fetchStores, fetchStoreNumbers, fetchStore, fetchStoreDays, fetchStoreHistory, fetchAnniversaryValues, fetchLocatedStores,
} from '../api.js';
import { copyDays, localStoresBySlugs } from '../snapshot.js';
import { member } from '../auth.js';
import { favoriteButton } from '../favorites.js';
import { recordVisit } from '../history.js';
import { maiHtml } from '../components.js';
import { matchingPatterns } from '../events.js';
import { escapeHtml, gradeBadge, signedMai, dayLabel } from '../format.js';
import { strengthGrade } from '../rank.js';
import {
  average, card, colored, daysAgo, dayValue, DEFAULT_SPAN, eventPatterns, avgHtml, locked, lockedMai, plusOf, rateLine, round1, statBars, sinceOf, spanLabel, spanLabelActual, spanTabs, table, toDate, toSpan, value,
} from './store-parts.js';
import {
  avgLine, bestAims, bindHistory, calendarCard, compareCard, fetchReport, historyCard, nearbyCard, patternCompareHtml, recentCompareHtml, scatterCard, yearCard,
} from './store-more.js';
import {
  bestCounts, machineCard, panels, selectTab, selectCut, annivSummary, summaryTiles, tabBar, tailCard, cutTabs,
} from './store-summary.js';
import { trendCard } from './store-trend.js';
import { distCard, fetchDist } from './store-dist.js';
import {
  fetchAnnivCount, fetchKishuMonth, fetchKishuRate, fetchKishuTop, kishuDayCard, kishuMonthCard, kishuRateCard, kishuTotalCard, clearRateRange, rateOptions, setRateCond,
} from './store-kishu.js';
import { fetchUnitsTotal, mountUnitTotals } from './store-units-total.js';
import { paywallBox } from '../paywall.js';
import { dentCard, fetchDentCount, lockedDentCard } from './store-dent.js';
import { fetchNewMachineCount, lockedNewMachineCard, newMachineCard } from './store-new-machine.js';
import { mountTailMatrix, lockedTailMatrixCard, tailDays } from './store-tail-matrix.js';
import { annivCard, annivDays, lockedAnnivCard } from './store-anniv.js';
import { changeCard, fetchChangeCount, lockedChangeCard } from './store-change.js';
import { avoidCard, fetchAvoidCount, lockedAvoidCard } from './store-avoid.js';
import { annivAroundCard, fetchAnnivAroundCount, lockedAnnivAroundCard } from './store-anniv-around.js';
import { fetchHiddenCount, hiddenCard, lockedHiddenCard } from './store-hidden.js';
import { fetchRealIndex, realBadge } from '../real.js';
import { lockedRealCard, realCard } from './store-real.js';
import { evidenceCard, fetchEvidenceCount, lockedEvidenceCard } from './store-evidence.js';

const RECENT_DAYS = DEFAULT_SPAN; // まとめの基本期間(180日)。県平均との比較・状態バッジもこの期間
const LIST_ROWS = 30;
// T1797: 上の4カードの期間ボタン用のCSS(HTMLを触らずここで読み込む)
if (typeof document !== 'undefined' && !document.querySelector('link[data-store-period]')) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('../../css/store_period.css', import.meta.url).href;
  link.dataset.storePeriod = '1';
  document.head.append(link);
}
const COUNT_OPTIONS = [3, 6, 12, 24, 50];
const toPeriod = (v) => (v === 'all' ? v : Number(v));

// 直近2年は days、それより前は履歴ファイル(読めなければ days だけ)。同じ日は days を優先し、新しい順で返す
async function fetchDaysWithHistory(slug) {
  // 履歴ファイルが無い(404)・読めない店は、履歴なし(データなし)として days だけで描く。画面を壊さない
  const [days, history] = await Promise.all([fetchStoreDays(slug), Promise.resolve().then(() => fetchStoreHistory(slug)).catch((error) => { console.error(error); return null; })]);
  if (!history || !history.length) return days;
  const have = new Set(days.map((r) => r.date));
  const old = history.filter((r) => r.date && !have.has(r.date) && have.add(r.date)); // 履歴の中の同じ日も1回だけ(T1015)
  return [...days, ...old].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

function plusAvg(recs) {
  const pos = recs.map(value).filter((v) => v > 0);
  return pos.length ? signedMai(round1(average(pos))) : '該当なし';
}

function recentCard(days, span = DEFAULT_SPAN) {
  const rows = days.filter((r) => r.date >= sinceOf(span));
  const valuedDays = rows.filter((r) => value(r) !== null).length; // 見出しの日数も勝率の分母と同じ「差枚が取れた日」で数える(見出しと(n勝/n日)がずれない)
  const title = `📊 ${valuedDays ? spanLabelActual(span, valuedDays) : rows.length ? spanLabelActual(span, rows.length) : spanLabel(span)}の成績`; // 0日のとき「0日分の成績」と、下の「直近180日のデータがありません」が食い違わない
  if (!rows.length) return card('data', 'recent', title, `${spanTabs(span)}<p class="state">${spanLabel(span)}のデータがありません</p>`);
  const wins = rows.filter((r) => value(r) > 0).length;
  const valuedCount = rows.filter((r) => value(r) !== null).length; // 差枚が取れていない日は勝率の日数に入れない
  const summary = table(['平均差枚', 'プラス日の平均', '勝率'], [
    [avgHtml(rows), plusAvg(rows), plusOf(wins, valuedCount)],
  ]);
  const daily = `<h3 class="data-sub">日別(新しい順・直近${Math.min(rows.length, LIST_ROWS)}日分)</h3>${table(['日付', '平均差枚'],
    rows.slice(0, LIST_ROWS).map((r) => [dayLabel(toDate(r.date)), dayValue(r)]))}`;
  return card('data', 'recent', title, spanTabs(span) + summary + daily);
}

// 店名の下の札。条件は classic.html の renderStoreStatusBadges と同じ(直近180日の日が無い店には出さない。classic.html は30日)
// 5日以上あれば、そのあとに店全体の強さランク(直近180日の勝率)を付ける
function statusBadges(winRate, total, wins) {
  if (!total) return '';
  const badge = (kind, text) => `<span class="status-badge status-badge--${kind}">${text}</span>`;
  if (total < 5) return badge('few', 'データ少なめ');
  const status = winRate >= 60 ? badge('good', '好調') : winRate <= 30 ? badge('bad', '苦戦中') : '';
  return status + gradeBadge(strengthGrade(wins, total, 'store'), '店の強さ');
}

// 周年・特定日の強さランク(全回のプラスだった割合。3回未満は判定しない)
// 日数は差枚が取れた日だけ(カードの勝率・今日明日と同じ数え方。取れていない日を負けに数えない)
const entryGrade = (entry) => strengthGrade(entry.recs.filter((r) => value(r) > 0).length, entry.recs.filter((r) => value(r) !== null).length);

// 県の店の直近180日を日数で重みをつけて合算する
// storeRate は直近180日の表と同じ、自店の日別から出した勝率
function prefCard(pref, slug, stores, ranking, storeRate, recent) {
  const inPref = new Set(stores.map((s) => s.slug));
  const rows = ranking.filter((r) => inPref.has(r.slug));
  const sum = (key) => rows.reduce((s, r) => s + (Number.isFinite(Number(r[key])) ? Number(r[key]) : 0), 0); // 文字列の数や NaN で「05」「NaN」にならないように
  const total = sum('total_days');
  const self = rows.find((r) => r.slug === slug);
  // 直近180日の日が無い店には比較を出さない
  if (!total || storeRate == null) return '';
  const name = pref.replace(/[都府県]$/, '');
  // 比較は有料。未課金はカード全体を黄色枠にし、本物の数字は画面に出さない(ダミーだけ)
  if (!member) {
    const dummy = [['勝率', locked('██%', '', ''), locked('██%', '', ''), locked('±██', 'pt', '')], ['平均差枚', lockedMai(), lockedMai(), lockedMai()]];
    return card('data', 'pref-compare', `⚖️ ${escapeHtml(name)}平均との比較`,
      paywallBox(`${table(['', 'この店', `${escapeHtml(name)}平均`, '差'], dummy)}<p class="data-note">${escapeHtml(name)}平均との比較を見る</p>`));
  }
  const prefRate = Math.round((sum('win_days') / total) * 100);
  const d = storeRate - prefRate;
  const cls = d >= 0 ? 'plus' : 'minus';
  const rate = ['勝率', `<b class="${cls}">${storeRate}%</b><small>(${recent.filter((r) => value(r) > 0).length}勝/${recent.length}日)</small>`, `${prefRate}%<small>(${sum('win_days')}勝/${total}日)</small>`, `<span class="${cls}">${d === 0 ? '±' : d > 0 ? '+' : ''}${d === 0 ? 0 : d}pt</span>`]; // 差が0のとき「+0pt」でなく「±0pt」(ptText・±0枚と同じ)
  // 県平均は値のある日の数で重みをつける。自店は値がそろっているときだけ
  // 分母も平均差枚が数の店だけで数える(分子と同じ数え方。平均の無い店の日数で薄めない)
  const avgRows = rows.filter((r) => r.avg_diff != null && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff)));
  const weight = (r) => (Number.isFinite(Number(r.sample_count)) ? Number(r.sample_count) : 0);
  const samples = avgRows.reduce((s, r) => s + weight(r), 0);
  const prefAvg = samples ? round1(avgRows.reduce((s, r) => s + Number(r.avg_diff) * weight(r), 0) / samples) : null;
  // 自店も県平均と同じ店別集計表の店別の平均差枚から出す(日別の欠けに左右されず、県平均と同じ基準でそろう)
  const selfAvg = self && self.sample_count && self.avg_diff != null && self.avg_diff !== '' && Number.isFinite(Number(self.avg_diff)) ? round1(Number(self.avg_diff)) : null; // 平均が無いのに「+0枚」と出さない
  // 平均以上は緑、未満は赤(勝率の行と同じ。自店の数字の色は県平均との大小で決める)
  const ad = selfAvg == null || prefAvg == null ? null : round1(selfAvg - prefAvg);
  const acls = ad == null ? '' : ad >= 0 ? 'plus' : 'minus';
  const avg = ['平均差枚',
    selfAvg == null ? '該当なし' : `<b class="${acls}">${signedMai(selfAvg)}</b>`, prefAvg == null ? '該当なし' : signedMai(prefAvg),
    ad == null ? '該当なし' : `<span class="${acls}">${signedMai(ad)}</span>`];
  return card('data', 'pref-compare',`⚖️ ${escapeHtml(name)}平均との比較`,
    `${table(['', 'この店', `${escapeHtml(name)}平均`, '差'], [rate, avg])}
     <p class="data-note">${escapeHtml(name)}平均 ${rows.length}店${total}日分 / この店 ${recent.length}日分</p>`); // 仕様書 A-7: 日数は実際の日数を書く
}

// 周年日・特定日1つ分。recs は新しい順
function patternCard(entry, count) {
  const { label, recs, anniv, id } = entry;
  const unit = anniv ? '年' : '回'; // 周年は日付でなく年数(ユーザー決定)
  const free = anniv ? 1 : 3;
  const shown = recs.slice(0, count);
  const freeRecs = recs.slice(0, free);
  // 勝率の日数は、差枚が取れた日だけ(店の成績・今日明日のカードと同じ数え方。取れていない日を負けに数えない)
  const row = (list) => ({ name: `${list.length}${unit}平均`, sub: `プラス日 ${plusAvg(list)}`,
    lines: [rateLine(list.filter((r) => value(r) > 0).length, list.filter((r) => value(r) !== null).length), avgLine(list)] });
  const summaryRows = [row(freeRecs)];
  // 記録が少なく2行が同じ範囲(例: 直近2回と直近2回)になるときは、同じ行を2つ並べない
  if (shown.length !== freeRecs.length) summaryRows.push(row(shown));
  const summary = statBars(summaryRows);
  const thisYear = new Date().getFullYear();
  const list = shown.map((r) => {
    const date = toDate(r.date);
    const ago = thisYear - date.getFullYear();
    if (Number.isNaN(date.getTime())) return `<li><span>該当なし</span> ${dayValue(r)}</li>`; // 日付が読めないとき「NaN/NaN」「NaN年前」にしない
    const when = !anniv ? `${date.getMonth() + 1}/${date.getDate()}` : ago <= 0 ? '今年' : ago === 1 ? '前年' : `${ago}年前`;
    return `<li><span>${when}</span> ${dayValue(r)}</li>`;
  }).join('');
  const select = `<select class="count-select" data-id="${id}" aria-label="${escapeHtml(label)}の回数">${COUNT_OPTIONS
    .map((n) => `<option value="${n}"${n === count ? ' selected' : ''}>${n}${unit}分</option>`).join('')}</select>`;
  const compare = `<button type="button" class="more-button" data-compare="${id}">${anniv
    ? '周年日が近い店と比較する' : `他の同じ${escapeHtml(label)}の店と比較する`}</button><div class="compare-panel"></div>`;
  return card(anniv ? 'anniv' : 'event', `pattern-${id}`,
    `${anniv ? '🎉' : '📌'} ${escapeHtml(label)} ${gradeBadge(entryGrade(entry))}${realBadge(entry.real)} ${select}`,
    `${summary}<ul class="day-chips">${list}</ul>${compare}`);
}

// 周年日を先頭に、特定日は差枚の平均が高い順(classic.html と同じ並び)
function patternEntries(store, days, annivValues) {
  const byDate = new Map(annivValues.map((r) => [r.date, r]));
  const all = days.map((r) => byDate.get(r.date) || r);
  const score = (e) => {
    const values = e.recs.map(value).filter((v) => v != null);
    return values.length ? average(values) : -Infinity;
  };
  const entries = eventPatterns(store)
    .map((p) => ({ label: p, recs: all.filter((r) => matchingPatterns(p, toDate(r.date)).length) }))
    .filter((e) => e.recs.length)
    .sort((a, b) => (score(a) === score(b) ? 0 : score(b) - score(a))); // 値なし同士(-Infinity - -Infinity)が NaN にならない
  if (store.anniversary_date) {
    const [m, d] = store.anniversary_date.split('-').map(Number);
    const recs = all.filter((r) => String(r.date ?? '').slice(5) === store.anniversary_date); // 日付の欠けた行で落ちない
    if (recs.length) entries.unshift({ label: '周年日の履歴', recs, anniv: true }); // 周年カードに月日は書かない(ユーザー決定。NaN/NaN も出ない)
  }
  return entries.map((e, id) => ({ ...e, id }));
}

// 県の店別180日集計(表 store_stats_180)。従来の集計関数と同じ7列。県の店は数百なので1000行ずつ最後まで読む
async function readStats(pref) {
  const rows = [];
  for (;;) {
    const params = new URLSearchParams({
      select: 'slug,sample_count,total_days,win_days,win_rate,avg_diff,avg_diff_positive',
      pref: `eq.${pref}`, order: 'slug', limit: 1000, offset: rows.length,
    });
    const res = await fetch(`${SUPABASE_URL}/rest/v1/store_stats_180?${params}`, { headers: { apikey: SUPABASE_KEY } });
    if (!res.ok) throw new Error(`store_stats_180: ${res.status}`);
    const part = await res.json();
    rows.push(...part);
    if (part.length < 1000) return rows;
  }
}

// 近くの店は読めなくてもほかの表に影響しないので、失敗したら枠を出さない
async function showNearby(box, slug, numbers) {
  try {
    box.insertAdjacentHTML('beforeend', nearbyCard(slug, await fetchLocatedStores(), numbers));
  } catch (error) {
    console.error(error);
  }
}

// ボタンの下の枠に中身を出す。もう一度押すと閉じる
async function togglePanel(button, build) {
  const panel = button.nextElementSibling;
  if (panel.dataset.open === '1') {
    panel.dataset.open = '0';
    panel.innerHTML = '';
    return;
  }
  panel.dataset.open = '1';
  panel.innerHTML = '<p class="state">読み込み中…</p>';
  try {
    const html = await build();
    if (panel.dataset.open === '1') panel.innerHTML = html;
  } catch (error) {
    console.error(error);
    panel.dataset.open = '0';
    panel.innerHTML = '<p class="state">読み込めませんでした。もう一度押してください</p>';
  }
}

// 閉店・屋号変更の店は、店名の横に印を出す(closed_stores.json。過去のデータの表示は変えない)
async function showClosedMark(slug) {
  try {
    const response = await fetch(new URL('../../closed_stores.json', import.meta.url));
    const info = response.ok ? (await response.json())[slug] : null;
    const title = app.querySelector('.page-title');
    if (!info || !title || title.querySelector('.closed-mark')) return;
    const mark = document.createElement('span');
    mark.className = 'closed-mark';
    mark.textContent = info['状態'] === '閉店' ? '閉店' : '屋号変更';
    mark.title = [info['日付'], info['状態']].filter(Boolean).join(' ') + (info['出典'] ? `(出典: ${info['出典']})` : ''); // 項目が欠けても「undefined」を出さない
    mark.style.cssText = 'display:inline-block;margin-left:.5em;padding:.1em .6em;border-radius:4px;background:#6b7280;color:#fff;font-size:.6em;font-weight:bold;vertical-align:middle;white-space:nowrap';
    title.append(mark);
  } catch (error) {
    console.error(error);
  }
}

// 営業時間とGoogleマップ。business_hours 列が本番に無い間は取得が失敗するので、営業時間だけ別に読む(取れない店は営業時間を出さない)
const SUPABASE_URL = 'https://batrdqucpbscmtbmkavr.supabase.co';
const SUPABASE_KEY = 'sb_publishable_KclTRMvrCrk4dPfDPemYrw_wETpRi2n';
const HOURS_COLUMN = false; // 本番の stores に business_hours 列を足したら true にする
async function readStore(slug, columns) {
  try {
    const params = new URLSearchParams({ select: columns, slug: `eq.${slug}` });
    const res = await fetch(`${SUPABASE_URL}/rest/v1/stores?${params}`, { headers: { apikey: SUPABASE_KEY } });
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) ? rows[0] || null : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// P-WORLDの「10:00 ～ 22:40」→「10:00～22:40」(classic.html と同じ整形)
function formatHours(raw) {
  if (!raw) return '';
  return String(raw).normalize('NFKC').replace(/\s*[~～〜]\s*/g, '～').replace(/\s+/g, ' ').trim();
}

async function showHoursCard(slug, store) {
  if (app.querySelector('.store-meta')) return;
  // business_hours 列は本番にまだ無い。聞くと毎回失敗(400)してエラーが残るので、列ができるまで聞かない(2026-12-20 サイト点検)
  const [hoursRow, place] = await Promise.all([HOURS_COLUMN ? readStore(slug, 'slug,business_hours') : null, readStore(slug, 'slug,ward,lat,lng')]);
  if (app.querySelector('.store-meta')) return;
  const hours = formatHours(hoursRow?.business_hours);
  // 地図リンクは生成元(build_v2.py)のHTMLにある1つだけ。ここでは作らず、見出し下の1行へ移す
  const addrRow = [...app.querySelectorAll('.info-table tr')].find((tr) => ['住所', '地域'].includes(tr.querySelector('th')?.textContent.trim()));
  const address = (addrRow?.querySelector('td')?.firstChild?.textContent || '').trim();
  const mapLink = addrRow?.querySelector('a.map-link');
  if (mapLink) { mapLink.className = 'store-link'; mapLink.textContent = 'Googleマップ'; }
  addrRow?.remove();
  const link = mapLink ? mapLink.outerHTML : '';
  const parts = [hours && `<span>${escapeHtml(hours)}</span>`, address && `<span>${escapeHtml(address)}</span>`, link].filter(Boolean);
  const meta = document.createElement('p');
  meta.className = 'store-meta';
  meta.innerHTML = parts.join('<span class="store-meta__sep"> ｜ </span>');
  // T1945: 住所・マップは上に出さず、『店舗情報』トグルの中(データカードの本文の先頭)へ。本文ごとトグルへ移るのでここへ入れれば中に入る
  const body = app.querySelector('[data-card="data"] .card__body') || app.querySelector('.store-info > .card__body');
  if (body) body.prepend(meta);
  else (app.querySelector('.fav-button') || app.querySelector('.page-title')).after(meta);
}

// 公開DBに無い店: 日別の成績(新しい順)だけ。勝率・ランキング・県平均比較・複数日の分析は出さない(有料の鍵は今のまま)
function showLocalStore(box, store, rows) {
  const days = [...new Map(rows.map((r) => [r.date, r])).values()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  box.innerHTML = days.length
    ? card('data', 'recent', '📊 日別の成績', `<h3 class="data-sub">日別(新しい順・直近${Math.min(days.length, LIST_ROWS)}日分)</h3>${table(['日付', '平均差枚'],
      days.slice(0, LIST_ROWS).map((r) => [dayLabel(toDate(r.date)), dayValue(r)]))}`)
    : '<p class="state">データなし(この店のデータがありません)</p>';
  recordVisit(Number(location.pathname.match(/\/s\/(\d+)\//)?.[1]), store);
}

async function load(box) {
  box.innerHTML = '<p class="state">出玉データを読み込み中…</p>';
  const number = Number(location.pathname.match(/\/s\/(\d+)\//)?.[1]);
  const numbers = await fetchStoreNumbers();
  const slug = Object.keys(numbers).find((s) => numbers[s] === number);
  const store = slug && (await fetchStore(slug));
  if (!store && slug) {
    // 公開DBに無い店(全国版の控えだけにある店)は、日別の成績だけ出す
    const local = (await localStoresBySlugs([slug]).catch(() => []))[0];
    if (local) {
      showLocalStore(box, local, (await copyDays([slug]).catch(() => null)) || []);
      return;
    }
  }
  if (!store) {
    box.innerHTML = '';
    return;
  }
  recordVisit(number, store);
  // 上部の県セレクタを、この店の県に合わせる(前回選んだ県のままだと、神奈川の店で「東京都」と出る)
  const prefSelect = document.getElementById('pref');
  if (store.pref && prefSelect && prefSelect.value !== store.pref && [...prefSelect.options].some((o) => o.value === store.pref)) {
    prefSelect.value = store.pref;
    try { localStorage.setItem('pref', store.pref); } catch { /* 保存できない環境では覚えないだけ */ }
  }
  // 再読み込みで2つ付かないようにする
  if (!app.querySelector('.fav-button')) app.querySelector('.page-title').after(favoriteButton(slug, '../../my/'));
  showClosedMark(slug);
  showHoursCard(slug, store).catch((error) => console.error(error));
  // 県の直近180日の集計。県平均と他店との比較で使う。失敗したら次に読み直す
  let rankingRequest;
  const loadRanking = () => {
    // 毎日作り直す店別の表 store_stats_180 を読むだけ(県全体の集計はしない)。同じ値の店は classic.html と同じ順(店の順)
    rankingRequest ||= readStats(store.pref)
      .then((rows) => rows.sort((a, b) => (Number(b.avg_diff) || 0) - (Number(a.avg_diff) || 0))) // 平均が無い店で並べ替えが NaN にならない
      .catch((error) => {
      rankingRequest = null;
      throw error;
    });
    return rankingRequest;
  };
  // 県比較は遅れて届くので、待たずに先に描く。読み込みを始めるのはここ(基本表示の取得と並べて走らせる)
  const rankingLoading = store.pref ? loadRanking().catch(() => []) : Promise.resolve([]);
  // 基本表示(要約・日別・傾向)に要る分だけ待つ。台番・特定日・機種などの取得は並べて走らせ、届いたら差し込む
  const startLate = () => Promise.all([
    fetchKishuTop(number), null /* kishu_month は中身が空で全店 404 になる・月間累計タブは出さない(T294)ので読まない */, fetchKishuRate(number), fetchAnnivCount(number), fetchMemberKishu(number),
    fetchHiddenCount(number), fetchMemberHidden(number), fetchChangeCount(number), fetchMemberChange(number),
    fetchMemberReal(number), fetchEvidenceCount(number), fetchMemberEvidence(number), fetchDentCount(number), fetchMemberDent(number),
    fetchNewMachineCount(number), fetchMemberNewMachine(number), fetchAvoidCount(number), fetchMemberAvoid(number),
    fetchAnnivAroundCount(number), fetchMemberAnnivAround(number), fetchMemberAnniv(number), fetchMemberTailMatrix(number),
  ]);
  const lateLoading = startLate();
  lateLoading.catch(() => {}); // 失敗は下で受ける(未処理の失敗にしない)
  const [days, annivValues, stores, report, dist, realIndex] = await Promise.all([
    fetchDaysWithHistory(slug),
    store.anniversary_date ? Promise.resolve().then(() => fetchAnniversaryValues(slug)).catch((error) => { console.error(error); return []; }) : [], // T3161: 取得先が404でも店ページを止めない
    store.pref ? fetchStores(store.pref) : [],
    Promise.resolve().then(() => fetchReport(number)).catch((error) => { console.error(error); return null; }),
    Promise.resolve().then(() => fetchDist(number)).catch((error) => { console.error(error); return null; }),
    Promise.resolve().then(() => fetchRealIndex()).catch((error) => { console.error(error); return {}; }),
  ]);
  let kishuTop, kishuMonth, kishuRate, annivCount, full, hiddenCount, hiddenFull, changeCount, changeFull, realFull, evidenceCount, evidenceFull, dentCount, dentFull, newCount, newFull, avoidCount, avoidFull, aroundCount, aroundFull, annivFull, tailFull;
  const real = realIndex[number];
  if (!days.length) {
    // データが無い店も、周年日・特定日と店舗情報のカードは店名の直下(メッセージより上)に置く
    // (以前は box を末尾へ動かしていたため、カードより下に回って「要約の直後」の並びが崩れた)
    const cardsHere = [...app.querySelectorAll(':scope > .card[data-card]')];
    for (const c of cardsHere) {
      try { box.before(c); } catch (error) { console.error(error); }
    }
    box.innerHTML = '<p class="state">データなし(この店のデータがありません)</p>';
    await showNearby(box, slug, numbers);
    return;
  }
  const recent = days.filter((r) => r.date >= sinceOf(RECENT_DAYS) && value(r) !== null); // 差枚が取れていない日は負けに数えない(傾向タブと同じ数え方)
  const wins = recent.filter((r) => value(r) > 0).length;
  const storeRate = recent.length ? Math.round((wins / recent.length) * 100) : null;
  const badges = statusBadges(storeRate, recent.length, wins);
  // T1945: 店の強さ(ランク)は店名の横。別の行にしない
  if (badges) app.querySelector('.page-title').insertAdjacentHTML('beforeend', ` <span class="status-badges status-badges--inline">${badges}</span>`);
  const entries = patternEntries(store, days, annivValues);
  for (const e of entries) if (!e.anniv) e.real = real?.p?.[e.label]; // p が無い行でも落ちない
  let weeksBack = 0;
  let kishuCond;
  let kishuPeriod;
  let rateMachine = 0;
  let totalPeriod = 'all'; // 仕様書 2026-12-15: 機種タブは左端「総合」(全期間・実際にある日数)が初期。台番号タブと同じ
  let ratePeriod;

  // 店舗情報と周年日のカード(ページに書いてある分)は、要約(タイル)と小タブの直後(タブ中身の上)へ移す
  const infoCards = [...app.querySelectorAll(':scope > .card[data-card]')];
  // まとめの期間(基本180日)。タブで切り替えると、要約・まとめ・数字・成績の4か所を作り直す
  // T1797: ページ全体(日別データ・各一覧)の期間は全期間が初期。上の4カードだけ別の期間(初期90日)を持つ
  let span = 'all';
  let tileSpan = 180; // T1945: 上の4カードの初期は180日
  const spanBest = () => bestCounts(report, tileSpan);
  const tiles = () => {
    const inSpan = days.filter((r) => r.date >= sinceOf(tileSpan) && value(r) !== null);
    const spanWins = inSpan.filter((r) => value(r) > 0).length;
    return summaryTiles({
      store, winRate: inSpan.length ? Math.round((spanWins / inSpan.length) * 100) : null, wins: spanWins, total: inSpan.length,
      aims: bestAims(days, tileSpan), tails: spanBest().tails, tailDays: spanBest().days, span: tileSpan,
      // 次の狙い目のランク。周年は「周年」、特定日は表記(7のつく日など)で引く
      grades: Object.fromEntries(entries.map((e) => [e.anniv ? '周年' : e.label, entryGrade(e)])),
    });
  };
  box.innerHTML = tiles() + '<div class="info-grid"></div>' + tabBar() + panels({
    daily: historyCard(store, days[0].date, span),
    // 周年×機種・末尾の枠は、周年日の履歴のすぐ下(履歴が無い店は先頭の次)
    aim: '<p class="state">読み込み中…</p>',
    kishu: '<p class="state">読み込み中…</p>',
    daiban: '<p class="state">読み込み中…</p>',
    trend: cutTabs([
      ['calendar', 'カレンダー', calendarCard(days, weeksBack)],
      ['daily', '成績', recentCard(days, span)],
      ['dates', '日付・<span>曜日</span>', trendCard(days)],
      ['dist', '分布', distCard(dist) + scatterCard(days)],
      // 県平均との比較は後から差し込む(下の rankingLoading)
      ['compare', '比較', '<div id="pref-compare-host"></div>' + (recent.length ? compareCard() : '')],
    ], 'trend-cuts'),
  });
  // 店舗情報・周年日・特定日のカードは、tiles() の直後の info-grid(タブより上)へ入れる
  // 店舗情報(アクセス・台数・朝の入場)は閉じた状態で info-grid の直後(タブの上)へ。住所と地図は見出し下に移すので表から外れる(showHoursCard)
  // 2026-12-17 店ページ上部配置: 移す処理は box.innerHTML の直後(同期)に行い、1枚の失敗で残りが下に残らないよう
  // カードごとに try で囲む。info-grid が無い・カードが無い場合も落とさない(周年日・特定日と店舗情報は要約の直後・タブ中身より上)
  const grid = box.querySelector('.info-grid');
  const dataCard = infoCards.find((c) => c.dataset.card === 'data');
  for (const c of infoCards.filter((x) => x !== dataCard)) {
    try { if (grid && !grid.contains(c)) grid.append(c); } catch (error) { console.error(error); }
  }
  try {
    const dataBody = dataCard?.querySelector('.card__body');
    if (grid && dataCard && dataBody) {
      const details = document.createElement('details');
      details.className = 'card store-info';
      details.innerHTML = '<summary class="store-info__summary">🏪 店舗情報</summary>';
      details.append(dataBody);
      dataCard.remove();
      grid.after(details);
    }
  } catch (error) { console.error(error); }
  try {
    const annivBody = infoCards.find((c) => c.dataset.card === 'anniv')?.querySelector('.card__body');
    // T2065 ページに周年日の行がある店は、その1行だけにする(「不明」は「登録なし」に直し、登録なし行は足さない)
    const staticRow = [...(annivBody?.querySelectorAll('tr') || [])].find((tr) => tr.querySelector('th')?.textContent.trim() === '周年日');
    const staticCell = staticRow?.querySelector('td');
    if (staticCell && staticCell.textContent.trim() === '不明') staticCell.textContent = '登録なし';
    // 周年日の値の後ろの( )・（ ）の説明文は取り除く(日付の値は残す)
    if (staticCell && /[(（][^)）]*[)）]/.test(staticCell.textContent)) staticCell.textContent = staticCell.textContent.replace(/\s*[(（][^)）]*[)）]/g, '').trim();
    annivBody?.insertAdjacentHTML('beforeend', annivSummary({ entries, hasRow: !!staticRow }));
  } catch (error) { console.error(error); }
  // 後から届く分(狙い目・機種・台番)を差し込む。失敗してもほかのタブはそのまま
  // 読み込み失敗の枠: 文と「再試行」ボタン。押すとその枠の読み込みだけをもう一度行う
  const showRetry = (el, retry) => {
    if (!el) return;
    el.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" data-retry>再試行</button>';
    el.querySelector('[data-retry]').onclick = (event) => {
      event.stopPropagation();
      el.innerHTML = '<p class="state">読み込み中…</p>';
      retry();
    };
  };
  const showLate = (loading) => loading.then((late) => {
    [kishuTop, kishuMonth, kishuRate, annivCount, full, hiddenCount, hiddenFull, changeCount, changeFull, realFull, evidenceCount, evidenceFull, dentCount, dentFull, newCount, newFull, avoidCount, avoidFull, aroundCount, aroundFull, annivFull, tailFull] = late;
    const fill = (key, html) => { const el = box.querySelector(`[data-panel="${key}"]`); if (el) el.innerHTML = html; };
    fill('aim', cutTabs([
      ['year', '曜日・<span>Nのつく日</span>', yearCard(days, span)],
      ['anniv', '周年日', entries.filter((e) => e.anniv).map((e) => patternCard(e, 6)).join('') + (member ? (annivDays(annivFull) ? annivCard(annivDays(annivFull)) : '') : lockedAnnivCard(annivCount))
        + (member ? annivAroundCard(aroundFull) : lockedAnnivAroundCard(aroundCount))],
      ['event', '特定日', entries.filter((e) => !e.anniv).map((e) => patternCard(e, 12)).join('')
        + (member ? realCard(realFull) : lockedRealCard(real))
        + (member ? hiddenCard(hiddenFull) : lockedHiddenCard(hiddenCount))
        + (member ? changeCard(changeFull) : lockedChangeCard(changeCount))
        + (member ? avoidCard(avoidFull) : lockedAvoidCard(avoidCount))],
      ['evidence', '熱い日<span>根拠</span>', member ? evidenceCard(evidenceFull, store) : lockedEvidenceCard(evidenceCount, store)],
    ]));
    fill('kishu', cutTabs([
      ['ktotal', '総合', kishuTotalCard(kishuRate, totalPeriod, full, kishuTop)],
      ['kdays', '日付<span>末尾</span>', kishuDayCard(kishuTop, undefined, undefined, full)],
      // 仕様書 B(T294): 「30日」が月間累計にあたるため、月間累計のタブは出さない(kishuMonthCard は他で使えるよう残す)
      ['krate', '一覧',kishuRateCard(kishuRate, undefined, undefined, full)],
      ['kbest', '優秀<span>回数</span>', machineCard(report, eventPatterns(store).join('、'))],
      ['knew', '新台', member ? newMachineCard(newFull) : lockedNewMachineCard(newCount)],
    ]));
    fill('daiban', cutTabs([
      ['tails', '末尾', tailCard(report, eventPatterns(store).join('、'))],
      ['units', '台ごと<span>(総合)</span>', '<div id="unit-totals-host"><p class="state">読み込み中…</p></div>'],
      ['matrix', '末尾×<span>日付末尾</span>', '<div id="tail-matrix-host"><p class="state">読み込み中…</p></div>'],
      ['dent', '凹み台', member ? dentCard(dentFull) : lockedDentCard(dentCount)],
    ]));
    const runUnits = () => {
      const unitHost = box.querySelector('#unit-totals-host');
      loadUnitTotals(unitHost, slug, days, eventPatterns(store).join('、'), tailDays(tailFull)).catch((error) => { // 台番ファイルの読み込み失敗で「読み込み中…」のまま固まらない・未処理の失敗にしない
        console.error(error);
        showRetry(unitHost, runUnits);
        const mh = document.getElementById('tail-matrix-host');
        if (mh && mh.querySelector('.state')) showRetry(mh, runUnits);
      });
    };
    runUnits();
  }).catch((error) => {
    console.error(error);
    const retryLate = () => showLate(startLate());
    for (const key of ['aim', 'kishu', 'daiban']) {
      showRetry(box.querySelector(`[data-panel="${key}"]`), retryLate);
    }
  });
  showLate(lateLoading);
  rankingLoading.then((ranking) => {
    const host = box.querySelector('#pref-compare-host');
    if (host) host.innerHTML = prefCard(store.pref || '', slug, stores, ranking, storeRate, recent);
  });
  bindHistory(box.querySelector('#history'), days, number, report, span);

  const compareRecent = async (sort) => recentCompareHtml(await loadRanking(), stores, numbers, slug, sort);
  // 機種の総合と一覧(日付の絞り込みは2枚で共通)を描き直す
  const drawRate = () => {
    for (const [id, html] of [['#kishu-total', () => kishuTotalCard(kishuRate, totalPeriod, full, kishuTop)], ['#kishu-rate', () => kishuRateCard(kishuRate, rateMachine, ratePeriod, full)]]) {
      const old = box.querySelector(id);
      if (old) old.outerHTML = html();
    }
  };
  box.onclick = async (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const { tab, weeks, compare, sort, period, dist: distPeriod, kishuCond: cond, kishuPeriod: kSpan } = button.dataset;
    const { totalPeriod: totalSpan } = button.dataset;
    const { rateMachine: machine, ratePeriod: rateSpan, cut, span: pickedSpan, tileSpan: pickedTile } = button.dataset;
    if (pickedTile) {
      tileSpan = toSpan(pickedTile);
      box.querySelector('.summary-tiles').outerHTML = tiles();
    } else if (pickedSpan) {
      span = toSpan(pickedSpan);
      for (const [id, html] of [['#year', yearCard(days, span)], ['#recent', recentCard(days, span)]]) {
        const old = box.querySelector(id);
        if (old && html) old.outerHTML = html;
      }
    } else if (tab) {
      selectTab(box, tab);
      // 「特定日×末尾で分析」: 台番号タブの台番号の末尾×日付末尾を開く
      const openCut = button.dataset.openCut && box.querySelector(`[data-panel="${tab}"] [data-cut="${button.dataset.openCut}"]`);
      if (openCut) { selectCut(openCut); openCut.closest('[data-panel]').scrollIntoView({ block: 'start' }); }
    } else if (cut) {
      selectCut(button);
    } else if (totalSpan) {
      totalPeriod = toPeriod(totalSpan);
      clearRateRange(); // 期間のボタンを押したら、日付の範囲は外す
      drawRate();
    } else if (machine || rateSpan) {
      rateMachine = machine ? Number(machine) : rateMachine;
      ratePeriod = rateSpan ? toPeriod(rateSpan) : ratePeriod;
      if (rateSpan) clearRateRange();
      drawRate();
    } else if (cond || kSpan) {
      kishuCond = cond || kishuCond;
      kishuPeriod = kSpan ? toPeriod(kSpan) : kishuPeriod;
      box.querySelector('#kishu-days').outerHTML = kishuDayCard(kishuTop, kishuCond, kishuPeriod, full);
    } else if (period) {
      box.querySelector('#trend-dates').outerHTML = trendCard(days, toPeriod(period));
    } else if (distPeriod) {
      box.querySelector('#diff-dist').outerHTML = distCard(dist, toPeriod(distPeriod));
    } else if (weeks) {
      weeksBack = Math.max(0, weeksBack + Number(weeks));
      box.querySelector('#five-weeks').outerHTML = calendarCard(days, weeksBack);
    } else if (compare === 'recent') {
      await togglePanel(button, () => compareRecent('win'));
    } else if (compare) {
      await togglePanel(button, () => patternCompareHtml(store, stores, entries[Number(compare)], numbers));
    } else if (sort) {
      // 並べ替えが出ている時点で集計は読み込み済み
      button.closest('.compare-panel').innerHTML = await compareRecent(sort);
    }
  };
  box.oninput = (event) => {
    if (!event.target.matches('.rate-filter')) return;
    const select = box.querySelector('.rate-select');
    select.innerHTML = rateOptions(JSON.parse(select.dataset.all), select.dataset.now, event.target.value);
  };
  box.onkeydown = (event) => {
    if (event.target.matches('.rate-filter') && event.key === 'Enter') event.target.blur();
  };
  box.onchange = (event) => {
    if (event.target.matches('.kishu-cond-select')) { // Nのつく日のプルダウン(T1027)
      kishuCond = event.target.value;
      box.querySelector('#kishu-days').outerHTML = kishuDayCard(kishuTop, kishuCond, kishuPeriod, full);
      return;
    }
    if (event.target.closest('#kishu-total, #kishu-rate') && setRateCond(event.target)) { // 機種×日付(仕様書 B)
      drawRate();
      return;
    }
    if (event.target.matches('.rate-select')) {
      rateMachine = Number(event.target.value);
      box.querySelector('#kishu-rate').outerHTML = kishuRateCard(kishuRate, rateMachine, ratePeriod, full);
      return;
    }
    const select = event.target.closest('.count-select');
    if (!select) return;
    const entry = entries[Number(select.dataset.id)];
    box.querySelector(`#pattern-${entry.id}`).outerHTML = patternCard(entry, Number(select.value));
  };
  await showNearby(box, slug, numbers);
}

// 台番別の累計(無料・ログイン不要)。直近30日分の台番ファイルを読んで mountUnitTotals で描く
async function loadUnitTotals(host, slug, days, eventDays = '', tailFull = null) {
  if (!host) return;
  // 静的ファイル(1回の読み込み)を先に使い、無い店だけ従来どおり日ごとの台番号ファイルを読む
  let byDate = await fetchUnitsTotal(Number(location.pathname.match(/\/s\/(\d+)\//)?.[1]));
  if (!byDate) {
    const dates = days.slice(0, 30).map((r) => r.date);
    const units = await Promise.all(dates.map((d) => fetchDayUnits(slug, d)));
    byDate = {};
    dates.forEach((d, i) => { if (units[i]?.length) byDate[d] = { units: units[i] }; });
  }
  if (!Object.keys(byDate).length) {
    host.innerHTML = '<p class="state">台番ごとのデータなし</p>';
    const mh = document.getElementById('tail-matrix-host');
    if (mh) {
      if (member && tailFull) mountTailMatrix(mh, tailFull, undefined, eventDays); // 会員の集計済みファイルがあれば、台番号ファイルが無くても出す
      else mh.innerHTML = '<p class="state">台番ごとのデータなし</p>';
    }
    return;
  }
  // 決定: 台番号の末尾×日付末尾は有料(未課金には鍵カード)。無料の見本は台番別の累計だけ
  const matrixHost = document.getElementById('tail-matrix-host');
  if (matrixHost) {
    // 会員は全日数の集計済みファイル(あれば)。無ければ直近30日の台番号ファイルから数える
    if (member) mountTailMatrix(matrixHost, tailFull || byDate, undefined, eventDays);
    else matrixHost.innerHTML = lockedTailMatrixCard();
  }
  // 日別ページの機種名から来たとき(?m=機種名)は、台番の詳細をその機種に絞って開く
  const machine = new URLSearchParams(location.search).get('m') || '';
  mountUnitTotals(host, byDate, { machine, eventDays });
  if (machine) {
    const root = host.closest('#store-data') || document;
    selectTab(root, 'daiban');
    const cut = root.querySelector('[data-panel="daiban"] [data-cut="units"]');
    if (cut) selectCut(cut);
    host.scrollIntoView({ block: 'start' });
  }
}

const box = document.createElement('div');
box.id = 'store-data';
// 店名のすぐ下に入れる
const app = document.getElementById('app');
app.querySelector('.page-title').after(box);

async function start() {
  try {
    await load(box);
  } catch (error) {
    console.error(error);
    box.innerHTML = '<p class="state">出玉データを読み込めませんでした</p><button type="button" class="more-button" id="retry">もう一度読み込む</button>';
    box.querySelector('#retry').addEventListener('click', start);
  }
}
start();
