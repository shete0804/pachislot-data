// 店一覧(stores)の取得に失敗・時間切れしたときの共通表示。「読み込み中…」のまま止めず、
// 『読み込めませんでした』と『再試行』ボタンを出す。押すと onRetry で取り直す。
import { showLoadError } from './app-error.js';

export const STORES_LOAD_FAILED_TEXT = '読み込めませんでした';
export const STORES_RETRY_TEXT = '再試行';

export function showStoresLoadError(target, onRetry) {
  showLoadError(target, onRetry, STORES_LOAD_FAILED_TEXT);
  const button = target.querySelector('button');
  if (button) button.textContent = STORES_RETRY_TEXT;
}
