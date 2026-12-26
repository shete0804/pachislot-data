// 読み込み失敗時の共通表示。「読み込み中…」のまま止めず、メッセージと再読み込みボタンを出す。
export function showLoadError(box, onRetry, message = '読み込めませんでした') {
  box.innerHTML = '';
  const p = document.createElement('p');
  p.className = 'state';
  p.textContent = message;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'more-button';
  btn.textContent = 'もう一度読み込む';
  btn.addEventListener('click', () => onRetry());
  box.append(p, btn);
}

// 失敗表示に「再読み込み」ボタンを出し、押すとページ全体を読み込み直す。
export function showLoadErrorWithReload(box) {
  showLoadError(box, () => window.location.reload());
  const btn = box.querySelector('button');
  if (btn) btn.textContent = '再読み込み';
}
