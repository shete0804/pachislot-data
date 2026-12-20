// アノスロ型の店カード・順位札・もっと見る
import { NO_DATA, annivNote, condLabel, escapeHtml, gradeBadge, loadOpenDates, openYearOf, realTag, signedMai, slashDate } from './format.js';
import { strengthGrade } from './rank.js';

loadOpenDates(); // 周年の店の「年数が少ない理由」に使うオープン年(読めなくてもカードは出る)

// 周年カードの下の1行。理由の文は format.js の annivNote 1つで作る(周年検索・今日明日・日ページ共通)
function annivNoteHtml(card) {
  if (card.kind !== 'anniv' || card.size === 'small') return '';
  const recs = (card.recent || []).filter((r) => r && r.date);
  const years = recs.map((r) => Number(String(r.date).slice(0, 4))).filter(Number.isFinite);
  const number = /\/s\/(\d+)\//.exec(String(card.href || ''))?.[1];
  const text = annivNote({ years: recs.length, firstYear: years.length ? Math.min(...years) : null, openYear: number ? openYearOf(number) : null });
  return text ? `<div class="card__recent" data-anniv-note="1"><small class="recent-sample">${escapeHtml(text)}</small></div>` : '';
}

// 店ページの店舗情報「データ年数」(build_v2.py が年数・最初の年・オープン年を data 属性で渡す)。同じ annivNote で文を入れる
function fillStoreNotes() {
  document.querySelectorAll('[data-anniv-years]').forEach((el) => {
    const text = annivNote({ years: el.dataset.annivYears, firstYear: el.dataset.firstYear, openYear: el.dataset.openYear });
    el.textContent = text;
    if (!text) el.closest('tr')?.setAttribute('hidden', '');
  });
}
if (typeof document !== 'undefined') fillStoreNotes();

export const rankBadge = (text) => `<span class="pill pill--rank">🏆 ${escapeHtml(text)}</span>`;

// 差枚の大きな数字。値が無い日は「該当なし」(仕様書 A-3。大きい字だと375pxで窮屈なので小さめ)。マイナスの日は実差枚の札を付ける
export const diffNumberHtml = (avgDiff) => (avgDiff == null || avgDiff === '' || !Number.isFinite(Number(avgDiff)) ? '<span class="big-num" style="font-size:16px">該当なし</span>'
  : `<span class="big-num ${Number(avgDiff) >= 0 ? 'plus' : 'minus'}">${signedMai(avgDiff)}</span>${realTag(avgDiff)}`);

// 周年・特定日の強さランク。直近の記録(recent)のプラスだった割合で決め、3回未満は判定しない
// 周年・特定日の強さ(2026-12-10): 3つの観点で点をつけ、合計(0〜100点)で S〜D を決める。3回未満は判定しない
//   勝率点 0〜50: プラスだった割合 × 50
//   差枚点 0〜30: 数字のある記録の平均差枚 ÷ 400枚 × 30(0〜30点の範囲。マイナスは0点)
//   件数点 0〜20: 記録の件数(6回で満点) × 20
// 区切り: S 80点以上・A 65点以上・B 50点以上・C 35点以上・D それ未満。
// 差枚点の上限400枚・0枚は東京の実数で確認済み(2026-12-10): 周年級(プラス率70%以上・3年以上)9431組で S16%・A47%・B37%。上限200だとS46%に偏る
export const gradeScore = (recs) => {
  const list = recs || [];
  const n = list.length;
  if (n < 3) return null;
  const nums = list.map((r) => r.avg_diff).filter((v) => v != null && v !== '' && Number.isFinite(Number(v))); // NaN が混ざると点数が NaN になり必ず D になる
  if (!nums.length) return null; // 差枚が1日も取れていないのに「D」を付けない(判定しない)
  const wins = nums.filter((v) => Number(v) > 0).length;
  const mean = nums.length ? nums.reduce((a, b) => a + Number(b), 0) / nums.length : 0;
  const rate = nums.length ? wins / nums.length : 0; // 画面の勝率(periodText)と同じく、差枚が取れた日だけを分母にする
  const diff = Math.min(Math.max(mean / 400, 0), 1);
  const sample = Math.min(n, 6) / 6;
  return Math.round(rate * 50 + diff * 30 + sample * 20);
};
export const recentGrade = (recs) => {
  const score = gradeScore(recs);
  if (score == null) return '';
  return score >= 80 ? 'S' : score >= 65 ? 'A' : score >= 50 ? 'B' : score >= 35 ? 'C' : 'D';
};

