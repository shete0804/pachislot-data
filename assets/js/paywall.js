// 有料の黄色枠。見出し(data-label。既定は「他の日と混ぜた分析(有料)」)と「→」は paywall.css が付ける。
// 黄色枠の中にはいつもダミー値を出す。会員に中身を出せる所は、呼ぶ側が member を見て枠の代わりに数字を出す。
const MEMBER_URL = new URL('../../my/#member', import.meta.url).href;

export const mask = (dummy) => `<span class="paywall__mask">${dummy}</span>`;

// 有料は「他の日と混ぜた分析と提案」(2026-12-09 A案)。その日の成績は無料なので、鍵の見出しもそう書く
export const MIXED_LABEL = '他の日と混ぜた分析(有料)';
export const paywallBox = (html, label = MIXED_LABEL) => `<a class="paywall" href="${MEMBER_URL}" data-label="${label}">${html}</a>`;
