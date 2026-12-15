// 今週の周年ランキングを1枚の画像にして、保存・Xへの投稿・端末の共有に渡す(無料)。
// 画像に入れるのは無料で見える数字だけ(店名・周年の日・前回の平均差枚)。有料の数字は入れない。
import { dayLabel, signedMai } from './format.js';

const W = 1200;
const H = 630;
const TOP = 5; // 画像に載せる店の数
const FONT = '"Hiragino Sans","Yu Gothic","Meiryo","Noto Sans JP",sans-serif';

// 幅に収まらない店名は末尾を「…」にする
function fit(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

// rows: [{ name, date(Date), avg(平均差枚) }]。canvas を返す
export function drawWeekImage(rows, { pref, from, to }) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#d63031';
  ctx.fillRect(0, 0, W, 120);

  ctx.fillStyle = '#fff';
  ctx.font = `bold 52px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('今週の周年ランキング', 48, 50);
  ctx.font = `28px ${FONT}`;
  ctx.fillText(`${pref}・${dayLabel(from)}〜${dayLabel(to)}・前回の平均差枚が多い順`, 48, 94);

  const rowH = 76;
  rows.slice(0, TOP).forEach((row, i) => {
    const y = 140 + i * rowH;
    ctx.fillStyle = i % 2 ? '#fff' : '#f4f4f4';
    ctx.fillRect(24, y, W - 48, rowH - 6);
    ctx.fillStyle = i === 0 ? '#ffb347' : '#222';
    ctx.beginPath();
    ctx.arc(76, y + rowH / 2 - 3, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = i === 0 ? '#5a3200' : '#fff';
    ctx.font = `bold 32px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), 76, y + rowH / 2 - 2);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#222';
    ctx.font = `bold 34px ${FONT}`;
    ctx.fillText(fit(ctx, String(row.name ?? '店名なし'), 600), 128, y + rowH / 2 - 3);
    ctx.fillStyle = '#666';
    ctx.font = `28px ${FONT}`;
    ctx.fillText(`${dayLabel(row.date)} 周年`, 760, y + rowH / 2 - 3);
    const hasAvg = row.avg != null && row.avg !== '' && Number.isFinite(Number(row.avg)); // 値なしを緑(プラス)にしない
    ctx.fillStyle = !hasAvg ? '#666' : Number(row.avg) >= 0 ? '#1e8e3e' : '#c62828';
    ctx.font = `bold 36px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(signedMai(row.avg), W - 48, y + rowH / 2 - 3);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = '#666';
  ctx.font = `24px ${FONT}`;
  ctx.fillText(`パチスロ周年日検索  ${location.host}`, 48, H - 24);
  return canvas;
}

const canvasBlob = (canvas) => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

// box の中に「画像でシェア」の枠を作る。rows が空なら何も出さない
export async function showShare(box, rows, range) {
  box.replaceChildren();
  if (!rows.length) return;
  const canvas = drawWeekImage(rows, range);
  const blob = await canvasBlob(canvas);
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const file = new File([blob], 'weekly-anniversary.png', { type: 'image/png' });
  const text = `今週の周年ランキング(${range.pref}) ${rows.slice(0, 3).map((r, i) => `${i + 1}位${r.name ?? '店名なし'}`).join(' ')}`;
  const tweet = new URL('https://twitter.com/intent/tweet');
  tweet.search = new URLSearchParams({ text, url: location.origin + location.pathname }).toString();
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
  box.innerHTML = `<h3 class="share__title">画像でシェア</h3>
    <img class="share__img" src="${url}" alt="今週の周年ランキングの画像" width="${W}" height="${H}">
    <div class="share__actions">
      <a class="share__btn" href="${url}" download="weekly-anniversary.png">画像を保存</a>
      <a class="share__btn" href="${tweet.href}" target="_blank" rel="noopener">Xに投稿</a>
      ${canShare ? '<button type="button" class="share__btn" data-share>共有する</button>' : ''}
    </div>`;
  box.querySelector('[data-share]')?.addEventListener('click', () => {
    navigator.share({ files: [file], text }).catch(() => {}); // 取りやめは何もしない
  });
}
