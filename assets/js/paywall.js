// 有料の黄色枠。見出し「🔒 有料限定」と「→」は paywall.css が付ける。
// 有料の数字は受け取らず、いつもダミー値を出す。
const MEMBER_URL = new URL('../../my/#member', import.meta.url).href;

export const mask = (dummy) => `<span class="paywall__mask">${dummy}</span>`;

export const paywallBox = (html) => `<a class="paywall" href="${MEMBER_URL}">${html}</a>`;
