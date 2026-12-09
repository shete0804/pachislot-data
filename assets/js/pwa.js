// ホーム画面に追加できる形(PWA)。全ページから読み込む(nav.js 経由)。
// 追加の案内は、Android/PC の Chrome は「追加」ボタン、iPhone は共有メニューの手順。
let deferred = null;
const listeners = [];

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('../../sw.js', import.meta.url)).catch((error) => console.error(error));
}

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferred = event;
  listeners.forEach((fn) => fn());
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  listeners.forEach((fn) => fn());
});

export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
export const canPrompt = () => deferred !== null;
export const onInstallChange = (fn) => listeners.push(fn);

export async function promptInstall() {
  if (!deferred) return;
  const event = deferred;
  deferred = null;
  event.prompt();
  await event.userChoice;
  listeners.forEach((fn) => fn());
}
