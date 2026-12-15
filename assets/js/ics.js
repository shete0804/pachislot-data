// お気に入り店の狙い日をカレンダー(.ics)にする。各予定は「前日の朝9時」に通知が鳴る(終日予定の開始から15時間前)。
import { hitsOn } from './next-target.js';

const HORIZON_DAYS = 90;
const encoder = new TextEncoder();
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;

// 値の中の \ ; , 改行を .ics の書き方にする
const escapeText = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// 1行は75バイトまで。超えたら改行+空白で続ける(日本語の途中で切らない)
export function fold(line) {
  const out = [];
  let current = '';
  let bytes = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 74) {
      out.push(current);
      current = ' ';
      bytes = 1;
    }
    current += ch;
    bytes += size;
  }
  out.push(current);
  return out.join('\r\n');
}

// stores = [{slug, name, anniversary_date, event_days}], numbers = {slug: 店番号}, base = 店ページの基準URL
export function targetEntries(stores, numbers, today, base) {
  const entries = [];
  for (const store of stores) {
    for (let ahead = 0; ahead < HORIZON_DAYS; ahead++) {
      const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead);
      const hits = hitsOn(store, date);
      if (!hits.length) continue;
      entries.push({
        store,
        date,
        label: hits.map((h) => h.label).join('・'),
        url: numbers[store.slug] ? new URL(`s/${numbers[store.slug]}/`, base).href : '',
      });
    }
  }
  return entries.sort((a, b) => a.date - b.date || String(a.store.name ?? '').localeCompare(String(b.store.name ?? ''), 'ja'));
}

export function buildIcs(entries, now = new Date()) {
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//pachislot-data//targets//JA', 'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH', 'X-WR-CALNAME:パチスロ狙い日'];
  for (const e of entries) {
    const next = new Date(e.date.getFullYear(), e.date.getMonth(), e.date.getDate() + 1);
    const storeName = e.store.name ?? '店名なし'; // 店名が無くても「undefined」を予定に書かない
    const summary = `【狙い日】${storeName} ${e.label}`;
    lines.push('BEGIN:VEVENT',
      `UID:${e.store.slug}-${ymd(e.date)}@pachislot-data`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ymd(e.date)}`,
      `DTEND;VALUE=DATE:${ymd(next)}`,
      `SUMMARY:${escapeText(summary)}`,
      `DESCRIPTION:${escapeText(`${storeName}の${e.label}です。${e.url}`.trim())}`,
      'TRANSP:TRANSPARENT');
    if (e.url) lines.push(`URL:${e.url}`);
    lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(`明日は${summary}`)}`, 'TRIGGER:-PT15H', 'END:VALARM', 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(fold).join('\r\n')}\r\n`;
}

export function downloadIcs(text, filename = 'pachislot-targets.ics') {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