// 記録の行はあるが差枚の値が空(マイナスの日で非公開・未反映)。「記録なし」の該当なしと分けて出す(T473)
const isBlank = (v) => v == null || v === '' || !Number.isFinite(Number(v));

// 前回1回分の数字
function lastNumberHtml(label, rec) {
  if (!rec) return `<div class="card__figure"><span class="pill">${escapeHtml(label)} 該当なし</span></div>`; // 語は「該当なし」にそろえる(仕様書 A-3)
  return `<div class="card__figure">${diffNumberHtml(rec.avg_diff)} <span class="pill pill--data">${escapeHtml(label)} ${slashDate(rec.date)}</span></div>`;
}

// 値が全部そろっているときだけの平均(欠けた日があると偏るので null)
// null だけでなく undefined・NaN など数値でない値も「平均が出せない」扱いにする
export function fullAverage(recs) {
  const values = recs.map((r) => r.avg_diff);
  // 他の所と同じく、数字の文字列("147.2")は数として扱う。null・空文字・NaN は平均を出さない
  if (!values.length || values.some((v) => v == null || v === '' || !Number.isFinite(Number(v)))) return null;
  return Math.round(values.reduce((s, v) => s + Number(v), 0) / values.length);
}
// 値が無い・数でない(NaN など)ときは色を付けず「該当なし」だけ
export const maiHtml = (v) => (v == null || v === '' || !Number.isFinite(Number(v))
  ? '該当なし' : `<span class="${Number(v) >= 0 ? 'plus' : 'minus'}">${signedMai(v)}</span>`);

// 平均差枚と勝率の文
export function periodText(recs) {
  if (!recs.length) return '該当なし';
  // 差枚が取れていない日は負けに数えない(日数にも入れない。店ページ・2店比較と同じ数え方)
  const valued = recs.filter((r) => r.avg_diff != null && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff)));
  const avg = fullAverage(valued); // 取れた日だけで平均(一部の日が空でも平均を消さない。並び替えの平均差枚順と同じ数え方)
  if (!valued.length) return avg == null ? '該当なし' : maiHtml(avg);
  const wins = valued.filter((r) => Number(r.avg_diff) > 0).length;
  const rate = `${Math.round((wins / valued.length) * 100)}%`;
  const rateHtml = `勝率 <b class="recent-num">${rate}</b><small class="recent-sample">(${wins}勝/${valued.length}日)</small>`;
  // 平均が出せない日は勝率だけ（「平均 該当なし」を勝率と並べない）
  if (avg == null) return rateHtml;
  return `平均差枚 <b class="recent-num">${maiHtml(avg)}</b> ／ ${rateHtml}`; // 「平均」だけでなく他の画面と同じ「平均差枚」の語にそろえる(T778)
}

