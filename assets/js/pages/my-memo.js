// マイページの「自分の収支メモ」(有料)。記録はこの端末だけ(memo.js)。会員でない人にはダミー値と黄色枠だけを出す。
import { member } from '../auth.js';
import { escapeHtml, nameText, slashDate, toISODate } from '../format.js';
import { addEntry, clearMemo, parseDiff, readMemo, removeEntry, summarize } from '../memo.js';
import { paywallBox } from '../paywall.js';
import { fold, loadIndex, tokensOf } from '../search.js';
import { colored, locked } from './store-parts.js';

const rateText = (t) => (t && t.n > 0 && Number.isFinite(t.rate) ? `${t.rate}%<small>(${t.wins}勝/${t.n}日)</small>` : '該当なし');

function table(head, rows) {
  return `<table class="data-table memo-table">
    <thead><tr><th>${head}</th><th>勝率</th><th>合計</th><th>平均</th></tr></thead>
    <tbody>${rows.map(([label, t0]) => { const t = t0 || {}; return `<tr><th scope="row">${label}</th><td>${rateText(t)}</td><td>${colored(t.total)}</td><td>${colored(t.avg)}</td></tr>`; }).join('')}</tbody>
  </table>`;
}

function lockedHtml() {
  const row = (label, sign) => `<tr><th scope="row">${label}</th><td>${locked('██%', '', '')}</td><td>${locked(sign === 'plus' ? '+███' : '-███', '枚', sign)}</td><td>${locked(sign === 'plus' ? '+██' : '-██', '枚', sign)}</td></tr>`;
  const head = (h) => `<thead><tr><th>${h}</th><th>勝率</th><th>合計</th><th>平均</th></tr></thead>`;
  return `<h3 class="data-sub">店別</h3>
    <table class="data-table memo-table">${head('店')}<tbody>${row('店A', 'plus')}${row('店B', 'minus')}</tbody></table>
    <h3 class="data-sub">日付パターン別</h3>
    <table class="data-table memo-table">${head('日')}<tbody>${row('7のつく日', 'plus')}${row('土曜日', 'minus')}</tbody></table>
    ${paywallBox('行った店・日・差枚を記録して、店別・日付パターン別に見る')}`;
}

function formHtml(today) {
  return `<form class="memo-form">
      <label>店<input type="text" name="store" list="memo-stores" required autocomplete="off" placeholder="店名" aria-label="行った店"></label>
      <datalist id="memo-stores"></datalist>
      <div class="memo-form__row">
        <label>日<input type="date" name="date" required value="${today}" max="${today}" aria-label="行った日"></label>
        <label>差枚<input type="text" name="diff" required inputmode="text" autocomplete="off" placeholder="+1200 / -800" aria-label="差枚(マイナスは-)"></label>
      </div>
      <button type="submit" class="more-button">記録する</button>
    </form>
    <p class="data-note memo-message" role="status"></p>`;
}

function render(box) {
  const entries = readMemo();
  const s = summarize(entries);
  const all = s.all || {}; // 集計が空でも「undefined日」を出さない
  const list = entries.length
    ? `<details class="memo-list"><summary class="more-button">記録の一覧(${entries.length}件)</summary>
        <ul class="fav-list">${entries.map((e) => `<li><div><span class="fav-list__name">${nameText(e.name)}<small>${slashDate(e.date)}</small></span>
          <span class="fav-list__when">${colored(e.diff)}</span><button type="button" class="memo-del" data-id="${escapeHtml(e.id)}" aria-label="${escapeHtml(e.name)} ${slashDate(e.date)} の記録を消す">消す</button></div></li>`).join('')}</ul>
        <button type="button" class="more-button memo-clear">すべて消す</button>
      </details>`
    : '';
  box.querySelector('.memo-out').innerHTML = entries.length
    ? `<p class="rate-total">通算 ${Number.isFinite(all.n) ? all.n : 0}日 / 勝率 ${rateText(s.all)} / 合計 ${colored(all.total)} / 平均 ${colored(all.avg)}</p>
      <h3 class="data-sub">店別(合計の多い順)</h3>${table('店', s.stores.map((x) => [nameText(x.name), x]))}
      <h3 class="data-sub">日付パターン別</h3>${table('日', s.patterns.map((x) => [escapeHtml(x.label), x]))}${list}`
    : '<p class="state">行った日の差枚を記録すると、店別・日付パターン別に集計します</p>';
  box.querySelectorAll('.memo-del').forEach((b) => b.addEventListener('click', () => {
    removeEntry(b.dataset.id);
    render(box);
  }));
  box.querySelector('.memo-clear')?.addEventListener('click', () => {
    if (confirm('記録をすべて消します。よろしいですか?')) {
      clearMemo();
      render(box);
    }
  });
}

