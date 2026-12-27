import type { ShopSnapshotData } from '../types/shop';
import { formatDate, formatINR, formatNumber } from './format';
import { computeReports, roundMoney } from './shopLogic';
import { wrapTextLinesByMeasure } from './billImage';

const PAGE_W = 1240;
const PAGE_H = 1754;
const PAD_X = 64;
const CONTENT_W = PAGE_W - PAD_X * 2;
const FOOTER_H = 56;
const CONTENT_BOTTOM = PAGE_H - FOOTER_H - 18;

const SANS_FONT = '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, -apple-system, sans-serif';
const MONO_FONT = '"JetBrains Mono", "Plus Jakarta Sans", "Noto Sans Devanagari", monospace';

interface PdfColumn {
  label: string;
  width: number;
  align?: 'left' | 'right';
  mono?: boolean;
}

interface PdfCell {
  text: string;
  color?: string;
  bold?: boolean;
}

export function buildAllReportsPdfFilename(from: string, to: string): string {
  const safeFrom = (from || 'start').replace(/[^0-9a-zA-Z_-]/g, '');
  const safeTo = (to || 'end').replace(/[^0-9a-zA-Z_-]/g, '');
  return `NirmanPro-All-Reports-${safeFrom}-to-${safeTo}.pdf`;
}

