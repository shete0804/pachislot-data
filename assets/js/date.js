// date/ 画面の店一覧(stores)取得が失敗・時間切れしたときの表示。「読み込み中…」のまま止めず、
// 『読み込めませんでした』と『再試行』ボタンを出す。押すと onRetry で取り直す。
import { showStoresLoadError } from './stores.js';

export const DATE_LOAD_FAILED_TEXT = '読み込めませんでした';
export const DATE_RETRY_TEXT = '再試行';

export function showDateLoadError(list, onRetry) {
  showStoresLoadError(list, onRetry);
}
