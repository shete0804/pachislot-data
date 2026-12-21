// 自分の収支メモ(有料): 行った店・日・差枚をこの端末の localStorage だけに残し、店別・日付パターン別に集計する。
// サーバーへは送らない(通信のコードをここに書かない)。勝ち = 差枚がプラス(0枚は勝ちにしない。サイトの他の勝率と同じ)。
const KEY = 'v2_my_memo';
const LIMIT = 2000;
const DOW = ['日', '月', '火', '水', '木', '金', '土'];

export function readMemo() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list)
      ? list
          .filter((e) => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && validDate(e.date) && Number.isInteger(e.diff) && Math.abs(e.diff) <= 100000 && typeof e.name === 'string' && e.name)
          .map((e) => (Number.isInteger(e.no) ? e : { ...e, no: null })) // 壊れた店番号(文字・小数)は店名のみ扱いにし、集計キーに NaN を混ぜない
      : [];
  } catch {
    return [];
  }
}

function write(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, LIMIT)));
    return true;
  } catch {
    return false; // 保存できない環境(プライベートモードなど)
  }
}

// 全角・マイナス記号・カンマ・+ を許して整数にする。読めなければ null
export function parseDiff(text) {
  const s = String(text ?? '').normalize('NFKC').replace(/[−‐ー―]/g, '-').replace(/[,\s]/g, '').replace(/枚$/, '');
  if (!/^[+-]?\d+$/.test(s)) return null;
  const n = Number(s) + 0; // "-0" は 0 にする
  return Math.abs(n) <= 100000 ? n : null; // 桁を打ち間違えた値(1e25 など)を合計・平均に混ぜない。1日の差枚として10万枚までを受ける
}

const validDate = (iso) => {
  const [y, m, d] = String(iso).split('-').map(Number);
  const date = new Date(y, (m || 0) - 1, d || 0);
  return Boolean(y) && date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
};

// entry = { date, name, no(店番号。店名が一覧に無ければ null), diff }。新しい日付順に並べて保存
export function addEntry({ date, name, no, diff }) {
  const cleanName = String(name ?? '').trim();
  if (!validDate(date) || !cleanName || !Number.isInteger(diff) || Math.abs(diff) > 100000) return false;
  const entry = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, date, name: cleanName, no: Number.isInteger(no) ? no : null, diff };
  const list = [entry, ...readMemo()].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  if (!list.slice(0, LIMIT).includes(entry)) return false; // 上限を超えて古い日が黙って消えるのに「記録しました」と出さない
  return write(list);
}

export function removeEntry(id) {
  if (typeof id !== 'string' || !id) return false; // id の無い古い行をまとめて消さない
  return write(readMemo().filter((e) => e.id !== id));
}

export function clearMemo() {
  try {
    localStorage.removeItem(KEY);
    return true;
  } catch {
    return false; // 消せなかったことを呼び出し側が分かるようにする
  }
}

// その日に当てはまる日付パターン(店に関係なく、日付だけで決まるもの)
export function patternsOf(iso) {
  const [y, m, d] = String(iso ?? '').split('-').map(Number);
  const date = new Date(y, m - 1, d);
  if (Number.isNaN(date.getTime())) return []; // 日付が読めないとき曜日やNのつく日の文字に、読めない値(未定義・NaN)を出さない(T515)
  const out = [{ group: '曜日', label: `${DOW[date.getDay()]}曜日`, order: date.getDay() || 7 }];
  out.push({ group: 'Nのつく日', label: `${date.getDate() % 10}のつく日`, order: date.getDate() % 10 });
  return out;
}

function tally(list) {
  const wins = list.filter((e) => e.diff > 0).length; // 店ページの勝率と同じ数え方(0枚は勝ちにしない)
  const total = list.reduce((s, e) => s + e.diff, 0);
  if (!list.length) return { n: 0, wins: 0, rate: null, total: 0, avg: null }; // 0件で NaN にしない
  return { n: list.length, wins, rate: Math.round((100 * wins) / list.length), total, avg: Math.round(total / list.length) + 0 }; // -0 を「-0枚」と出さない
}

// → { all, stores: [{ key, name, no, ...tally }(合計差枚の多い順)], patterns: [{ group, label, ...tally }(区分順) ] }
export function summarize(entries) {
  if (!entries.length) return { all: null, stores: [], patterns: [] };
  const byStore = new Map();
  const byPattern = new Map();
  for (const e of entries) {
    const key = e.no != null ? `n${e.no}` : `t${e.name}`;
    if (!byStore.has(key)) byStore.set(key, { key, name: e.name, no: e.no, list: [] });
    byStore.get(key).list.push(e);
    for (const p of patternsOf(e.date)) {
      if (!byPattern.has(p.label)) byPattern.set(p.label, { ...p, list: [] });
      byPattern.get(p.label).list.push(e);
    }
  }
  const GROUPS = ['曜日', 'Nのつく日'];
  return {
    all: tally(entries),
    stores: [...byStore.values()].map(({ list, ...s }) => ({ ...s, ...tally(list) })).sort((a, b) => b.total - a.total || b.n - a.n),
    patterns: [...byPattern.values()]
      .map(({ list, ...p }) => ({ ...p, ...tally(list) }))
      .sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.order - b.order),
  };
}
