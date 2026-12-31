import QRCode from 'qrcode';
import { getOfficialCodeSerial, TOTAL_OFFICIAL_CODES } from './codes';
import { getPublicPetUrl } from './utils';

export interface CollarStickerOptions {
  petCode: string;
  petName: string;
  serial?: number;
  qrDataUrl?: string;
}

/**
 * Generates the deterministic, pre-established QR code for any of the 5,000 official
 * HUELLITAS collar codes (or any registered custom collar code).
 * Uses errorCorrectionLevel 'H' so even small printed stickers on the back of a collar
 * remain reliably scannable.
 */
export async function generateOfficialQrDataUrl(
  petCode: string,
  size = 640
): Promise<string> {
  const url = getPublicPetUrl(petCode);
  return QRCode.toDataURL(url, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: '#0E6E68',
      light: '#FFFBF6',
    },
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Renders a high-resolution (1024x1024) circular adhesive sticker PNG designed to be
 * printed, cut along the dashed guide, and adhered to the back of the pet collar.
 */
export async function generateCollarBackStickerDataUrl({
  petCode,
  petName,
  serial,
  qrDataUrl,
}: CollarStickerOptions): Promise<string> {
  const canvas = document.createElement('canvas');
  const size = 1024;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  const cx = size / 2;
  const cy = size / 2;
  const resolvedSerial = serial && serial > 0 ? serial : getOfficialCodeSerial(petCode);
  const qrSrc = qrDataUrl || (await generateOfficialQrDataUrl(petCode, 600));
  const qrImg = await loadImage(qrSrc);

  // Clean white printable page background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  // Outer dashed cut guide for scissors / die-cut sticker
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 488, 0, Math.PI * 2);
  ctx.setLineDash([16, 12]);
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#B8A89A';
  ctx.stroke();
  ctx.restore();

  // Logo-palette outer rim (coral -> tangerine -> gold -> turquoise)
  const ringGrad = ctx.createLinearGradient(80, 80, size - 80, size - 80);
  ringGrad.addColorStop(0, '#D44A3A');
  ringGrad.addColorStop(0.35, '#F0833A');
  ringGrad.addColorStop(0.65, '#F2C14E');
  ringGrad.addColorStop(1, '#14857C');

  ctx.beginPath();
  ctx.arc(cx, cy, 456, 0, Math.PI * 2);
  ctx.fillStyle = ringGrad;
  ctx.fill();

  // Warm cream inner disk
  ctx.beginPath();
  ctx.arc(cx, cy, 424, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFBF6';
  ctx.fill();

  // Subtle inner hairline ring
  ctx.beginPath();
  ctx.arc(cx, cy, 408, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#E8D9C8';
  ctx.stroke();

  // Top brand header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0E6E68';
  ctx.font = '700 42px "Plus Jakarta Sans", "Inter", system-ui, sans-serif';
  ctx.fillText('HUELLITAS', cx, 166);

  ctx.fillStyle = '#D44A3A';
  ctx.font = '600 22px "Inter", system-ui, sans-serif';
  ctx.fillText('ESCANEAME SI ME PERDÍ', cx, 210);

  // Crisp white QR frame in center (high contrast for quick phone scanning)
  const qrBoxSize = 468;
  const qrX = cx - qrBoxSize / 2;
  const qrY = 246;
  ctx.save();
  drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 34);
  ctx.fillStyle = '#FFFBF6';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#0E6E68';
  ctx.stroke();
  ctx.clip();
  ctx.drawImage(qrImg, qrX + 18, qrY + 18, qrBoxSize - 36, qrBoxSize - 36);
  ctx.restore();

  // Pet name
  const cleanName = (petName || 'Mi mascota').trim().slice(0, 22);
  ctx.fillStyle = '#0E6E68';
  ctx.font = '700 44px "Plus Jakarta Sans", "Inter", system-ui, sans-serif';
  ctx.fillText(cleanName, cx, 766);

  // Official collar code pill
  ctx.save();
  const codeText = petCode.toUpperCase();
  const pillW = Math.min(460, Math.max(300, codeText.length * 24 + 54));
  const pillH = 54;
  drawRoundedRect(ctx, cx - pillW / 2, 804, pillW, pillH, 27);
  ctx.fillStyle = '#E0F4F1';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#9FD5CC';
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#0E6E68';
  ctx.font = '700 28px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(codeText, cx, 832);

  // Serial badge for the 5,000 official codes
  ctx.fillStyle = '#63564E';
  ctx.font = '600 21px "Inter", system-ui, sans-serif';
  if (resolvedSerial > 0) {
    ctx.fillText(
      `SERIE #${String(resolvedSerial).padStart(4, '0')} / ${TOTAL_OFFICIAL_CODES}`,
      cx,
      884
    );
  } else {
    ctx.fillText('IDENTIFICACIÓN OFICIAL', cx, 884);
  }

  return canvas.toDataURL('image/png');
}
