// 階層の見分け方: 同じ階層は同じ行(段)にまとめ、段の前に小さい見出しを付ける。段の間の区切り線と色は card.css の .tier
// kind: period(期間・紺) / kind(種類・赤) / sort(並び・グレー) / cond(条件・緑)
export const tier = (kind, label, inner) => `<div class="tier tier--${kind}"><p class="tier__label">${label}</p>${inner}</div>`;
