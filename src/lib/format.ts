import type { Bill, ShopProfile } from '../types/shop';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatINR(value: number, showDecimals = true): string {
  const num = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(Math.abs(num));
  return `${num < 0 ? '-' : ''}₹${formatted}`;
}

export function formatNumber(value: number, maxDecimals = 2): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(num);
}

export function formatDate(isoOrYmd?: string): string {
  if (!isoOrYmd) return '—';
  const ymd = isoOrYmd.slice(0, 10);
  const parts = ymd.split('-');
  if (parts.length !== 3) return isoOrYmd;
  const year = Number(parts[0]);
  const month = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  if (!Number.isFinite(year) || month < 0 || month > 11 || !Number.isFinite(day)) return isoOrYmd;
  return `${String(day).padStart(2, '0')} ${MONTHS[month]} ${year}`;
}

export function formatDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const day = String(d.getDate()).padStart(2, '0');
  const mon = MONTHS[d.getMonth()];
  const yr = d.getFullYear();
  let hr = d.getHours();
  const min = String(d.getMinutes()).padStart(2, '0');
  const ampm = hr >= 12 ? 'PM' : 'AM';
  hr = hr % 12 || 12;
  return `${day} ${mon} ${yr}, ${hr}:${min} ${ampm}`;
}

export function todayYmd(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function toLocalDateTimeInput(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildWhatsAppChatUrl(phone: string): string {
  const digits = phone.replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? `https://wa.me/91${digits}` : 'https://wa.me/';
}

export function buildWhatsAppBillUrl(shop: ShopProfile, bill: Bill): string {
  const digits = bill.customerPhone.replace(/\D/g, '').slice(-10);
  const itemsText = bill.lines
    .map((l, i) => `${i + 1}. ${l.name} (${formatNumber(l.qty)} ${l.unit} x ${formatINR(l.rate)}) = ${formatINR(l.amount)}`)
    .join('\n');
  const lines = [
    `*${shop.name}*${shop.city ? ` — ${shop.city}` : ''}`,
    `Bill No: ${bill.no} | Date: ${formatDate(bill.date)}`,
    `Customer: ${bill.customerName}`,
    bill.status === 'cancelled' ? `STATUS: CANCELLED (${bill.cancelReason || ''})` : '',
    '',
    itemsText,
    '',
    bill.discount > 0 ? `Subtotal: ${formatINR(bill.subtotal)}\nDiscount: ${formatINR(bill.discount)}` : '',
    `*Total: ${formatINR(bill.total)}*`,
    `Cash: ${formatINR(bill.cash)} | UPI: ${formatINR(bill.upi)} | Udhar: ${formatINR(bill.udhar)}`,
    bill.notes ? `Note: ${bill.notes}` : '',
    '',
    `Thank you!`,
  ].filter(Boolean);
  const encoded = encodeURIComponent(lines.join('\n'));
  return digits.length === 10 ? `https://wa.me/91${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function buildWhatsAppStatementUrl(
  shop: ShopProfile,
  partyName: string,
  phone: string,
  balance: number,
  summaryText: string
): string {
  const digits = phone.replace(/\D/g, '').slice(-10);
  const msg = encodeURIComponent(
    `*${shop.name}*${shop.city ? ` — ${shop.city}` : ''}\nAccount Statement for ${partyName}\n\n${summaryText}\n\n*Current Balance Due: ${formatINR(balance)}*`
  );
  return digits.length === 10 ? `https://wa.me/91${digits}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

export function buildWhatsAppReceiptUrl(
  shop: ShopProfile,
  customerName: string,
  phone: string,
  receiptDate: string,
  mode: string,
  paidNow: number,
  previousBalance: number,
  remainingBalance: number,
  settledBills: Array<{ billNo: string; itemsSummary: string; amountApplied: number; remainingAfter: number }>,
  notes?: string
): string {
  const digits = phone.replace(/\D/g, '').slice(-10);
  const billLines = settledBills.map((sb) =>
    `- Bill #${sb.billNo} (${sb.itemsSummary}): Paid ${formatINR(sb.amountApplied)}${sb.remainingAfter > 0.009 ? ` · Due ${formatINR(sb.remainingAfter)}` : ' · Settled'}`
  );
  const lines = [
    `*${shop.name}*${shop.city ? ` — ${shop.city}` : ''}`,
    `*PAYMENT RECEIPT (DUE PAID)*`,
    `Date: ${formatDate(receiptDate)} | Mode: ${mode.toUpperCase()}`,
    `Customer: ${customerName}`,
    '',
    `Previous Due: ${formatINR(previousBalance)}`,
    `*Amount Paid Now: ${formatINR(paidNow)}*`,
    `Remaining Due: ${formatINR(remainingBalance)}`,
    billLines.length > 0 ? '\n*Settled Bills:*\n' + billLines.join('\n') : '',
    notes ? `\nNote: ${notes}` : '',
    '',
    `Thank you!`,
  ].filter(Boolean);
  const encoded = encodeURIComponent(lines.join('\n'));
  return digits.length === 10 ? `https://wa.me/91${digits}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

export function downloadFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreateDeviceId(): string {
  const key = 'nirmanpro_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing && /^[a-zA-Z0-9_-]+$/.test(existing)) return existing;
    const created = `dev-${generateUuid().slice(0, 8)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `dev-${generateUuid().slice(0, 8)}`;
  }
}
