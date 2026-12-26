// 店ページの特定日タブ: 登録されていない強い日(第1土曜日など)を、登録された特定日と比べる。
// 見つけ方は find_hidden_days.py(回数が少ない店は判定しない。強い日が無い店はファイルが無く、枠を出さない)。
// 無料は件数だけ(hidden_count/<店番号>.json = [件数, 登録済みの最高より強い日があれば1])。日の名前と数字は会員だけ。
import { nameText as nameTextRaw, pctText, ptText } from '../format.js';
const nameText = (v) => nameTextRaw(typeof v === 'string' && v.trim() === '' ? null : v); // 空白だけの日の名前を空欄にせず「該当なし」にする(仕様書 A-3)
import { paywallBox } from '../paywall.js';
import { baseNote, card, countText as countTextRaw, locked, table } from './store-parts.js';
// 空白だけの文字・true は Number() で 0/1 になり「1日」と出るので、欠けとして「該当なし」にする
const countText = (v, unit) => countTextRaw(typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? v : null, unit);

const TITLE = '🔍 登録されていない強い日';
const HEAD = ['日', '勝率','他の日との差', '日数']; // 日の名前は左端(他の表と同じ。名前の列は左)
const fin = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
const pct = (v) => (fin(v) ? pctText(v) : '該当なし'); // 空白だけの文字・true は 0%/1% にせず「該当なし」
const pt = (v) => (fin(v) ? ptText(v) : '該当なし'); // 空白だけの文字・true は数とみなさない
const cls = (v) => (!fin(v) ? '' : Math.round(Number(v) * 100) > 0 ? 'plus' : Math.round(Number(v) * 100) < 0 ? 'minus' : ''); // 「±0pt」と出る値(-0.4pt など)は緑にも赤にもしない(他の表の「±0枚」と同じ)。値が無いときも色なし
const HIDDEN_HEAD = ['日', '勝率','前半→後半', '他の日との差', '日数'];
// 前半→後半の勝率。どちらかが無い・非数なら「0→0%」「非数→非数」にせず「該当なし」(仕様書 A-3)
const halves = (h1, h2) => ([h1, h2].every(fin)
  ? `${Math.round(h1 * 100)}→${Math.round(h2 * 100)}%` : '該当なし');
const hiddenRow = (r) => { const [name, rate, ...rest] = row(r); return [name, rate, halves(r.h1, r.h2), ...rest]; }; // 日・勝率・前半→後半・差・日数の順
// 勝率は「n%(n勝/n日)」(仕様書 A-2。避けた方がいい日の表 store-avoid.js と同じ書き方)。日数が無いときは % だけ
const rateWithWins = (r) => {
  const ok = fin;
  if (!ok(r.rate) || !ok(r.n) || Number(r.n) <= 0) return pct(r.rate);
  return `${pct(r.rate)}<small style="white-space:normal">(${Math.round(Number(r.rate) * Number(r.n))}勝/${Number(r.n)}日)</small>`;
};
const row = (r) => [`<span style="overflow-wrap:anywhere">${nameText(r.label)}</span>`,rateWithWins(r), `<span class="${cls(r.lift)}">${pt(r.lift)}</span>`, countText(r.n, '日')];

export async function fetchHiddenCount(number) {
  try {
    const response = await fetch(new URL(`../../hidden_count/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 会員でない人の表示。件数と「登録より強いか」だけは本当の値、日の名前と数字はダミー
export function lockedHiddenCard(counts) {
  const [rawCount, stronger] = Array.isArray(counts) ? counts : [0, 0];
  const count = fin(rawCount) ? Math.floor(Number(rawCount)) : NaN; // true・空白だけの文字を「1件」にしない
  if (!Number.isFinite(count) || !(count > 0)) return '';
  const dummy = [locked('██████', '', ''), locked('██%', '', ''), locked('+██pt', '', ''), locked('██', '日', '')];
  return card('event', 'hidden-days', TITLE,
    `<p class="state">登録された特定日のほかに、店の他の日より強い日が${count}件あります${
      (stronger === true || (fin(stronger) && Number(stronger) > 0)) ? '(登録された特定日より強い日を含む)' : ''}</p>`
    + table(HEAD, Array.from({ length: Math.min(count, 5) }, () => dummy)) // ダミー行は最大5行(件数が大きくても画面を伸ばさない)
    + paywallBox('強い日と数字を見る'));
}

// 会員の表示。full = member_out/hidden/<店番号>.json(upload_member_report.py)
export function hiddenCard(full) {
  if (!Array.isArray(full?.hidden) || !full.hidden.filter(Boolean).length) return ''; // 中身が null だけの配列で、見出しだけ・空の表を出さない
  const registered = Array.isArray(full.registered) && full.registered.filter(Boolean).length
    ?`<h3 class="data-sub">登録された特定日</h3>${table(HEAD, full.registered.filter(Boolean).map((r) => row(r)))}` : '';
  return card('event', 'hidden-days', TITLE,
    `<h3 class="data-sub">登録されていない強い日</h3>${table(HIDDEN_HEAD, full.hidden.filter(Boolean).map((r) => hiddenRow(r)))}${registered}`
    + `<p class="data-note">${baseNote(...[full.days, full.base, full.wins].map((v) => (fin(v) ? Number(v) : null))) || '該当なし'}</p>`); // 数でない値(true・空白だけの文字)は null にして、「過去1日」「勝率100%」と出さない
}
