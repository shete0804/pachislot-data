// 有料の黄色枠。見出し「🔒 有料限定」と「→」は paywall.css が付ける。
// 黄色枠の中にはいつもダミー値を出す。会員に中身を出せる所は、呼ぶ側が member を見て枠の代わりに数字を出す。
const MEMBER_URL = new URL('../../my/#member', import.meta.url).href;

export const mask = (dummy) => `<span class="paywall__mask">${dummy}</span>`;

export const paywallBox = (html) => `<a class="paywall" href="${MEMBER_URL}">${html}</a>`;