// 直近の実績
// 並び順(右上の大きい数字)に使っていない値だけを下に出す。右上と同じ値は下に出さない(重複させない)
// key: 'avg'(平均差枚順) / 'recent'(前回の差枚順) / 'win'(勝率順)。3つの値は右上と下を合わせて全部そろう
// 値を棒で見せる小さなメーター(前回・平均は0を真ん中にした左右の棒、勝率は左から伸びる棒)。文字は数字と短い名前だけ
// 棒だけ(右上の大きい数字の下にも使う)。diff: 0を真ん中にした左右の棒(端は BAR_MAX 枚)、rate: 左端を0%にして伸びる棒
export const BAR_MAX = { day: 2000, avg: 1000 }; // 1日の差枚は大きく振れるので、平均の2倍を端にする
// 一覧のメーターの端: 出ている中で一番大きい数値(プラス・マイナスの大きい方)を100%にする。
// プラスだけで決めると、最高が+20枚の一覧で -166枚も +20枚も同じ満タンになる
export function barPeak(values) {
  const n = values.filter((v) => v != null && v !== '' && Number.isFinite(Number(v))).map((v) => Math.abs(Number(v)));
  return Math.max(1, ...n);
}
const halfWidth = (n, max) => (n === 0 ? 0 : Math.max((Math.min(Math.abs(n) / (Number(max) > 0 ? Number(max) : 1), 1) * 50), 2)).toFixed(1); // max が無い・0・NaN でも NaN% にしない // 0でない値は、短くても見える長さにする
export function barHtml(kind, v, max = BAR_MAX.day) {
  if (v == null || v === '' || !Number.isFinite(Number(v))) return '<span class="gauge__bar"></span>'; // 空文字は Number('')=0 で「0の棒」になるので値なし扱い
  const n = Number(v);
  if (kind === 'rate') return `<span class="gauge__bar gauge__bar--rate"><i class="gauge__fill gauge__fill--${n >= 50 ? 'up' : 'down'}" style="width:${Math.min(Math.max(n, 0), 100)}%"></i></span>`;
  return `<span class="gauge__bar"><i class="gauge__fill gauge__fill--${n >= 0 ? 'up' : 'down'}" style="width:${halfWidth(n, max)}%"></i></span>`;
}
const gaugeNum = (v) => `<b class="gauge__num ${Number(v) >= 0 ? 'plus' : 'minus'}">${signedMai(Math.round(Number(v)))}</b>`;
// 名前の横に、日付・回数などの補足を置く(縦を伸ばさない)
export const gaugeHead = (label, sub) => `<span class="gauge__head"><span class="gauge__label">${label}</span>${sub ? `<small class="gauge__sub">(${sub})</small>` : ''}</span>`;
export function gaugeDiff(label, v, sub, none = '該当なし', max = BAR_MAX.day) { // none: 記録の行が無いときは「該当なし」(行はあるが値が空のときだけ「該当なし」。daylist.js と同じ使い分け)
  if (isBlank(v) || !Number.isFinite(Number(v))) return `<div class="gauge">${gaugeHead(label, sub)}<b class="gauge__num gauge__num--none">${none}</b><span class="gauge__bar"></span></div>`;
  const n = Number(v);
  const w = halfWidth(n, max);
  return `<div class="gauge">${gaugeHead(label, sub)}${gaugeNum(n)}<span class="gauge__bar"><i class="gauge__fill gauge__fill--${n >= 0 ? 'up' : 'down'}" style="width:${w}%"></i></span></div>`;
}
export function gaugeRate(valued, wins, none = '該当なし', per = '日') {
  if (!valued || !(Number(valued) > 0) || isBlank(wins) || !Number.isFinite(Number(wins))) return `<div class="gauge">${gaugeHead('勝率', '')}<b class="gauge__num gauge__num--none">${none}</b><span class="gauge__bar"></span></div>`;
  const rate = Math.round((wins / valued) * 100);
  return `<div class="gauge">${gaugeHead('勝率', `${wins}勝/${valued}${per}`)}<b class="gauge__num ${rate >= 50 ? 'plus' : 'minus'}">${rate}%</b><span class="gauge__bar gauge__bar--rate"><i class="gauge__fill gauge__fill--${rate >= 50 ? 'up' : 'down'}" style="width:${rate}%"></i></span></div>`;
}

