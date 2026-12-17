// 周年日・特定日の判定。特定日の表記の読み方は今のサイトの matchingPatternsForDate と同じ。
import { toISODate, toMMDD } from './format.js';

const DOW = ['日', '月', '火', '水', '木', '金', '土'];
const FIRST_DATA_YEAR = 2019;

// その日に当てはまる特定日の表記を全部返す(「情報募集中」や知らない表記は当てはまらない)
export function matchingPatterns(eventDays, date) {
  if (!eventDays) return [];
  const day = date.getDate();
  return eventDays.split(/[、,]/).map((s) => s.trim()).filter((p) => {
    let m;
    if ((m = p.match(/^(\d)のつく日$/))) return day % 10 === Number(m[1]);
    if ((m = p.match(/^(\d{1,2})日$/))) return day === Number(m[1]);
    if ((m = p.match(/^(第(\d)|最終)?(日|月|火|水|木|金|土)曜日$/))) {
      if (date.getDay() !== DOW.indexOf(m[3])) return false;
      if (m[1] === '最終') return new Date(date.getFullYear(), date.getMonth(), day + 7).getMonth() !== date.getMonth();
      return !m[2] || Math.ceil(day / 7) === Number(m[2]);
    }
    if (p === '月と日がゾロ目の日') return date.getMonth() + 1 === day;
    return false;
  });
}

// その日付が当たる条件の表記(店の登録に関係なく、日付だけで決まるもの。周年は含めない)
export function patternsForDate(date) {
  const day = date.getDate();
  const dow = DOW[date.getDay()];
  const out = [`${day % 10}のつく日`, `${day}日`, `${dow}曜日`, `第${Math.ceil(day / 7)}${dow}曜日`];
  if (new Date(date.getFullYear(), date.getMonth(), day + 7).getMonth() !== date.getMonth()) out.push(`最終${dow}曜日`);
  if (date.getMonth() + 1 === day) out.push('月と日がゾロ目の日');
  return out;
}

export const isAnniversary = (store, date) => store.anniversary_date === toMMDD(date);

// その日より前の周年日(新しい順)
export function pastAnniversaryDates(date) {
  const out = [];
  for (let y = date.getFullYear() - 1; y >= FIRST_DATA_YEAR; y--) {
    const d = new Date(y, date.getMonth(), date.getDate());
    if (d.getMonth() === date.getMonth()) out.push(toISODate(d)); // 2/29 は無い年を飛ばす
  }
  return out;
}

// 「前回」の札の文字。周年なら「前回の周年」、特定日なら実際に当たった表記「前回の8のつく日」
export function lastLabelFor(t) {
  if (t.anniv) return '前回の周年';
  const [y, m, d] = (t.last?.date || '').split('-').map(Number);
  const hit = y ? matchingPatterns(t.store.event_days, new Date(y, m - 1, d))[0] : '';
  return hit ? `前回の${hit}` : '前回';
}

// その日より前で patterns のどれかに当たる日(新しい順に count 回)
export function pastPatternDates(patterns, date, count = 3) {
  const text = patterns.join('、');
  const out = [];
  for (let back = 1; back <= 400 && out.length < count; back++) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - back);
    if (matchingPatterns(text, d).length) out.push(toISODate(d));
  }
  return out;
}
