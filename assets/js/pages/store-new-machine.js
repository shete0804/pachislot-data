// 店ページの機種タブ: 新台(有料)。その店にそれまで出ていない機種が現れた日を導入日にして、導入後の成績を出す。作り方は build_new_machines.py。
// 無料は直近90日に入った新台の機種数だけ(new_machine_count/<店番号>.json = [機種数])。機種名と数字は会員だけ。
import { paywallBox } from '../paywall.js';
import { escapeHtml, signedMai } from '../format.js';
import { card, countText as countTextRaw, locked, table } from './store-parts.js';
// 空白だけの文字・true は Number() で 0/1 になり「1台」と出るので、欠けとして「該当なし」にする
const countText = (v, unit) => countTextRaw(typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? v : null, unit);

const TITLE = '🆕 新台';
const md = (iso) => { const h = /^\d{4}-(\d{1,2})-(\d{1,2})/.exec(String(iso ?? '')); return h ? `${Number(h[1])}/${Number(h[2])}` : '該当なし'; }; // 時刻付き(2026-12-05T00:00)でも「12/NaN」にしない // 日付が欠けても落ちない・NaNを出さない

export async function fetchNewMachineCount(number) {
  try {
    const response = await fetch(new URL(`../../new_machine_count/${number}.json`, import.meta.url));
    return response.ok ? await response.json() : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}

// 会員でない人の表示。機種数は本当の値、機種名と数字はダミー
export function lockedNewMachineCard(counts) {
  const [raw] = Array.isArray(counts) ? counts : [0];
  const count = (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) ? Math.floor(Number(raw)) : NaN; // true も「1機種」にしない // 2.5 のような小数でも「2.5機種」と出さない(店の特定日タブの件数と同じ)
  if (!Number.isFinite(count) || !(count > 0)) return ''; // 数でない値(文字・null)は「NaN機種」にせず出さない
  const dummy = [1, 2, 3].map(() => [locked('██████████', '', ''), locked('██/██', '', ''), locked('-███', '枚', 'minus'), locked('██', '%', '')]);
  return card('data', 'new-machines', TITLE,
    `<p class="state">直近90日に入った新台が${count}機種あります</p>`
    + table(['機種', '導入日', '導入後の平均差枚', '勝率'], dummy)
    + paywallBox('新台の成績を見る'));
}

const fin = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)); // 空白だけの文字・true は 0/1 になるので数とみなさない
const rate = (v) => (!fin(v) ? '該当なし' : `${Math.round(Number(v))}%`);
const mai = (v) => (!fin(v) ? '該当なし' : `<span class="${Math.round(Number(v)) > 0 ? 'plus' : Math.round(Number(v)) < 0 ? 'minus' : ''}">${signedMai(v)}</span>`); // 丸めて0(「±0枚」)は緑にも赤にもしない(他の表と同じ)

// 勝率の書き方(仕様書 A-2)「n%(n勝/n台)」。勝ち台数(w)と延べ台数(n)がデータにあるときだけ括弧を付ける(新台は台数ベースなので分母は台)
const rateWith = (v, w, n) => (rate(v) !== '該当なし' && fin(w) && fin(n) && Number(n) > 0 ? `${rate(v)}<small style="white-space:normal">(${Number(w)}勝/${Number(n)}台)</small>` : rate(v));

// 会員の表示。full = member_out/new_machine/<店番号>.json(build_new_machines.py)
export function newMachineCard(full) {
  if (!Array.isArray(full?.list) || !full.list.length) return ''; // list が配列でない(文字など)と .filter で落ちる
  const valid = full.list.filter((m) => m && typeof m === 'object');
  if (!valid.length) return ''; // 中身が全部壊れていても見出しだけの空の表を出さない
  const rows = valid.map((m) => [
    `<span style="overflow-wrap:break-word;word-break:keep-all">${m.machine == null || String(m.machine).trim() === '' ? '該当なし' : escapeHtml(m.machine)}</span><small style="display:block;white-space:normal">${countText(m.units, '台')}</small>`,
    // 「導入」の列(仕様書 B「開業の列が見にくい」): 日付を太字にし、下の小さい字は「導入から n日目」と意味が分かる形にする
    `<b>${m.from ? md(m.from) : '該当なし'}</b><small style="display:block;white-space:normal">${fin(m.days) && Number(m.days) >= 0 ? `導入から${Math.round(Number(m.days))}日目` : '該当なし'}</small>`,
    `${mai(m.avg)}<small style="display:block;white-space:normal">店平均${!fin(m.storeAvg) ? '該当なし' : signedMai(m.storeAvg)}</small>`,
    `${rateWith(m.win, m.winCount, m.unitDays)}<small style="display:block;white-space:normal">店平均 ${rateWith(m.storeWin, m.storeWinCount, m.storeUnitDays)}</small>`,
  ]);
  const more = fin(full.count) && Math.floor(Number(full.count)) > valid.length ? `<p class="state">ほか${Math.floor(Number(full.count)) - valid.length}機種</p>` : ''; // 壊れた行は表に出ないので、数えるのは表に出る行だけ // 文字や小数の件数でも整数で出す
  const asof = md(full.asof); // 日付が読めないとき「(該当なしまで…」にしない(日付の部分だけ省く)
  return card('data', 'new-machines', `${TITLE}(${asof === '該当なし' ? '' : `${asof}まで・`}導入が新しい順)`,
    table(['機種', '導入日', '導入後の平均差枚', '勝率'], rows) + more);
}