// 並び順(右上の大きい数字)に使っていない値だけを、メーターで下に出す。右上と同じ値は下に出さない(重複させない)
// key: 'avg'(平均差枚順) / 'recent'(前回の差枚順) / 'win'(勝率順)。3つの値は右上と下を合わせて全部そろう
// 前回の日付の見せ方。周年(unit='年')は月日を書かず年だけ(仕様: 周年カードに月日は書かない)。日付が読めない時は空
export const lastDateText = (last, unit, withYear = false) => {
  if (!last || !last.date) return '';
  const iso = String(last.date);
  if (unit === '年') return /^\d{4}-/.test(iso) ? `${iso.slice(0, 4)}年` : '';
  const s = slashDate(iso);
  if (s === NO_DATA) return '';
  return withYear ? s : s.replace(/^\d{4}\//, '');
};
function restHtml(recs, unit, last, key, max = BAR_MAX) {
  if (!recs.length && !last) return recentHtml(recs, unit);
  const valued = recs.filter((r) => !isBlank(r.avg_diff));
  const parts = [];
  if (key !== 'recent') parts.push(gaugeDiff('前回', last ? last.avg_diff : null, last ? lastDateText(last, unit) : '', '該当なし', max.day));
  if (key !== 'avg') parts.push(gaugeDiff('平均', fullAverage(valued), (valued.length || recs.length) ? `${valued.length || recs.length}${unit}` : '', '該当なし', max.avg));
  if (key !== 'win') parts.push(gaugeRate(valued.length, valued.filter((r) => Number(r.avg_diff) > 0).length, '該当なし')); // 勝率は「n%(n勝/n日)」(ユーザーの決まり。1回の記録は1日)
  return `<div class="card__gauges">${parts.join('')}</div>`;
}
function recentHtml(recs, unit, last) {
  // last を渡すと、いちばん上に「前回 +X枚」を足す(前回・平均・勝率の3つをカードの下にそろえて出す)
  const lastLine = last === undefined ? '' : `<div class="card__recent">前回 <b class="recent-num">${last && !isBlank(last.avg_diff) ? maiHtml(last.avg_diff) : '該当なし'}</b>${last && lastDateText(last, unit, true) ? `<small class="recent-sample">(${lastDateText(last, unit, true)})</small>` : ''}</div>`;
  return lastLine + recentBody(recs, unit);
}
function recentBody(recs, unit) {
  // 記録が1件も無い店は、空にせず理由を出す(この日と同じ条件の過去の日に、営業の記録が無い)
  if (!recs.length) return `<div class="card__recent card__recent--none">${unit === '年' ? '過去の周年日の記録なし' : '過去の同じ条件の日の記録なし'}</div>`;
  // 見出しの回数も、勝率の分母(差枚が取れた日)と同じ数え方にそろえる。1日も取れていなければ全件の数
  const valued = recs.filter((r) => r.avg_diff != null && r.avg_diff !== '' && Number.isFinite(Number(r.avg_diff))).length;
  // 記録の行はあるが差枚が1日も取れていない店(マイナスの日は非公開で空): 「該当なし」でなく、日数と理由を出す
  if (!valued) return `<div class="card__recent card__recent--none">直近${recs.length}${unit} 差枚 該当なし</div>`; // 「該当なし」を減らす(ユーザー指示)・分母に「日分」を付けると周年(年)で「3年…(3日分)」と単位が食い違う(T904)。 仕様書 2026-12-15「注釈・言い訳の文は入れない」: 日数だけ残す
  // 一部の日だけ空のときは、取れた日数との差を小さく添える
  const gap = recs.length - valued;
  return `<div class="card__recent">直近${valued}${unit} ${periodText(recs)}${gap > 0 ? `<small class="recent-sample">(${gap}${unit}は差枚なし)</small>` : ''}</div>`; // 6回ぶんの棒グラフは出さない(前回・平均・勝率の3つの数字で足りる)
}

// 札が出ない店(記録が3回より少ない・差枚の数字が0日)には「ランクなし」の札を出す。理由は title に書く
export function noGradeBadge(recs) {
  const list = recs || [];
  const reason = list.length < 3 ? `記録が${list.length}回のため` : '差枚の記録がないため';
  return `<span class="grade grade--none" title="${escapeHtml(reason)}">ランクなし</span>`;
}

// 店カードの地域名は、ここ1か所から出す(コンパクト・通常で共通)
const areaHtml = (card) => (card.area ? `<div class="card__area">${escapeHtml(card.area)}</div>` : '');
const nameHtml = (card) => `<div class="card__name">${card.name == null || card.name === '' ? '該当なし' : escapeHtml(card.name)}</div>`;

// card: { kind: 'anniv'|'event'|'data', title, chips[], name, area, rank, lastLabel, last, figure, recent, summary, href }
// href が無いカードは「タップで店の詳細」を出さない。summary(期間の集計の文)か recent(直近の記録)を下に出す。
// figure を渡すと、前回の数字の代わりにそれを出す。
export function storeCard(card) {
  const icon = { anniv: '🎉', event: '📅', data: '🏆' }[card.kind];
  const unit = card.kind === 'anniv' ? '年' : '回';
  // 強さランクは周年・特定日のカードだけ(順位の根拠の数字を出すカード kind=data には付けない)
  const grade = card.kind === 'data' ? '' : (gradeBadge(recentGrade(card.recent)) || noGradeBadge(card.recent));
  const band = `<div class="card__band card__band--${card.kind}">${icon} ${escapeHtml(card.kind === 'event' ? condLabel(card.title) : card.title)}${(card.chips || []).map((c) => ` <span class="pill">${escapeHtml(c)}</span>`).join('')}${grade && ` ${grade}`}</div>`;
  if (card.compact) {
    // 低いカード: 左に店名・エリア・順位、右に前回の枚数
    const right = card.figure ?? (card.last
      ? `${isBlank(card.last.avg_diff) ? '<span class="big-num" style="font-size:16px">差枚 該当なし</span>' : diffNumberHtml(card.last.avg_diff)}<span class="pill pill--data">${escapeHtml([card.lastLabel, card.kind === 'anniv' ? lastDateText(card.last, '年') : String(card.last.date).startsWith(`${new Date().getFullYear()}-`) ? slashDate(card.last.date).replace(/^\d+\//, '') : slashDate(card.last.date)].filter(Boolean).join(' '))}</span>`
      : `<span class="pill">${escapeHtml(card.lastLabel)} 該当なし</span>`);
    return `<article class="card card--compact${card.size === 'small' ? ' card--small' : ''}${card.href ? ' card--link' : ''}" data-kind="${card.kind}">
    ${band}
    <div class="card__body card__body--compact">
      <div class="card__main">
        ${nameHtml(card)}
        ${areaHtml(card)}
        ${card.rank ? rankBadge(card.rank) : ''}
      </div>
      <div class="card__side">${right}</div>
    </div>
    ${card.below ?? (card.summary ? `<div class="card__recent">${card.summary}</div>` : (card.kind === 'data' && !card.recent && !card.sortKey ? '' : card.sortKey ? restHtml(card.recent || [], unit, card.last ?? null, card.sortKey, card.barMax) : recentHtml(card.recent || [], unit)))}
    ${annivNoteHtml(card)}
    ${card.href ? `<a class="card__go" href="${escapeHtml(card.href)}">店の詳細</a>` : ''}
    ${card.inner || ''}
  </article>`;
  }
  const main = `${card.rank ? rankBadge(card.rank) : ''}
      ${nameHtml(card)}
      ${areaHtml(card)}
      ${card.figure ?? lastNumberHtml(card.lastLabel, card.last)}`;
  // lead(順位の根拠の数字)を渡すと、左に大きく出し、右に店名・ほかの数字を出す
  const body = card.lead
    ? `<div class="card__body card__body--lead"><div class="card__lead">${card.lead}</div><div class="card__main">${main}</div></div>`
    : `<div class="card__body">${main}</div>`;
  return `<article class="card${card.href ? ' card--link' : ''}" data-kind="${card.kind}">
    ${band}
    ${body}
    ${card.extra || ''}
    ${card.below ?? (card.summary ? `<div class="card__recent">${card.summary}</div>` : (card.kind === 'data' && !card.recent && !card.sortKey ? '' : card.sortKey ? restHtml(card.recent || [], unit, card.last ?? null, card.sortKey, card.barMax) : recentHtml(card.recent || [], unit)))}
    ${annivNoteHtml(card)}
    ${card.href ? `<a class="card__go" href="${escapeHtml(card.href)}">店の詳細</a>` : ''}
  </article>`;
}

// 値が無い店(差枚を公開しない・該当なし・記録なし)は、カードを並べず店名だけ折りたたんで下にまとめる。要素の配列(0店なら空)
// 要素は店名の文字列、または { name, gap } / { store, gap }(gap は gap.js の findGap の結果)。
// 抜けの日付一覧(gap.missing)は、途中が抜けた店(missing が1日以上)だけ店名の下に出す。回数が少ないだけの店には出さない。
export function gapDatesHtml(gap) {
  const list = gap && Array.isArray(gap.missing) ? gap.missing : [];
  if (!list.length) return '';
  const md = (iso) => {
    const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(iso));
    return m ? `${Number(m[1])}/${Number(m[2])}` : escapeHtml(String(iso));
  };
  return `<span class="nodata-gap">${list.map((d) => `<span class="nodata-gap__d">${md(d)}</span>`).join('')}</span>`;
}