export async function downloadAllReportsPdf(params: {
  data: ShopSnapshotData;
  from: string;
  to: string;
}): Promise<{ pageCount: number; filename: string }> {
  const { data, from, to } = params;
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Proceed with fallback system fonts if font promise fails offline
    }
  }

  const rep = computeReports(data, from, to);
  const shopName = data.shop?.name || 'NirmanPro Shop Register';
  const shopPhones = [data.shop?.phone1, data.shop?.phone2].filter(Boolean).join(' / ');
  const shopSub = [shopPhones ? `Ph: ${shopPhones}` : '', data.shop?.address || '']
    .filter(Boolean)
    .join(' · ');
  const rangeLabel = `${formatDate(from)} – ${formatDate(to)}`;
  const generatedLabel = `Generated on ${new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  const pages: HTMLCanvasElement[] = [];
  let canvas!: HTMLCanvasElement;
  let ctx!: CanvasRenderingContext2D;
  let y = 0;

  const newPage = (isFirst: boolean) => {
    canvas = document.createElement('canvas');
    canvas.width = PAGE_W;
    canvas.height = PAGE_H;
    const c = canvas.getContext('2d');
    if (!c) throw new Error('Could not initialize PDF canvas renderer.');
    ctx = c;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, PAGE_W, PAGE_H);

    if (isFirst) {
      // Deep navy header block matching NirmanPro brand
      ctx.fillStyle = '#001840';
      ctx.fillRect(0, 0, PAGE_W, 134);
      ctx.fillStyle = '#FC6C00';
      ctx.fillRect(0, 134, PAGE_W, 6);

      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 32px ${SANS_FONT}`;
      ctx.fillText(shopName, PAD_X, 24);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = `500 18px ${SANS_FONT}`;
      ctx.fillText(
        shopSub ? `${shopSub}  ·  Complete Business Report (All 11 Topics)` : 'Complete Business Report (All 11 Topics)',
        PAD_X,
        66
      );

      ctx.fillStyle = '#93C5FD';
      ctx.font = `600 16px ${SANS_FONT}`;
      ctx.fillText(`Period: ${rangeLabel}`, PAD_X, 98);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#E2E8F0';
      ctx.font = `500 15px ${SANS_FONT}`;
      ctx.fillText(generatedLabel, PAGE_W - PAD_X, 98);
      ctx.textAlign = 'left';

      y = 164;
    } else {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(0, 0, PAGE_W, 68);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(0, 68, PAGE_W, 1);

      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#001840';
      ctx.font = `700 18px ${SANS_FONT}`;
      ctx.fillText(`${shopName} — Complete Business Report`, PAD_X, 34);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#64748B';
      ctx.font = `600 15px ${SANS_FONT}`;
      ctx.fillText(rangeLabel, PAGE_W - PAD_X, 34);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';

      y = 92;
    }
    pages.push(canvas);
  };

  const ensureSpace = (needed: number) => {
    if (y + needed > CONTENT_BOTTOM) {
      newPage(false);
    }
  };

  const drawSectionHeader = (num: number, title: string, subtitle: string) => {
    ensureSpace(88);
    ctx.fillStyle = '#FC6C00';
    ctx.fillRect(PAD_X, y + 4, 6, 44);

    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#001840';
    ctx.font = `700 22px ${SANS_FONT}`;
    ctx.fillText(`${num}. ${title}`, PAD_X + 18, y);

    ctx.fillStyle = '#64748B';
    ctx.font = `500 15px ${SANS_FONT}`;
    ctx.fillText(subtitle, PAD_X + 18, y + 29);

    y += 58;
  };

  const drawKpiGrid = (cards: Array<{ label: string; value: string; sub?: string; tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' }>, cols = 3) => {
    const gap = 16;
    const rows = Math.ceil(cards.length / cols);
    const cardW = (CONTENT_W - gap * (cols - 1)) / cols;
    const cardH = 88;
    const totalH = rows * cardH + (rows - 1) * gap;
    ensureSpace(totalH + 14);

    const toneStyles = {
      neutral: { bg: '#F8FAFC', border: '#E2E8F0', label: '#64748B', val: '#172033' },
      blue: { bg: '#EFF6FF', border: '#BFDBFE', label: '#1E40AF', val: '#1E3A8A' },
      green: { bg: '#F0FDF4', border: '#BBF7D0', label: '#166534', val: '#14532D' },
      amber: { bg: '#FFFBEB', border: '#FDE68A', label: '#92400E', val: '#78350F' },
      red: { bg: '#FEF2F2', border: '#FECACA', label: '#991B1B', val: '#B91C1C' },
    };

    cards.forEach((card, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const cx = PAD_X + c * (cardW + gap);
      const cy = y + r * (cardH + gap);
      const st = toneStyles[card.tone || 'neutral'];

      ctx.fillStyle = st.bg;
      ctx.strokeStyle = st.border;
      ctx.lineWidth = 1.5;
      roundRect(ctx, cx, cy, cardW, cardH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = st.label;
      ctx.font = `600 14px ${SANS_FONT}`;
      ctx.fillText(card.label, cx + 16, cy + 14);

      ctx.fillStyle = st.val;
      ctx.font = `700 24px ${MONO_FONT}`;
      ctx.fillText(card.value, cx + 16, cy + 38);

      if (card.sub) {
        ctx.fillStyle = '#64748B';
        ctx.font = `500 12px ${SANS_FONT}`;
        ctx.fillText(card.sub, cx + 16, cy + 68);
      }
    });

    y += totalH + 18;
  };

  const drawTable = (
    columns: PdfColumn[],
    rows: PdfCell[][],
    emptyMessage: string,
    totalsRow?: PdfCell[]
  ) => {
    const tableHeadH = 38;
    const lineH = 21;
    const cellPadY = 9;
    const cellPadX = 10;

    const drawHeaderRow = () => {
      ctx.fillStyle = '#EEF2F7';
      ctx.fillRect(PAD_X, y, CONTENT_W, tableHeadH);
      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(PAD_X, y + tableHeadH - 1, CONTENT_W, 1.5);

      let x = PAD_X;
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 14px ${SANS_FONT}`;
      for (const col of columns) {
        if (col.align === 'right') {
          ctx.textAlign = 'right';
          ctx.fillText(col.label, x + col.width - cellPadX, y + tableHeadH / 2);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(col.label, x + cellPadX, y + tableHeadH / 2);
        }
        x += col.width;
      }
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      y += tableHeadH;
    };

    ensureSpace(tableHeadH + 46);
    drawHeaderRow();

    if (rows.length === 0) {
      ctx.fillStyle = '#F8FAFC';
      ctx.fillRect(PAD_X, y, CONTENT_W, 44);
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(PAD_X, y + 43, CONTENT_W, 1);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748B';
      ctx.font = `500 15px ${SANS_FONT}`;
      ctx.fillText(emptyMessage, PAD_X + CONTENT_W / 2, y + 22);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      y += 58;
      return;
    }

    const renderRow = (cells: PdfCell[], rowIndex: number, isTotal = false) => {
      const wrappedCols = cells.map((cell, ci) => {
        const col = columns[ci];
        ctx.font = `${cell.bold || isTotal ? 700 : 500} 14px ${col.mono ? MONO_FONT : SANS_FONT}`;
        const maxW = Math.max(40, col.width - cellPadX * 2);
        return wrapTextLinesByMeasure(cell.text || '—', maxW, (s) => ctx.measureText(s).width);
      });
      const maxLines = Math.max(1, ...wrappedCols.map((lines) => lines.length));
      const rowH = maxLines * lineH + cellPadY * 2;

      if (y + rowH > CONTENT_BOTTOM) {
        newPage(false);
        drawHeaderRow();
      }

      if (isTotal) {
        ctx.fillStyle = '#EFF6FF';
        ctx.fillRect(PAD_X, y, CONTENT_W, rowH);
        ctx.fillStyle = '#93C5FD';
        ctx.fillRect(PAD_X, y, CONTENT_W, 1.5);
        ctx.fillRect(PAD_X, y + rowH - 1.5, CONTENT_W, 1.5);
      } else {
        ctx.fillStyle = rowIndex % 2 === 1 ? '#FAFBFD' : '#FFFFFF';
        ctx.fillRect(PAD_X, y, CONTENT_W, rowH);
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(PAD_X, y + rowH - 1, CONTENT_W, 1);
      }

      let x = PAD_X;
      ctx.textBaseline = 'top';
      for (let ci = 0; ci < columns.length; ci++) {
        const col = columns[ci];
        const cell = cells[ci];
        const lines = wrappedCols[ci];
        ctx.font = `${cell.bold || isTotal ? 700 : 500} 14px ${col.mono ? MONO_FONT : SANS_FONT}`;
        ctx.fillStyle = cell.color || (isTotal ? '#001840' : '#1E293B');
        lines.forEach((line, li) => {
          const ly = y + cellPadY + li * lineH;
          if (col.align === 'right') {
            ctx.textAlign = 'right';
            ctx.fillText(line, x + col.width - cellPadX, ly);
          } else {
            ctx.textAlign = 'left';
            ctx.fillText(line, x + cellPadX, ly);
          }
        });
        x += col.width;
      }
      ctx.textAlign = 'left';
      y += rowH;
    };

    rows.forEach((row, idx) => renderRow(row, idx, false));
    if (totalsRow) {
      renderRow(totalsRow, rows.length, true);
    }
    y += 22;
  };

  // Start Page 1
  newPage(true);

  const totalCustomerDue = roundMoney(rep.customerDues.reduce((s, d) => s + d.balance, 0));
  const totalSupplierDue = roundMoney(rep.supplierDues.reduce((s, d) => s + d.balance, 0));
  const totalCollected = roundMoney(rep.collectedCash + rep.collectedUpi);

  // Executive Overview
  drawKpiGrid(
    [
      { label: 'Total Sales (Bills)', value: formatINR(rep.salesTotal), sub: `${rep.activeBills.length} active bill(s)`, tone: 'blue' },
      { label: 'Cash + UPI Collected', value: formatINR(totalCollected), sub: `Cash ${formatINR(rep.collectedCash)} · UPI ${formatINR(rep.collectedUpi)}`, tone: 'green' },
      { label: 'Estimated Profit', value: formatINR(rep.estimatedProfit), sub: `After item cost & expenses`, tone: rep.estimatedProfit >= 0 ? 'green' : 'red' },
      { label: 'Customer Dues (To Collect)', value: formatINR(totalCustomerDue), sub: `${rep.customerDues.length} customer(s) owe`, tone: totalCustomerDue > 0 ? 'amber' : 'neutral' },
      { label: 'Supplier Dues (To Pay)', value: formatINR(totalSupplierDue), sub: `${rep.supplierDues.length} supplier(s) due`, tone: totalSupplierDue > 0 ? 'red' : 'neutral' },
      { label: 'Current Stock Value', value: formatINR(rep.stockValueSell), sub: `Cost value: ${formatINR(rep.stockValueCost)}`, tone: 'neutral' },
    ],
    3
  );

  if (rep.cancelledBills.length > 0) {
    ensureSpace(44);
    ctx.fillStyle = '#FEF2F2';
    ctx.strokeStyle = '#FECACA';
    ctx.lineWidth = 1;
    roundRect(ctx, PAD_X, y, CONTENT_W, 34, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#B91C1C';
    ctx.font = `600 14px ${SANS_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `Note: ${rep.cancelledBills.length} cancelled bill(s) in this period are excluded from all sales, profit, and stock totals.`,
      PAD_X + 14,
      y + 17
    );
    ctx.textBaseline = 'top';
    y += 48;
  }

  // Topic 1: Daily Day Book (Roznam)
  drawSectionHeader(1, 'Daily Day Book (Roznam)', 'Every bill, customer receipt, purchase, supplier payout, and expense in date order.');
  drawTable(
    [
      { label: 'Date', width: 135 },
      { label: 'Particulars', width: 517 },
      { label: 'Cash +/-', width: 150, align: 'right', mono: true },
      { label: 'UPI +/-', width: 150, align: 'right', mono: true },
      { label: 'Amount', width: 160, align: 'right', mono: true },
    ],
    rep.dayBook.map((row) => [
      { text: formatDate(row.date) },
      { text: row.label },
      { text: row.cashDelta !== 0 ? formatINR(row.cashDelta) : '—', color: row.cashDelta < 0 ? '#B91C1C' : '#15803D' },
      { text: row.upiDelta !== 0 ? formatINR(row.upiDelta) : '—', color: row.upiDelta < 0 ? '#B91C1C' : '#1D4ED8' },
      { text: formatINR(row.amount), bold: true },
    ]),
    'No day book entries in this period.'
  );

  // Topic 2: Sales (By Item + By Customer)
  drawSectionHeader(2, 'Sales Report', 'Active sale and rental bills broken down by item and by customer.');
  drawKpiGrid(
    [
      { label: 'Total Sales', value: formatINR(rep.salesTotal), tone: 'blue' },
      { label: 'Cash on Bills', value: formatINR(rep.salesCash), tone: 'green' },
      { label: 'UPI on Bills', value: formatINR(rep.salesUpi), tone: 'blue' },
      { label: 'Udhar Given', value: formatINR(rep.salesUdhar), tone: 'amber' },
    ],
    4
  );
  drawTable(
    [
      { label: 'Item / Service', width: 472 },
      { label: 'Quantity Sold', width: 200, align: 'right', mono: true },
      { label: 'Est. Item Cost', width: 220, align: 'right', mono: true },
      { label: 'Sales Revenue', width: 220, align: 'right', mono: true },
    ],
    rep.byItem.map((it) => [
      { text: it.name, bold: true },
      { text: `${formatNumber(it.qty)} ${it.unit}` },
      { text: formatINR(it.cost) },
      { text: formatINR(it.revenue), bold: true },
    ]),
    'No items sold in this period.',
    rep.byItem.length > 0
      ? [
          { text: 'Total Sales by Item', bold: true },
          { text: `${rep.byItem.length} item(s)`, bold: true },
          { text: formatINR(rep.cogsTotal), bold: true },
          { text: formatINR(rep.salesTotal), bold: true },
        ]
      : undefined
  );
  if (rep.byCustomer.length > 0) {
    drawTable(
      [
        { label: 'Customer (Sales Breakdown)', width: 692 },
        { label: 'Bills', width: 160, align: 'right', mono: true },
        { label: 'Total Billed', width: 260, align: 'right', mono: true },
      ],
      rep.byCustomer.map((c) => [
        { text: c.name, bold: true },
        { text: String(c.billCount) },
        { text: formatINR(c.amount), bold: true },
      ]),
      'No customer bills in this period.'
    );
  }

  // Topic 3: Collections
  drawSectionHeader(3, 'Collections Summary', 'Money actually received in cash and UPI from bills and udhar payments.');
  drawKpiGrid(
    [
      { label: 'Cash Collected', value: formatINR(rep.collectedCash), tone: 'green' },
      { label: 'UPI Collected', value: formatINR(rep.collectedUpi), tone: 'blue' },
      { label: 'Total Cash + UPI In', value: formatINR(totalCollected), tone: 'green' },
      { label: 'Udhar Given (Unpaid)', value: formatINR(rep.salesUdhar), tone: 'amber' },
    ],
    4
  );

  // Topic 4: Customer Dues
  drawSectionHeader(4, 'Customer Dues (Udhar Receivable)', 'Customers who currently owe money to the shop, sorted highest balance first.');
  drawTable(
    [
      { label: 'Customer Name', width: 452 },
      { label: 'Phone', width: 220, mono: true },
      { label: 'Oldest Unpaid Bill', width: 220 },
      { label: 'Balance Due', width: 220, align: 'right', mono: true },
    ],
    rep.customerDues.map((d) => [
      { text: d.customer.name, bold: true },
      { text: d.customer.phone || '—' },
      { text: d.oldestUnpaidDate ? formatDate(d.oldestUnpaidDate) : '—' },
      { text: formatINR(d.balance), color: '#B45309', bold: true },
    ]),
    'All customers are settled (₹0 due).',
    rep.customerDues.length > 0
      ? [
          { text: `Total Receivable (${rep.customerDues.length} customers)`, bold: true },
          { text: '' },
          { text: '' },
          { text: formatINR(totalCustomerDue), color: '#B45309', bold: true },
        ]
      : undefined
  );

  // Topic 5: Supplier Dues
  drawSectionHeader(5, 'Supplier Dues (Payable)', 'Suppliers the shop owes money to, sorted highest payable first.');
  drawTable(
    [
      { label: 'Supplier Name', width: 452 },
      { label: 'Phone', width: 220, mono: true },
      { label: 'Last Payment Date', width: 220 },
      { label: 'Amount Payable', width: 220, align: 'right', mono: true },
    ],
    rep.supplierDues.map((d) => [
      { text: d.supplier.name, bold: true },
      { text: d.supplier.phone || '—' },
      { text: d.lastPaymentDate ? formatDate(d.lastPaymentDate) : '—' },
      { text: formatINR(d.balance), color: '#B91C1C', bold: true },
    ]),
    'No supplier dues pending (₹0 payable).',
    rep.supplierDues.length > 0
      ? [
          { text: `Total Payable (${rep.supplierDues.length} suppliers)`, bold: true },
          { text: '' },
          { text: '' },
          { text: formatINR(totalSupplierDue), color: '#B91C1C', bold: true },
        ]
      : undefined
  );

  // Topic 6: Stock Valuation
  drawSectionHeader(6, 'Stock Valuation (Current)', 'Active inventory valued at purchase cost and selling price.');
  const activeItems = data.items.filter((i) => i.active);
  drawTable(
    [
      { label: 'Product', width: 452 },
      { label: 'Current Qty', width: 200, align: 'right', mono: true },
      { label: 'Value at Cost', width: 230, align: 'right', mono: true },
      { label: 'Value at Sell Price', width: 230, align: 'right', mono: true },
    ],
    activeItems.map((i) => [
      { text: i.name, bold: true },
      { text: `${formatNumber(i.qty)} ${i.unit}`, color: i.qty <= 0 ? '#B91C1C' : i.qty <= i.lowLevel ? '#B45309' : '#1E293B' },
      { text: formatINR(Math.max(0, i.qty) * i.costPrice) },
      { text: formatINR(Math.max(0, i.qty) * i.sellPrice), color: '#15803D', bold: true },
    ]),
    'No active products in catalog.',
    activeItems.length > 0
      ? [
          { text: `Total Stock (${activeItems.length} products)`, bold: true },
          { text: '' },
          { text: formatINR(rep.stockValueCost), bold: true },
          { text: formatINR(rep.stockValueSell), color: '#15803D', bold: true },
        ]
      : undefined
  );

  // Topic 7: Stock Movement
  drawSectionHeader(7, 'Stock Movement', 'Opening stock, incoming purchases/returns, outgoing sales, and closing stock for this period.');
  drawTable(
    [
      { label: 'Product', width: 432 },
      { label: 'Opening', width: 170, align: 'right', mono: true },
      { label: 'In (+)', width: 170, align: 'right', mono: true },
      { label: 'Out (-)', width: 170, align: 'right', mono: true },
      { label: 'Closing', width: 170, align: 'right', mono: true },
    ],
    rep.stockMovementSummary.map((r) => [
      { text: `${r.item.name} (${r.item.unit})`, bold: true },
      { text: formatNumber(r.opening) },
      { text: `+${formatNumber(r.inQty)}`, color: '#15803D' },
      { text: `-${formatNumber(r.outQty)}`, color: '#B91C1C' },
      { text: formatNumber(r.closing), bold: true },
    ]),
    'No stock movements recorded.'
  );

  // Topic 8: Purchases
  drawSectionHeader(8, 'Purchases by Supplier', 'Total stock purchases and amounts paid at purchase in this period.');
  drawTable(
    [
      { label: 'Supplier Name', width: 512 },
      { label: 'Purchases', width: 160, align: 'right', mono: true },
      { label: 'Total Purchased', width: 220, align: 'right', mono: true },
      { label: 'Paid at Purchase', width: 220, align: 'right', mono: true },
    ],
    rep.bySupplier.map((s) => [
      { text: s.name, bold: true },
      { text: String(s.count) },
      { text: formatINR(s.total), bold: true },
      { text: formatINR(s.paid), color: '#15803D' },
    ]),
    'No purchases recorded in this period.',
    rep.bySupplier.length > 0
      ? [
          { text: 'Total Purchases', bold: true },
          { text: String(rep.rangePurchases.length), bold: true },
          { text: formatINR(rep.purchasesTotal), bold: true },
          { text: formatINR(roundMoney(rep.bySupplier.reduce((s, x) => s + x.paid, 0))), color: '#15803D', bold: true },
        ]
      : undefined
  );

  // Topic 9: Rental Income
  drawSectionHeader(9, 'Machine Rental Income & Expenses', 'Hours worked, utilisation, rental income, machine expenses, and open udhar.');
  drawTable(
    [
      { label: 'Machine', width: 312 },
      { label: 'Rentals', width: 100, align: 'right', mono: true },
      { label: 'Hours', width: 120, align: 'right', mono: true },
      { label: 'Util %', width: 100, align: 'right', mono: true },
      { label: 'Income', width: 160, align: 'right', mono: true },
      { label: 'Expenses', width: 160, align: 'right', mono: true },
      { label: 'Open Udhar', width: 160, align: 'right', mono: true },
    ],
    rep.byMachine.map((m) => [
      { text: m.name, bold: true },
      { text: String(m.rentalCount) },
      { text: formatNumber(m.hours, 2) },
      { text: `${m.utilisationPct}%` },
      { text: formatINR(m.income), color: '#15803D', bold: true },
      { text: formatINR(m.expenses), color: '#B91C1C' },
      { text: formatINR(m.openUdhar), color: m.openUdhar > 0 ? '#B45309' : '#64748B' },
    ]),
    'No machines configured.'
  );

  // Topic 10: Operating Expenses
  drawSectionHeader(10, 'Operating Expenses by Category', 'Shop and machine operating expenses grouped by category.');
  drawTable(
    [
      { label: 'Expense Category', width: 652 },
      { label: 'Entries', width: 180, align: 'right', mono: true },
      { label: 'Total Amount', width: 280, align: 'right', mono: true },
    ],
    rep.byExpenseType.map((e) => [
      { text: e.name, bold: true },
      { text: String(e.count) },
      { text: formatINR(e.amount), color: '#B91C1C', bold: true },
    ]),
    'No expenses recorded in this period.',
    rep.byExpenseType.length > 0
      ? [
          { text: 'Total Operating Expenses', bold: true },
          { text: String(rep.rangeExpenses.length), bold: true },
          { text: formatINR(rep.expensesTotal), color: '#B91C1C', bold: true },
        ]
      : undefined
  );

  // Topic 11: Profit Estimate
  drawSectionHeader(11, 'Profit Estimate (Non-Audited)', 'Sales minus item cost of goods sold minus operating expenses.');
  drawKpiGrid(
    [
      { label: 'Total Sales', value: formatINR(rep.salesTotal), tone: 'blue' },
      { label: 'Item Cost (COGS)', value: formatINR(rep.cogsTotal), tone: 'neutral' },
      { label: 'Operating Expenses', value: formatINR(rep.expensesTotal), tone: 'red' },
      { label: 'Estimated Profit', value: formatINR(rep.estimatedProfit), tone: rep.estimatedProfit >= 0 ? 'green' : 'red' },
    ],
    4
  );
  drawTable(
    [
      { label: 'Month', width: 232, mono: true },
      { label: 'Sales', width: 220, align: 'right', mono: true },
      { label: 'Item Cost', width: 220, align: 'right', mono: true },
      { label: 'Expenses', width: 220, align: 'right', mono: true },
      { label: 'Est. Profit', width: 220, align: 'right', mono: true },
    ],
    rep.monthlyProfit.map((m) => [
      { text: m.month, bold: true },
      { text: formatINR(m.sales) },
      { text: formatINR(m.cost) },
      { text: formatINR(m.expenses) },
      { text: formatINR(m.profit), color: m.profit >= 0 ? '#15803D' : '#B91C1C', bold: true },
    ]),
    'No monthly activity in this period.'
  );

  // Stamp page numbers & footer on every page
  const totalPages = pages.length;
  pages.forEach((pCanvas, idx) => {
    const pCtx = pCanvas.getContext('2d');
    if (!pCtx) return;
    pCtx.fillStyle = '#E2E8F0';
    pCtx.fillRect(PAD_X, PAGE_H - FOOTER_H, CONTENT_W, 1);
    pCtx.textBaseline = 'middle';
    pCtx.font = `500 13px ${SANS_FONT}`;
    pCtx.fillStyle = '#64748B';
    pCtx.textAlign = 'left';
    pCtx.fillText(`${shopName} · All-in-One Business Report (${rangeLabel})`, PAD_X, PAGE_H - FOOTER_H / 2);
    pCtx.textAlign = 'right';
    pCtx.fillStyle = '#001840';
    pCtx.font = `700 13px ${SANS_FONT}`;
    pCtx.fillText(`Page ${idx + 1} of ${totalPages}`, PAGE_W - PAD_X, PAGE_H - FOOTER_H / 2);
  });

  // Assemble multi-page A4 PDF
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  pages.forEach((pCanvas, idx) => {
    if (idx > 0) doc.addPage('a4', 'portrait');
    const dataUrl = pCanvas.toDataURL('image/png');
    doc.addImage(dataUrl, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
  });

  const filename = buildAllReportsPdfFilename(from, to);
  doc.save(filename);
  return { pageCount: totalPages, filename };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
