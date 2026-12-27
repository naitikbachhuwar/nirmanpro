import type { Bill, LedgerEntry, ShopProfile } from '../types/shop';
import { getDict } from './i18n';
import { buildWhatsAppChatUrl, formatDate, formatINR, formatNumber } from './format';
import type { BillPaymentStatus, PaymentReceiptBreakdown } from './shopLogic';

export function wrapTextLinesByMeasure(
  text: string,
  maxWidth: number,
  measure: (candidate: string) => number
): string[] {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  const pushLongWord = (word: string) => {
    let chunk = '';
    for (const ch of word) {
      const next = chunk + ch;
      if (chunk && measure(next) > maxWidth) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = next;
      }
    }
    if (chunk) current = chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
    } else if (!current) {
      pushLongWord(word);
    } else {
      lines.push(current);
      current = '';
      if (measure(word) <= maxWidth) {
        current = word;
      } else {
        pushLongWord(word);
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

const FONT_SANS = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Devanagari", sans-serif';
const FONT_MONO = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

function createMeasureCtx(): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  return ctx;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not create PNG image.'));
      },
      'image/png',
      1
    );
  });
}

function drawRedHeader(
  ctx: CanvasRenderingContext2D,
  shop: ShopProfile,
  width: number,
  padX: number,
  startY: number,
  badgeText?: string
): number {
  const dict = getDict(shop.language);
  const contentW = width - padX * 2;
  let y = startY;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#B91C1C';
  ctx.font = `600 18px ${FONT_SANS}`;
  ctx.fillText(dict.bill.shri, width / 2, y);
  y += 28;

  // Shop name banner
  ctx.font = `700 34px ${FONT_SANS}`;
  const nameLines = wrapTextLinesByMeasure(shop.name || 'Shop Name', contentW - 48, (s) => ctx.measureText(s).width);
  ctx.font = `500 18px ${FONT_SANS}`;
  const tagLines = shop.tagline
    ? wrapTextLinesByMeasure(shop.tagline, contentW - 48, (s) => ctx.measureText(s).width)
    : [];

  const bannerPadY = 18;
  const bannerH = bannerPadY * 2 + nameLines.length * 42 + (tagLines.length > 0 ? 8 + tagLines.length * 24 : 0);
  ctx.fillStyle = '#B91C1C';
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, bannerH, 6);
  ctx.fill();

  let ty = y + bannerPadY;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 34px ${FONT_SANS}`;
  for (const line of nameLines) {
    ctx.fillText(line, width / 2, ty);
    ty += 42;
  }
  if (tagLines.length > 0) {
    ty += 6;
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.font = `500 18px ${FONT_SANS}`;
    for (const line of tagLines) {
      ctx.fillText(line, width / 2, ty);
      ty += 24;
    }
  }
  y += bannerH + 14;

  const addr = [shop.address, shop.city].filter(Boolean).join(', ');
  if (addr) {
    ctx.fillStyle = '#374151';
    ctx.font = `500 18px ${FONT_SANS}`;
    const addrLines = wrapTextLinesByMeasure(addr, contentW, (s) => ctx.measureText(s).width);
    for (const line of addrLines) {
      ctx.fillText(line, width / 2, y);
      y += 24;
    }
  }

  const phones = [shop.phone1, shop.phone2].filter(Boolean).join(' / ');
  if (phones) {
    ctx.fillStyle = '#111827';
    ctx.font = `700 18px ${FONT_SANS}`;
    ctx.fillText(`${dict.bill.mobNo} ${phones}`, width / 2, y);
    y += 26;
  }

  if (badgeText) {
    y += 6;
    ctx.font = `700 17px ${FONT_SANS}`;
    const bw = Math.min(contentW, ctx.measureText(badgeText).width + 40);
    const bh = 34;
    const bx = (width - bw) / 2;
    ctx.fillStyle = '#F0FDF4';
    ctx.strokeStyle = '#15803D';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, y, bw, bh, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#166534';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, width / 2, y + bh / 2);
    ctx.textBaseline = 'top';
    y += bh + 8;
  }

  return y + 10;
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  shop: ShopProfile,
  width: number,
  padX: number,
  y: number
): void {
  const dict = getDict(shop.language);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  const rowY = y + 18;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#B91C1C';
  ctx.font = `700 19px ${FONT_SANS}`;
  ctx.fillText(dict.bill.thanks, padX, rowY + 18);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4B5563';
  ctx.font = `500 17px ${FONT_SANS}`;
  ctx.fillText(dict.bill.forShop, width - padX, rowY);

  ctx.fillStyle = '#111827';
  ctx.font = `700 20px ${FONT_SANS}`;
  ctx.fillText(`${shop.name}${shop.city ? `, ${shop.city}` : ''}`, width - padX, rowY + 24);
}

export async function renderBillImageBlob(
  shop: ShopProfile,
  bill: Bill,
  paymentStatus?: BillPaymentStatus
): Promise<Blob> {
  const dict = getDict(shop.language);
  const scale = 2;
  const width = 960;
  const padX = 48;
  const contentW = width - padX * 2;
  const mctx = createMeasureCtx();

  // Pre-measure table rows
  const colW = [64, contentW - 64 - 140 - 135 - 165, 140, 135, 165]; // Sr, Desc, Qty, Rate, Amount
  mctx.font = `600 19px ${FONT_SANS}`;
  const wrappedRows = bill.lines.map((l) => ({
    line: l,
    descLines: wrapTextLinesByMeasure(l.name, colW[1] - 24, (s) => mctx.measureText(s).width),
  }));
  const rowHeights = wrappedRows.map((r) => Math.max(46, r.descLines.length * 25 + 20));
  const minRows = 6;
  const blankCount = Math.max(0, minRows - bill.lines.length);
  const tableHeaderH = 46;
  const tableH = tableHeaderH + rowHeights.reduce((a, b) => a + b, 0) + blankCount * 40;

  mctx.font = `500 18px ${FONT_SANS}`;
  const noteLines = bill.notes
    ? wrapTextLinesByMeasure(`${dict.bill.noteLabel}: ${bill.notes}`, 460, (s) => mctx.measureText(s).width)
    : [];

  // Measure header first on scratch canvas to get exact height
  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = 400;
  const sctx = scratch.getContext('2d')!;
  const headerBottom = drawRedHeader(sctx, shop, width, padX, 36);

  const cancelledH = bill.status === 'cancelled' ? 56 : 0;
  const metaH = 104;
  const hasDueLater = Boolean(paymentStatus && paymentStatus.settledLater > 0.009 && bill.status === 'active');
  const totalsLeftH = (noteLines.length > 0 ? noteLines.length * 25 + 14 : 0) + 64;
  const totalsRightH =
    (bill.discount > 0 ? 64 : 0) +
    46 +
    (hasDueLater ? 66 : 0);
  const totalsBlockH = Math.max(totalsLeftH, totalsRightH);
  const footerH = 106;

  const totalHeight = headerBottom + cancelledH + metaH + 16 + tableH + 28 + totalsBlockH + 34 + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  // Outer card background & border
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, width - 24, totalHeight - 24);

  let y = drawRedHeader(ctx, shop, width, padX, 36);

  if (bill.status === 'cancelled') {
    ctx.strokeStyle = '#B91C1C';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(padX, y, contentW, 42);
    ctx.fillStyle = '#B91C1C';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 20px ${FONT_SANS}`;
    ctx.fillText(
      `CANCELLED BILL${bill.cancelReason ? ` — ${bill.cancelReason}` : ''}`,
      width / 2,
      y + 21
    );
    ctx.textBaseline = 'top';
    y += 56;
  }

  // Meta bar: Bill No & Date
  ctx.strokeStyle = '#9CA3AF';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 14;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = `700 19px ${FONT_SANS}`;
  const billNoLabel = `${dict.bill.billNo} `;
  ctx.fillText(billNoLabel, padX, y);
  const labelW = ctx.measureText(billNoLabel).width;
  ctx.font = `700 20px ${FONT_MONO}`;
  ctx.fillText(bill.no, padX + labelW, y);

  ctx.textAlign = 'right';
  ctx.font = `700 19px ${FONT_SANS}`;
  const dateText = formatDate(bill.date);
  ctx.font = `500 19px ${FONT_MONO}`;
  const dateW = ctx.measureText(dateText).width;
  ctx.fillText(dateText, width - padX, y);
  ctx.font = `700 19px ${FONT_SANS}`;
  ctx.fillText(`${dict.bill.dateLabel} `, width - padX - dateW - 6, y);

  y += 38;
  ctx.strokeStyle = '#9CA3AF';
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  // Customer row
  y += 14;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = `700 20px ${FONT_SANS}`;
  const custPrefix = `${dict.bill.customerPrefix} `;
  ctx.fillText(custPrefix, padX, y);
  const cpW = ctx.measureText(custPrefix).width;
  ctx.font = `600 20px ${FONT_SANS}`;
  const custStr = bill.customerPhone ? `${bill.customerName} (${bill.customerPhone})` : bill.customerName;
  ctx.fillText(custStr, padX + cpW, y, contentW - cpW);

  y += 38;
  ctx.strokeStyle = '#9CA3AF';
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 16;

  // Items Table
  const colX = [
    padX,
    padX + colW[0],
    padX + colW[0] + colW[1],
    padX + colW[0] + colW[1] + colW[2],
    padX + colW[0] + colW[1] + colW[2] + colW[3],
  ];

  // Table header
  ctx.fillStyle = '#FEF2F2';
  ctx.fillRect(padX, y, contentW, tableHeaderH);
  ctx.strokeStyle = '#374151';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(padX, y, contentW, tableH);

  ctx.fillStyle = '#7F1D1D';
  ctx.font = `700 18px ${FONT_SANS}`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(dict.bill.sr, colX[0] + colW[0] / 2, y + tableHeaderH / 2);
  ctx.textAlign = 'left';
  ctx.fillText(dict.bill.desc, colX[1] + 12, y + tableHeaderH / 2);
  ctx.textAlign = 'right';
  ctx.fillText(dict.bill.qty, colX[2] + colW[2] - 12, y + tableHeaderH / 2);
  ctx.fillText(dict.bill.rate, colX[3] + colW[3] - 12, y + tableHeaderH / 2);
  ctx.fillText(dict.bill.amount, colX[4] + colW[4] - 12, y + tableHeaderH / 2);

  // Vertical dividers
  for (let c = 1; c < colX.length; c++) {
    ctx.beginPath();
    ctx.moveTo(colX[c], y);
    ctx.lineTo(colX[c], y + tableH);
    ctx.stroke();
  }

  let rowY = y + tableHeaderH;
  ctx.beginPath();
  ctx.moveTo(padX, rowY);
  ctx.lineTo(width - padX, rowY);
  ctx.stroke();

  wrappedRows.forEach((row, idx) => {
    const rh = rowHeights[idx];
    ctx.fillStyle = '#111827';
    ctx.textBaseline = 'top';

    ctx.textAlign = 'center';
    ctx.font = `500 18px ${FONT_MONO}`;
    ctx.fillText(String(idx + 1), colX[0] + colW[0] / 2, rowY + 13);

    ctx.textAlign = 'left';
    ctx.font = `600 19px ${FONT_SANS}`;
    row.descLines.forEach((dl, li) => {
      ctx.fillText(dl, colX[1] + 12, rowY + 12 + li * 25);
    });

    ctx.textAlign = 'right';
    ctx.font = `500 18px ${FONT_SANS}`;
    ctx.fillText(`${formatNumber(row.line.qty)} ${row.line.unit}`, colX[2] + colW[2] - 12, rowY + 13);

    ctx.font = `500 18px ${FONT_MONO}`;
    ctx.fillText(formatNumber(row.line.rate, 2), colX[3] + colW[3] - 12, rowY + 13);

    ctx.font = `700 18px ${FONT_MONO}`;
    ctx.fillText(formatNumber(row.line.amount, 2), colX[4] + colW[4] - 12, rowY + 13);

    rowY += rh;
    ctx.beginPath();
    ctx.moveTo(padX, rowY);
    ctx.lineTo(width - padX, rowY);
    ctx.stroke();
  });

  for (let b = 0; b < blankCount; b++) {
    rowY += 40;
    if (b < blankCount - 1) {
      ctx.beginPath();
      ctx.moveTo(padX, rowY);
      ctx.lineTo(width - padX, rowY);
      ctx.stroke();
    }
  }

  // Totals & Payment Split
  let ty = y + tableH + 28;
  const leftW = 470;
  let ly = ty;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  if (noteLines.length > 0) {
    ctx.fillStyle = '#111827';
    ctx.font = `500 18px ${FONT_SANS}`;
    for (const nl of noteLines) {
      ctx.fillText(nl, padX, ly);
      ly += 25;
    }
    ly += 10;
  }

  ctx.font = `600 18px ${FONT_SANS}`;
  ctx.fillStyle = '#111827';
  const splitParts = [
    `${dict.bill.cashPaid}: ${formatINR(bill.cash)}`,
    `${dict.bill.upiPaid}: ${formatINR(bill.upi)}`,
  ];
  ctx.fillText(splitParts.join('   ·   '), padX, ly, leftW);
  ly += 28;
  ctx.fillStyle = bill.udhar > 0 ? '#B91C1C' : '#111827';
  ctx.font = `700 18px ${FONT_SANS}`;
  ctx.fillText(`${dict.bill.udharBal}: ${formatINR(bill.udhar)}`, padX, ly);

  // Right totals column
  const rxLeft = width - padX - 330;
  const rxRight = width - padX;
  let ry = ty;

  if (bill.discount > 0) {
    ctx.fillStyle = '#111827';
    ctx.font = `500 19px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(dict.bill.subtotal, rxLeft, ry);
    ctx.textAlign = 'right';
    ctx.font = `600 19px ${FONT_MONO}`;
    ctx.fillText(formatINR(bill.subtotal), rxRight, ry);
    ry += 30;

    ctx.fillStyle = '#15803D';
    ctx.font = `500 19px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText(dict.bill.discount, rxLeft, ry);
    ctx.textAlign = 'right';
    ctx.font = `600 19px ${FONT_MONO}`;
    ctx.fillText(`-${formatINR(bill.discount)}`, rxRight, ry);
    ry += 34;
  }

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(rxLeft, ry);
  ctx.lineTo(rxRight, ry);
  ctx.stroke();
  ry += 12;

  ctx.fillStyle = '#111827';
  ctx.font = `700 23px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(dict.bill.grandTotal, rxLeft, ry);
  ctx.textAlign = 'right';
  ctx.font = `700 23px ${FONT_MONO}`;
  ctx.fillText(formatINR(bill.total), rxRight, ry);
  ry += 34;

  if (hasDueLater && paymentStatus) {
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(rxLeft, ry + 4);
    ctx.lineTo(rxRight, ry + 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ry += 14;

    ctx.fillStyle = '#15803D';
    ctx.font = `700 18px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('Due Paid Later', rxLeft, ry);
    ctx.textAlign = 'right';
    ctx.font = `700 18px ${FONT_MONO}`;
    ctx.fillText(formatINR(paymentStatus.settledLater), rxRight, ry);
    ry += 26;

    const remDue = paymentStatus.remainingUdhar;
    ctx.fillStyle = remDue > 0.009 ? '#B45309' : '#15803D';
    ctx.font = `700 18px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    ctx.fillText('Updated Udhar Due', rxLeft, ry);
    ctx.textAlign = 'right';
    ctx.font = `700 18px ${FONT_MONO}`;
    ctx.fillText(remDue > 0.009 ? formatINR(remDue) : '₹0.00 (Settled)', rxRight, ry);
  }

  const footerY = ty + totalsBlockH + 34;
  drawFooter(ctx, shop, width, padX, footerY);

  return canvasToPngBlob(canvas);
}

export async function renderReceiptImageBlob(
  shop: ShopProfile,
  customerName: string,
  customerPhone: string,
  entry: LedgerEntry,
  breakdown: PaymentReceiptBreakdown
): Promise<Blob> {
  const dict = getDict(shop.language);
  const scale = 2;
  const width = 960;
  const padX = 48;
  const contentW = width - padX * 2;
  const modeLabel = (entry.mode || 'cash').toUpperCase();
  const receiptRef = entry.id.slice(0, 8).toUpperCase();
  const mctx = createMeasureCtx();

  const colW = [145, contentW - 145 - 150 - 155, 150, 155]; // Bill, Items, Paid, Due Left
  mctx.font = `500 18px ${FONT_SANS}`;
  const wrappedBills = breakdown.settledBills.map((sb) => ({
    sb,
    itemLines: wrapTextLinesByMeasure(sb.itemsSummary, colW[1] - 24, (s) => mctx.measureText(s).width),
  }));
  const rowHeights = wrappedBills.map((r) => Math.max(58, r.itemLines.length * 24 + 22));
  const tableHeaderH = 44;
  const billsSectionH =
    wrappedBills.length > 0
      ? 36 + tableHeaderH + rowHeights.reduce((a, b) => a + b, 0) + 24
      : 0;

  mctx.font = `500 18px ${FONT_SANS}`;
  const noteLines = entry.notes
    ? wrapTextLinesByMeasure(`${dict.bill.noteLabel}: ${entry.notes}`, contentW, (s) => mctx.measureText(s).width)
    : [];

  const scratch = document.createElement('canvas');
  scratch.width = width;
  scratch.height = 460;
  const sctx = scratch.getContext('2d')!;
  const headerBottom = drawRedHeader(sctx, shop, width, padX, 36, 'PAYMENT RECEIPT — DUE PAID');

  const metaH = 104;
  const summaryBoxH = 148;
  const notesH = noteLines.length > 0 ? noteLines.length * 25 + 22 : 0;
  const footerH = 106;
  const totalHeight = headerBottom + metaH + 18 + billsSectionH + summaryBoxH + notesH + 30 + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(12, 12, width - 24, totalHeight - 24);

  let y = drawRedHeader(ctx, shop, width, padX, 36, 'PAYMENT RECEIPT — DUE PAID');

  // Receipt meta
  ctx.strokeStyle = '#9CA3AF';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 14;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = `700 19px ${FONT_SANS}`;
  const recLabel = 'Receipt: ';
  ctx.fillText(recLabel, padX, y);
  const rlW = ctx.measureText(recLabel).width;
  ctx.font = `700 20px ${FONT_MONO}`;
  ctx.fillText(`#${receiptRef}`, padX + rlW, y);

  ctx.textAlign = 'right';
  ctx.font = `500 19px ${FONT_MONO}`;
  const dateText = formatDate(entry.date);
  const dateW = ctx.measureText(dateText).width;
  ctx.fillText(dateText, width - padX, y);
  ctx.font = `700 19px ${FONT_SANS}`;
  ctx.fillText(`${dict.bill.dateLabel} `, width - padX - dateW - 6, y);

  y += 38;
  ctx.strokeStyle = '#9CA3AF';
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  // Customer + mode badge
  y += 14;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#111827';
  ctx.font = `700 20px ${FONT_SANS}`;
  const cpText = `${dict.bill.customerPrefix} `;
  ctx.fillText(cpText, padX, y);
  const cpW = ctx.measureText(cpText).width;
  ctx.font = `600 20px ${FONT_SANS}`;
  const custText = customerPhone ? `${customerName} (${customerPhone})` : customerName;
  ctx.fillText(custText, padX + cpW, y, contentW - cpW - 110);

  ctx.fillStyle = '#F1F5F9';
  ctx.beginPath();
  ctx.roundRect(width - padX - 88, y - 4, 88, 30, 6);
  ctx.fill();
  ctx.fillStyle = '#172033';
  ctx.textAlign = 'center';
  ctx.font = `700 16px ${FONT_SANS}`;
  ctx.fillText(modeLabel, width - padX - 44, y + 3);

  y += 38;
  ctx.strokeStyle = '#9CA3AF';
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();

  y += 18;

  // Settled Bills table
  if (wrappedBills.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#374151';
    ctx.font = `700 16px ${FONT_SANS}`;
    ctx.fillText('BILLS & ITEMS SETTLED', padX, y);
    y += 30;

    const tableH = tableHeaderH + rowHeights.reduce((a, b) => a + b, 0);
    const colX = [
      padX,
      padX + colW[0],
      padX + colW[0] + colW[1],
      padX + colW[0] + colW[1] + colW[2],
    ];

    ctx.fillStyle = '#FEF2F2';
    ctx.fillRect(padX, y, contentW, tableHeaderH);
    ctx.strokeStyle = '#374151';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(padX, y, contentW, tableH);

    ctx.fillStyle = '#7F1D1D';
    ctx.font = `700 17px ${FONT_SANS}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText('Bill', colX[0] + 12, y + tableHeaderH / 2);
    ctx.fillText('Items', colX[1] + 12, y + tableHeaderH / 2);
    ctx.textAlign = 'right';
    ctx.fillText('Paid', colX[2] + colW[2] - 12, y + tableHeaderH / 2);
    ctx.fillText('Due Left', colX[3] + colW[3] - 12, y + tableHeaderH / 2);

    for (let c = 1; c < colX.length; c++) {
      ctx.beginPath();
      ctx.moveTo(colX[c], y);
      ctx.lineTo(colX[c], y + tableH);
      ctx.stroke();
    }

    let ry = y + tableHeaderH;
    ctx.beginPath();
    ctx.moveTo(padX, ry);
    ctx.lineTo(width - padX, ry);
    ctx.stroke();

    wrappedBills.forEach((row, idx) => {
      const rh = rowHeights[idx];
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#111827';
      ctx.font = `700 18px ${FONT_MONO}`;
      ctx.fillText(`#${row.sb.billNo}`, colX[0] + 12, ry + 11);
      ctx.fillStyle = '#4B5563';
      ctx.font = `500 14px ${FONT_SANS}`;
      ctx.fillText(formatDate(row.sb.billDate), colX[0] + 12, ry + 35);

      ctx.fillStyle = '#111827';
      ctx.font = `500 17px ${FONT_SANS}`;
      row.itemLines.forEach((il, li) => {
        ctx.fillText(il, colX[1] + 12, ry + 12 + li * 24);
      });

      ctx.textAlign = 'right';
      ctx.fillStyle = '#15803D';
      ctx.font = `700 18px ${FONT_MONO}`;
      ctx.fillText(formatINR(row.sb.amountApplied), colX[2] + colW[2] - 12, ry + 16);

      ctx.fillStyle = row.sb.remainingAfter > 0.009 ? '#B45309' : '#111827';
      ctx.font = `600 18px ${FONT_MONO}`;
      ctx.fillText(
        row.sb.remainingAfter > 0.009 ? formatINR(row.sb.remainingAfter) : 'Settled',
        colX[3] + colW[3] - 12,
        ry + 16
      );

      ry += rh;
      if (idx < wrappedBills.length - 1) {
        ctx.beginPath();
        ctx.moveTo(padX, ry);
        ctx.lineTo(width - padX, ry);
        ctx.stroke();
      }
    });

    y += tableH + 26;
  }

  // Balance summary box
  ctx.fillStyle = '#F8FAFC';
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(padX, y, contentW, summaryBoxH, 6);
  ctx.fill();
  ctx.stroke();

  let sy = y + 20;
  const sLeft = padX + 24;
  const sRight = width - padX - 24;
  ctx.textBaseline = 'top';

  ctx.fillStyle = '#4B5563';
  ctx.font = `500 19px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText('Previous Due Balance', sLeft, sy);
  ctx.textAlign = 'right';
  ctx.font = `600 19px ${FONT_MONO}`;
  ctx.fillText(formatINR(breakdown.previousBalance), sRight, sy);
  sy += 34;

  ctx.fillStyle = '#15803D';
  ctx.font = `700 22px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(`Amount Paid Now (${modeLabel})`, sLeft, sy);
  ctx.textAlign = 'right';
  ctx.font = `700 22px ${FONT_MONO}`;
  ctx.fillText(formatINR(breakdown.paidNow), sRight, sy);
  sy += 38;

  ctx.strokeStyle = '#94A3B8';
  ctx.beginPath();
  ctx.moveTo(sLeft, sy);
  ctx.lineTo(sRight, sy);
  ctx.stroke();
  sy += 14;

  ctx.fillStyle = '#111827';
  ctx.font = `700 20px ${FONT_SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText('Remaining Due Balance', sLeft, sy);
  ctx.fillStyle = breakdown.remainingBalance > 0.009 ? '#B45309' : '#15803D';
  ctx.textAlign = 'right';
  ctx.font = `700 20px ${FONT_MONO}`;
  ctx.fillText(
    breakdown.remainingBalance > 0.009 ? formatINR(breakdown.remainingBalance) : '₹0.00 (Settled)',
    sRight,
    sy
  );

  y += summaryBoxH + 22;

  if (noteLines.length > 0) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#111827';
    ctx.font = `500 18px ${FONT_SANS}`;
    for (const nl of noteLines) {
      ctx.fillText(nl, padX, y);
      y += 25;
    }
    y += 10;
  }

  drawFooter(ctx, shop, width, padX, y + 6);
  return canvasToPngBlob(canvas);
}

export function downloadPngBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function openExternalLink(url: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export type WhatsAppImageResult =
  | { ok: true; method: 'native_share' | 'clipboard_and_chat' | 'download_and_chat' }
  | { ok: false; cancelled: true };

export async function sendImageToWhatsApp(options: {
  blob: Blob;
  filename: string;
  title: string;
  text: string;
  phone: string;
}): Promise<WhatsAppImageResult> {
  const { blob, filename, title, text, phone } = options;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([blob], filename, { type: 'image/png' });
    const canShareFiles =
      typeof navigator.canShare === 'function' ? navigator.canShare({ files: [file] }) : false;
    if (canShareFiles) {
      try {
        await navigator.share({ files: [file], title, text });
        return { ok: true, method: 'native_share' };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return { ok: false, cancelled: true };
        }
        // Fallback below if share sheet fails unexpectedly
      }
    }
  }

  let copied = false;
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function' &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      copied = true;
    } catch {
      copied = false;
    }
  }

  downloadPngBlob(filename, blob);
  openExternalLink(buildWhatsAppChatUrl(phone));
  return { ok: true, method: copied ? 'clipboard_and_chat' : 'download_and_chat' };
}