// 並び替えボタンの名前の下に、小さく「(直近N回)」を出す共通部品(今日・明日・日・日付条件で共通)
// root: ボタンの入れ物 / counts: { avg, recent, win } = 並び替えの根拠にした回数 / unit: '回' か '年'
export function sortBtnCount(root, counts, unit = '回') {
  root.querySelectorAll('button[data-sort] .sort-count, button[data-key] .sort-count').forEach((el) => {
    const btn = el.closest('button');
    const n = counts[btn.dataset.sort ?? btn.dataset.key];
    el.textContent = n ? `(直近${n}${unit})` : '';
  });
}

export function noDataBox(names) {
  if (!names.length) return [];
  const box = document.createElement('details');
  box.className = 'nodata-box';
  const item = (n) => {
    const isObj = n != null && typeof n === 'object';
    const name = isObj ? (n.name ?? n.store?.name) : n;
    const label = name == null || name === '' ? '該当なし' : escapeHtml(name);
    const tag = isObj && n.noData ? '<span class="nodata-tag">データなし</span>' : '';
    return `<li class="nodata-item"><span class="nodata-name">${label}</span>${tag}${isObj ? gapDatesHtml(n.gap) : ''}</li>`;
  };
  box.innerHTML = `<summary>該当なしの店(${names.length}店)</summary><ul class="nodata-names">${names.map(item).join('')}</ul>`;
  return [box];
}

// 最初の step 件を出し、「もっと見る」で step 件ずつ足す
// unit: 残りの数え方(既定は「店」。機種の一覧は「機種」)
export function moreList(root, items, render, step = 10, unit = '店') {
  const list = document.createElement('div');
  list.className = 'card-grid';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'more-button';
  let shown = 0;
  const grow = () => {
    list.insertAdjacentHTML('beforeend', items.slice(shown, shown + step).map(render).join(''));
    shown = Math.min(items.length, shown + step);
    button.textContent = `もっと見る(残り${items.length - shown}${unit})`;
    button.hidden = shown >= items.length;
  };
  button.addEventListener('click', grow);
  root.append(list, button);
  grow();
}