// 入力に合う店を候補に出す(店名・県市区のどちらかに全部の語が含まれるもの)。同じ名前の店が複数あるときは県市区を添える
function suggestions(index, query) {
  const tokens = tokensOf(query);
  if (!tokens.length) return [];
  return index.stores.filter((s) => tokens.every((t) => s.nameKey.includes(t) || s.areaKey.includes(t))).slice(0, 20);
}

function setup(box) {
  const form = box.querySelector('form');
  const datalist = box.querySelector('datalist');
  const message = box.querySelector('.memo-message');
  let options = new Map(); // 入力欄に入る文字 → 店
  const label = (s, dup) => (dup ? `${s.name ?? ''} ${[s.pref, s.ward].filter(Boolean).join(' ')}`.trim() : String(s.name ?? '')); // 店名が無くても「undefined」を候補に出さない
  form.elements.store.addEventListener('input', async () => {
    try {
      const found = suggestions(await loadIndex(), form.elements.store.value);
      const dup = (s) => found.filter((x) => x.name === s.name).length > 1;
      options = new Map(found.map((s) => [label(s, dup(s)), s]));
      datalist.innerHTML = [...options.keys()].map((v) => `<option value="${escapeHtml(v)}">`).join('');
    } catch (error) {
      console.error(error); // 候補が出ないだけ。店名はそのまま記録できる
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const typed = form.elements.store.value.trim();
    const hit = options.get(typed) || [...options.values()].find((s) => fold(s.name) === fold(typed));
    const diff = parseDiff(form.elements.diff.value);
    if (!typed) {
      message.textContent = '店名を入れてください'; // 空白だけの店名を「保存できない」と誤って知らせない
      return;
    }
    if (diff == null) {
      message.textContent = '差枚は数字で入れてください(マイナスは -800)';
      return;
    }
    const date = form.elements.date.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > toISODate(new Date())) {
      message.textContent = '行った日を今日までの日付で入れてください'; // 日付が空・未来のとき「保存できない」と誤って知らせない
      return;
    }
    const ok = addEntry({ date, name: hit ? hit.name : typed, no: hit && hit.no != null ? hit.no : null, diff }); // no が無い店でも undefined を保存しない(集計キーが「nundefined」になる)
    message.textContent = ok ? '記録しました' : '記録できませんでした(この端末では保存できません)';
    if (ok) {
      form.elements.store.value = '';
      form.elements.diff.value = '';
      render(box);
    }
  });
}

export function initMemo() {
  const anchor = document.getElementById('compare');
  if (!anchor) return; // 差し込み先が無いページで落ちない
  anchor.insertAdjacentHTML('afterend', `<section class="card" id="memo">
      <div class="card__band card__band--data">📝 自分の収支メモ（この端末だけ）</div>
      <div class="card__body"></div>
    </section>`);
  const box = document.querySelector('#memo .card__body');
  if (!member) {
    box.innerHTML = lockedHtml();
    return;
  }
  box.innerHTML = `${formHtml(toISODate(new Date()))}<div class="memo-out"></div>`;
  setup(box);
  render(box);
}
