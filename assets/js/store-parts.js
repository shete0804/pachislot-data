// 読み込み失敗時: 「読み込み中…」を消して、メッセージと「再試行」ボタンに置き換える(押すと onRetry、無ければ再読み込み)
export function showLoadError(el, onRetry) {
  if (!el) return;
  el.innerHTML = '<p class="state">読み込めませんでした</p><button type="button" class="more-button" data-retry>再試行</button>';
  el.querySelector('[data-retry]')?.addEventListener('click', () => { if (onRetry) onRetry(); else location.reload(); });
}
