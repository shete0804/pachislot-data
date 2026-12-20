// 昨日タブは、今日・明日と同じ部品(daylist.js)で出す(T2002)。このファイルは home.js から呼ばれる入口だけ。
// 並び替えの名前・括弧・勝率の書き方は daylist.js(SORT_LABELS)で1か所に決めてある。前の作りは team/out/latestday.before_unify1220.js
import { dayLabel } from './format.js';
import { dayList } from './daylist.js';

const yesterday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
};

// タブに出す日付(いつも昨日。データが無い日は一覧側で「M/D は取り込み前」と出す)
export async function latestTabLabel() {
  return { label: '昨日', day: dayLabel(yesterday()) };
}

// list の中身を描く関数 render(pref) を返す。昨日の日付で daylist.js の一覧を出す
export function latestDayList(list) {
  const render = dayList(list);
  return (pref) => render(pref, yesterday());
}
