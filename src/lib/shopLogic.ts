import type {
  AttentionItem,
  Bill,
  BillBlock,
  BillLine,
  Customer,
  Expense,
  Item,
  LedgerEntry,
  Machine,
  MemberRole,
  NavSection,
  Purchase,
  Rental,
  ShopInvite,
  ShopMember,
  ShopSnapshotData,
  StockMovement,
  Supplier,
} from '../types/shop';
import { WALK_IN_ID } from '../types/shop';

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function isValidIndianMobile(phone: string): boolean {
  const trimmed = phone.trim();
  if (!trimmed) return false;
  const digits = trimmed.replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(local);
}

export function sanitizeText(value: string, maxLength: number, allowNewlines = false): string {
  const cleaned = allowNewlines
    ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    : value.replace(/[\u0000-\u001F\u007F]/g, ' ');
  return cleaned.trim().slice(0, maxLength);
}

export const SESSION_OFFLINE_MAX_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_SIGNIN_MAX_MS = 30 * 24 * 60 * 60 * 1000;

export function isSessionExpired(params: {
  lastSignInAt: string | null;
  lastOnlineAt: string | null;
  isOnline: boolean;
  nowMs?: number;
}): { expired: boolean; reason?: 'offline_7d' | 'signin_30d' } {
  const now = params.nowMs ?? Date.now();
  if (params.lastSignInAt) {
    const signInMs = new Date(params.lastSignInAt).getTime();
    if (Number.isFinite(signInMs) && now - signInMs > SESSION_SIGNIN_MAX_MS) {
      return { expired: true, reason: 'signin_30d' };
    }
  }
  if (!params.isOnline && params.lastOnlineAt) {
    const onlineMs = new Date(params.lastOnlineAt).getTime();
    if (Number.isFinite(onlineMs) && now - onlineMs > SESSION_OFFLINE_MAX_MS) {
      return { expired: true, reason: 'offline_7d' };
    }
  }
  return { expired: false };
}

export function isValidLineArray(lines: BillLine[]): string | null {
  if (lines.length === 0) return 'Add at least one item to the bill.';
  for (const line of lines) {
    if (!line.name.trim()) return 'Every line needs an item name.';
    if (!Number.isFinite(line.qty) || line.qty <= 0) return `Quantity for "${line.name}" must be greater than zero.`;
    if (!Number.isFinite(line.rate) || line.rate < 0) return `Rate for "${line.name}" cannot be negative.`;
  }
  return null;
}

export function calculateBillTotals(lines: BillLine[], discountInput: number) {
  const normalizedLines = lines.map((line) => ({
    ...line,
    qty: roundMoney(line.qty),
    rate: roundMoney(line.rate),
    cost: roundMoney(line.cost),
    amount: roundMoney(line.qty * line.rate),
  }));
  const subtotal = roundMoney(normalizedLines.reduce((sum, l) => sum + l.amount, 0));
  const discount = roundMoney(Math.max(0, Math.min(discountInput || 0, subtotal)));
  const total = roundMoney(Math.max(0, subtotal - discount));
  return { lines: normalizedLines, subtotal, discount, total };
}

export function validatePaymentSplit(params: {
  total: number;
  cash: number;
  upi: number;
  customerId: string;
}): { ok: true; cash: number; upi: number; udhar: number } | { ok: false; error: string } {
  const total = roundMoney(Math.max(0, params.total));
  const cash = roundMoney(Math.max(0, params.cash || 0));
  const upi = roundMoney(Math.max(0, params.upi || 0));
  if (cash < 0 || upi < 0) {
    return { ok: false, error: 'Cash and UPI amounts cannot be negative.' };
  }
  if (roundMoney(cash + upi) > roundMoney(total + 0.001)) {
    return { ok: false, error: 'Cash plus UPI cannot exceed the bill total.' };
  }
  const udhar = roundMoney(Math.max(0, total - cash - upi));
  if (udhar > 0 && (!params.customerId || params.customerId === WALK_IN_ID)) {
    return { ok: false, error: 'Choose a named customer when there is an udhar (credit) balance.' };
  }
  return { ok: true, cash, upi, udhar };
}

export function calculateRentalHours(params: {
  startAt: string;
  endAt: string;
  meterStart?: number;
  meterEnd?: number;
}): { hours: number; basis: 'meter' | 'time' } {
  if (
    typeof params.meterStart === 'number' &&
    typeof params.meterEnd === 'number' &&
    Number.isFinite(params.meterStart) &&
    Number.isFinite(params.meterEnd) &&
    params.meterEnd > params.meterStart
  ) {
    return { hours: roundMoney(params.meterEnd - params.meterStart), basis: 'meter' };
  }
  const startMs = new Date(params.startAt).getTime();
  const endMs = new Date(params.endAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { hours: 0, basis: 'time' };
  }
  return { hours: roundMoney((endMs - startMs) / (1000 * 60 * 60)), basis: 'time' };
}

export function getRentalBillId(rentalId: string): string {
  return `rent_${rentalId}`;
}

export function isMachineBusy(machineId: string, rentals: Rental[]): boolean {
  return rentals.some((r) => r.machineId === machineId && r.status === 'open');
}

export function allocateBillNumber(params: {
  deviceId: string;
  block: BillBlock | null;
  tempBillSeq: number;
}): {
  no: string;
  isTempNumber: boolean;
  nextBlock: BillBlock | null;
  nextTempSeq: number;
} {
  const { deviceId, block, tempBillSeq } = params;
  if (block && block.usedUpTo < block.to) {
    const assigned = block.usedUpTo + 1;
    return {
      no: String(assigned),
      isTempNumber: false,
      nextBlock: { ...block, usedUpTo: assigned },
      nextTempSeq: tempBillSeq,
    };
  }
  const nextTemp = tempBillSeq + 1;
  return {
    no: `T-${deviceId}-${nextTemp}`,
    isTempNumber: true,
    nextBlock: block,
    nextTempSeq: nextTemp,
  };
}

export function detectDuplicateCustomers(customers: Customer[]): Array<{ phone: string; customers: Customer[] }> {
  const map = new Map<string, Customer[]>();
  for (const c of customers) {
    if (!c.active || c.mergedInto) continue;
    const norm = normalizePhone(c.phone);
    if (norm.length !== 10) continue;
    const list = map.get(norm) || [];
    list.push(c);
    map.set(norm, list);
  }
  const dupes: Array<{ phone: string; customers: Customer[] }> = [];
  for (const [phone, list] of map.entries()) {
    if (list.length > 1) dupes.push({ phone, customers: list });
  }
  return dupes;
}

export function detectDoubleBookedRentals(rentals: Rental[]): Array<{ machineId: string; keep: Rental; conflicts: Rental[] }> {
  const byMachine = new Map<string, Rental[]>();
  for (const r of rentals) {
    if (r.status !== 'open') continue;
    const list = byMachine.get(r.machineId) || [];
    list.push(r);
    byMachine.set(r.machineId, list);
  }
  const result: Array<{ machineId: string; keep: Rental; conflicts: Rental[] }> = [];
  for (const [machineId, list] of byMachine.entries()) {
    if (list.length > 1) {
      const sorted = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      result.push({ machineId, keep: sorted[0], conflicts: sorted.slice(1) });
    }
  }
  return result;
}

export function computeLedgerBalance(entries: LedgerEntry[]): number {
  return roundMoney(entries.reduce((sum, e) => sum + e.amount, 0));
}

export function computeItemQtyFromMovements(movements: StockMovement[]): number {
  return roundMoney(movements.reduce((sum, m) => sum + m.change, 0));
}

export function reconcileShopData(data: ShopSnapshotData, nowIso: string): AttentionItem[] {
  const findings: AttentionItem[] = [];
  const existingOpenKeys = new Set(
    data.attention.filter((a) => a.status === 'open').map((a) => `${a.kind}:${a.recordPath}`)
  );

  const pushIfNew = (
    kind: AttentionItem['kind'],
    recordPath: string,
    message: string,
    payload?: Record<string, unknown>
  ) => {
    const key = `${kind}:${recordPath}`;
    if (existingOpenKeys.has(key)) return;
    existingOpenKeys.add(key);
    findings.push({
      id: `att-${kind}-${recordPath.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
      kind,
      message,
      recordPath,
      payload,
      status: 'open',
      createdAt: nowIso,
    });
  };

  // Pre-build one-pass lookup indexes (avoid N*M nested scans)
  const custLedgerByParty = new Map<string, LedgerEntry[]>();
  for (const e of data.customerLedger) {
    const list = custLedgerByParty.get(e.partyId);
    if (list) list.push(e);
    else custLedgerByParty.set(e.partyId, [e]);
  }
  const supLedgerByParty = new Map<string, LedgerEntry[]>();
  for (const e of data.supplierLedger) {
    const list = supLedgerByParty.get(e.partyId);
    if (list) list.push(e);
    else supLedgerByParty.set(e.partyId, [e]);
  }
  const movesByItem = new Map<string, StockMovement[]>();
  for (const m of data.stockMovements) {
    const list = movesByItem.get(m.itemId);
    if (list) list.push(m);
    else movesByItem.set(m.itemId, [m]);
  }
  const machineById = new Map(data.machines.map((m) => [m.id, m]));

  // 1. Customer balance vs ledger
  for (const cust of data.customers) {
    if (!cust.active && cust.mergedInto) continue;
    const entries = custLedgerByParty.get(cust.id) || [];
    const derived = computeLedgerBalance(entries);
    if (Math.abs(derived - roundMoney(cust.balance)) > 0.01) {
      pushIfNew(
        'balance_mismatch',
        `customers/${cust.id}`,
        `Customer "${cust.name}" balance shows ₹${cust.balance.toFixed(2)}, but account entries total ₹${derived.toFixed(2)}.`,
        { partyType: 'customer', partyId: cust.id, cached: cust.balance, derived }
      );
    }
  }

  // 2. Supplier balance vs ledger
  for (const sup of data.suppliers) {
    const entries = supLedgerByParty.get(sup.id) || [];
    const derived = computeLedgerBalance(entries);
    if (Math.abs(derived - roundMoney(sup.balance)) > 0.01) {
      pushIfNew(
        'balance_mismatch',
        `suppliers/${sup.id}`,
        `Supplier "${sup.name}" payable shows ₹${sup.balance.toFixed(2)}, but account entries total ₹${derived.toFixed(2)}.`,
        { partyType: 'supplier', partyId: sup.id, cached: sup.balance, derived }
      );
    }
  }

  // 3. Stock qty vs movements & negative stock
  for (const item of data.items) {
    const moves = movesByItem.get(item.id) || [];
    const derived = computeItemQtyFromMovements(moves);
    if (Math.abs(derived - roundMoney(item.qty)) > 0.01) {
      pushIfNew(
        'balance_mismatch',
        `items/${item.id}`,
        `Item "${item.name}" shows ${item.qty} ${item.unit}, but stock movements total ${derived} ${item.unit}.`,
        { itemId: item.id, cached: item.qty, derived }
      );
    }
    if (item.qty < 0) {
      pushIfNew(
        'stock_negative',
        `items/${item.id}`,
        `"${item.name}" sold more than stock on hand (${item.qty} ${item.unit}). Please check and adjust.`,
        { itemId: item.id, qty: item.qty }
      );
    }
  }

  // 4. Duplicate active customer phones
  for (const dupe of detectDuplicateCustomers(data.customers)) {
    const ids = dupe.customers.map((c) => c.id);
    const names = dupe.customers.map((c) => c.name).join(' / ');
    pushIfNew(
      'duplicate_customer',
      `customers/phone_${dupe.phone}`,
      `Possible duplicate customers share phone ${dupe.phone}: ${names}. Merge them?`,
      { phone: dupe.phone, customerIds: ids }
    );
  }

  // 5. Double-booked machines
  for (const booking of detectDoubleBookedRentals(data.rentals)) {
    const machine = machineById.get(booking.machineId);
    const mName = machine?.name || booking.keep.machineName;
    for (const conflict of booking.conflicts) {
      pushIfNew(
        'rental_double_booked',
        `rentals/${conflict.id}`,
        `${mName} was rented to ${booking.keep.customerName} and ${conflict.customerName} at the same time. Choose which rental stays.`,
        { keepId: booking.keep.id, conflictId: conflict.id, machineId: booking.machineId }
      );
    }
  }

  // 6. Temporary bill numbers waiting for permanent range
  for (const bill of data.bills) {
    if (bill.isTempNumber && bill.status === 'active') {
      pushIfNew(
        'temp_bill_number',
        `bills/${bill.id}`,
        `Bill ${bill.no} (${bill.customerName}) was saved with a temporary number. Assign a permanent number when ready.`,
        { billId: bill.id, tempNo: bill.no }
      );
    }
  }

  // 7. Bill arithmetic integrity
  for (const bill of data.bills) {
    const recomputed = calculateBillTotals(bill.lines, bill.discount);
    const splitSum = roundMoney(bill.cash + bill.upi + bill.udhar);
    if (Math.abs(recomputed.total - roundMoney(bill.total)) > 0.02 || Math.abs(splitSum - roundMoney(bill.total)) > 0.02) {
      pushIfNew(
        'bill_rejected',
        `bills/${bill.id}`,
        `Bill ${bill.no} totals do not match its items or payment split. Review required.`,
        { billId: bill.id, billNo: bill.no }
      );
    }
  }

  return findings;
}

export function isDateInRange(dateYmd: string, fromYmd: string, toYmd: string): boolean {
  const d = dateYmd.slice(0, 10);
  return d >= fromYmd && d <= toYmd;
}

export function getDateRangePreset(preset: 'today' | 'week' | 'month' | 'year', refDateYmd?: string): { from: string; to: string } {
  const ref = refDateYmd ? new Date(`${refDateYmd}T12:00:00`) : new Date();
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const to = fmt(ref);
  if (preset === 'today') return { from: to, to };
  if (preset === 'week') {
    const start = new Date(ref);
    start.setDate(start.getDate() - 6);
    return { from: fmt(start), to };
  }
  if (preset === 'month') {
    const start = new Date(ref.getFullYear(), ref.getMonth(), 1);
    return { from: fmt(start), to };
  }
  const start = new Date(ref.getFullYear(), 0, 1);
  return { from: fmt(start), to };
}

export interface ComputedReports {
  activeBills: Bill[];
  cancelledBills: Bill[];
  rangePurchases: Purchase[];
  rangeExpenses: Expense[];
  rangeCustomerPayments: LedgerEntry[];
  rangeSupplierPayments: LedgerEntry[];
  salesTotal: number;
  salesCash: number;
  salesUpi: number;
  salesUdhar: number;
  rentalBillTotal: number;
  collectedCash: number;
  collectedUpi: number;
  purchasesTotal: number;
  expensesTotal: number;
  cogsTotal: number;
  estimatedProfit: number;
  byItem: Array<{ name: string; unit: string; qty: number; revenue: number; cost: number }>;
  byCustomer: Array<{ customerId: string; name: string; billCount: number; amount: number; udhar: number }>;
  bySupplier: Array<{ supplierId: string; name: string; count: number; total: number; paid: number }>;
  byMachine: Array<{
    machineId: string;
    name: string;
    rentalCount: number;
    hours: number;
    income: number;
    expenses: number;
    utilisationPct: number;
    openUdhar: number;
  }>;
  byExpenseType: Array<{ typeId: string; name: string; count: number; amount: number }>;
  customerDues: Array<{ customer: Customer; balance: number; oldestUnpaidDate: string | null }>;
  supplierDues: Array<{ supplier: Supplier; balance: number; lastPaymentDate: string | null }>;
  stockValueCost: number;
  stockValueSell: number;
  dayBook: Array<{
    date: string;
    label: string;
    kind: 'sale' | 'rental' | 'payment_in' | 'purchase' | 'payment_out' | 'expense';
    cashDelta: number;
    upiDelta: number;
    amount: number;
    ref: string;
  }>;
  stockMovementSummary: Array<{
    item: Item;
    opening: number;
    inQty: number;
    outQty: number;
    closing: number;
  }>;
  monthlyProfit: Array<{ month: string; sales: number; cost: number; expenses: number; profit: number }>;
}

export function computeReports(data: ShopSnapshotData, fromYmd: string, toYmd: string): ComputedReports {
  const activeBills = data.bills.filter((b) => b.status === 'active' && isDateInRange(b.date, fromYmd, toYmd));
  const cancelledBills = data.bills.filter((b) => b.status === 'cancelled' && isDateInRange(b.date, fromYmd, toYmd));
  const rangePurchases = data.purchases.filter((p) => p.status === 'active' && isDateInRange(p.date, fromYmd, toYmd));
  const rangeExpenses = data.expenses.filter((e) => e.active && isDateInRange(e.date, fromYmd, toYmd));
  const rangeCustomerPayments = data.customerLedger.filter((e) => e.kind === 'payment' && isDateInRange(e.date, fromYmd, toYmd));
  const rangeSupplierPayments = data.supplierLedger.filter((e) => e.kind === 'payment' && isDateInRange(e.date, fromYmd, toYmd));

  const salesTotal = roundMoney(activeBills.reduce((s, b) => s + b.total, 0));
  const salesCash = roundMoney(activeBills.reduce((s, b) => s + b.cash, 0));
  const salesUpi = roundMoney(activeBills.reduce((s, b) => s + b.upi, 0));
  const salesUdhar = roundMoney(activeBills.reduce((s, b) => s + b.udhar, 0));
  const rentalBillTotal = roundMoney(activeBills.filter((b) => b.type === 'rent').reduce((s, b) => s + b.total, 0));

  // Signed sums: regular payments are negative (-amt), reversals are positive (+amt) so reversals subtract cleanly.
  const custPayCash = roundMoney(rangeCustomerPayments.filter((p) => p.mode === 'cash').reduce((s, p) => s - p.amount, 0));
  const custPayUpi = roundMoney(rangeCustomerPayments.filter((p) => p.mode === 'upi').reduce((s, p) => s - p.amount, 0));
  const collectedCash = roundMoney(salesCash + custPayCash);
  const collectedUpi = roundMoney(salesUpi + custPayUpi);

  const purchasesTotal = roundMoney(rangePurchases.reduce((s, p) => s + p.total, 0));
  const expensesTotal = roundMoney(rangeExpenses.reduce((s, e) => s + e.amount, 0));

  let cogsTotal = 0;
  const itemMap = new Map<string, { name: string; unit: string; qty: number; revenue: number; cost: number }>();
  const custMap = new Map<string, { customerId: string; name: string; billCount: number; amount: number; udhar: number }>();

  for (const b of activeBills) {
    const cEntry = custMap.get(b.customerId) || {
      customerId: b.customerId,
      name: b.customerName,
      billCount: 0,
      amount: 0,
      udhar: 0,
    };
    cEntry.billCount += 1;
    cEntry.amount = roundMoney(cEntry.amount + b.total);
    cEntry.udhar = roundMoney(cEntry.udhar + b.udhar);
    custMap.set(b.customerId, cEntry);

    for (const line of b.lines) {
      const lineCost = roundMoney((line.cost || 0) * line.qty);
      cogsTotal = roundMoney(cogsTotal + lineCost);
      const key = `${line.name}|${line.unit}`;
      const existing = itemMap.get(key) || { name: line.name, unit: line.unit, qty: 0, revenue: 0, cost: 0 };
      existing.qty = roundMoney(existing.qty + line.qty);
      existing.revenue = roundMoney(existing.revenue + line.amount);
      existing.cost = roundMoney(existing.cost + lineCost);
      itemMap.set(key, existing);
    }
  }

  const supMap = new Map<string, { supplierId: string; name: string; count: number; total: number; paid: number }>();
  for (const p of rangePurchases) {
    const entry = supMap.get(p.supplierId) || { supplierId: p.supplierId, name: p.supplierName, count: 0, total: 0, paid: 0 };
    entry.count += 1;
    entry.total = roundMoney(entry.total + p.total);
    entry.paid = roundMoney(entry.paid + p.paidNow);
    supMap.set(p.supplierId, entry);
  }

  const rangeDays = Math.max(
    1,
    Math.round((new Date(`${toYmd}T12:00:00`).getTime() - new Date(`${fromYmd}T12:00:00`).getTime()) / (1000 * 60 * 60 * 24)) + 1
  );
  const availHoursPerMachine = rangeDays * 8;

  // One-pass indexes for machine, customer, supplier, rental bill, and stock movement lookups
  const rentalsByMachine = new Map<string, Rental[]>();
  const rentalMachineById = new Map<string, string>();
  for (const r of data.rentals) {
    if (r.status === 'closed' && isDateInRange((r.endAt || r.startAt).slice(0, 10), fromYmd, toYmd)) {
      const list = rentalsByMachine.get(r.machineId);
      if (list) list.push(r);
      else rentalsByMachine.set(r.machineId, [r]);
      rentalMachineById.set(r.id, r.machineId);
    }
  }
  const rentalIncomeByMachine = new Map<string, { income: number; openUdhar: number }>();
  for (const b of activeBills) {
    if (b.type === 'rent' && b.rentalId) {
      const mId = rentalMachineById.get(b.rentalId);
      if (mId) {
        const cur = rentalIncomeByMachine.get(mId) || { income: 0, openUdhar: 0 };
        cur.income = roundMoney(cur.income + b.total);
        cur.openUdhar = roundMoney(cur.openUdhar + b.udhar);
        rentalIncomeByMachine.set(mId, cur);
      }
    }
  }
  const expByMachine = new Map<string, number>();
  for (const e of rangeExpenses) {
    if (e.machineId) {
      expByMachine.set(e.machineId, roundMoney((expByMachine.get(e.machineId) || 0) + e.amount));
    }
  }

  const byMachine = data.machines.map((m) => {
    const mRentals = rentalsByMachine.get(m.id) || [];
    const hours = roundMoney(mRentals.reduce((s, r) => s + (r.hours || 0), 0));
    const inc = rentalIncomeByMachine.get(m.id) || { income: 0, openUdhar: 0 };
    return {
      machineId: m.id,
      name: m.name,
      rentalCount: mRentals.length,
      hours,
      income: inc.income,
      expenses: expByMachine.get(m.id) || 0,
      utilisationPct: Math.min(100, roundMoney((hours / availHoursPerMachine) * 100)),
      openUdhar: inc.openUdhar,
    };
  });

  const typeNameMap = new Map(data.expenseTypes.map((t) => [t.id, t.name]));
  const expMap = new Map<string, { typeId: string; name: string; count: number; amount: number }>();
  for (const e of rangeExpenses) {
    const entry = expMap.get(e.typeId) || {
      typeId: e.typeId,
      name: typeNameMap.get(e.typeId) || 'Other',
      count: 0,
      amount: 0,
    };
    entry.count += 1;
    entry.amount = roundMoney(entry.amount + e.amount);
    expMap.set(e.typeId, entry);
  }

  const oldestUnpaidByCustomer = new Map<string, string>();
  for (const b of data.bills) {
    if (b.status === 'active' && b.udhar > 0) {
      const prev = oldestUnpaidByCustomer.get(b.customerId);
      if (!prev || b.date < prev) oldestUnpaidByCustomer.set(b.customerId, b.date);
    }
  }
  const customerDues = data.customers
    .filter((c) => c.active && !c.mergedInto && c.balance > 0.01)
    .map((c) => ({
      customer: c,
      balance: roundMoney(c.balance),
      oldestUnpaidDate: oldestUnpaidByCustomer.get(c.id) || null,
    }))
    .sort((a, b) => b.balance - a.balance);

  const lastPaymentBySupplier = new Map<string, string>();
  for (const e of data.supplierLedger) {
    if (e.kind === 'payment') {
      const prev = lastPaymentBySupplier.get(e.partyId);
      if (!prev || e.date > prev) lastPaymentBySupplier.set(e.partyId, e.date);
    }
  }
  const supplierDues = data.suppliers
    .filter((s) => s.active && s.balance > 0.01)
    .map((s) => ({
      supplier: s,
      balance: roundMoney(s.balance),
      lastPaymentDate: lastPaymentBySupplier.get(s.id) || null,
    }))
    .sort((a, b) => b.balance - a.balance);

  const stockValueCost = roundMoney(data.items.filter((i) => i.active).reduce((s, i) => s + Math.max(0, i.qty) * i.costPrice, 0));
  const stockValueSell = roundMoney(data.items.filter((i) => i.active).reduce((s, i) => s + Math.max(0, i.qty) * i.sellPrice, 0));

  const customerById = new Map(data.customers.map((c) => [c.id, c]));
  const supplierById = new Map(data.suppliers.map((s) => [s.id, s]));

  const dayBook: ComputedReports['dayBook'] = [];
  for (const b of activeBills) {
    dayBook.push({
      date: b.date,
      label: `${b.type === 'rent' ? 'Rental' : 'Sale'} #${b.no} — ${b.customerName}`,
      kind: b.type === 'rent' ? 'rental' : 'sale',
      cashDelta: b.cash,
      upiDelta: b.upi,
      amount: b.total,
      ref: b.no,
    });
  }
  for (const p of rangeCustomerPayments) {
    const cust = customerById.get(p.partyId);
    const isReversal = p.amount > 0 || Boolean(p.reversesId);
    const amt = Math.abs(p.amount);
    const signed = isReversal ? -amt : amt;
    dayBook.push({
      date: p.date,
      label: isReversal ? `Payment reversed — ${cust?.name || 'Customer'}` : `Payment from ${cust?.name || 'Customer'}`,
      kind: 'payment_in',
      cashDelta: p.mode === 'cash' ? signed : 0,
      upiDelta: p.mode === 'upi' ? signed : 0,
      amount: signed,
      ref: isReversal ? 'REV' : p.mode?.toUpperCase() || 'PAY',
    });
  }
  for (const p of rangePurchases) {
    dayBook.push({
      date: p.date,
      label: `Purchase — ${p.itemName} (${p.supplierName})`,
      kind: 'purchase',
      cashDelta: p.paidMode === 'cash' ? -p.paidNow : 0,
      upiDelta: p.paidMode === 'upi' ? -p.paidNow : 0,
      amount: p.total,
      ref: p.invoiceRef || p.itemName,
    });
  }
  for (const p of rangeSupplierPayments) {
    const sup = supplierById.get(p.partyId);
    const isReversal = p.amount > 0 || Boolean(p.reversesId);
    const amt = Math.abs(p.amount);
    const cashDelta = p.mode === 'cash' ? (isReversal ? amt : -amt) : 0;
    const upiDelta = p.mode === 'upi' ? (isReversal ? amt : -amt) : 0;
    dayBook.push({
      date: p.date,
      label: isReversal ? `Payout reversed — ${sup?.name || 'Supplier'}` : `Paid to ${sup?.name || 'Supplier'}`,
      kind: 'payment_out',
      cashDelta,
      upiDelta,
      amount: isReversal ? -amt : amt,
      ref: isReversal ? 'REV' : p.mode?.toUpperCase() || 'PAY',
    });
  }
  for (const e of rangeExpenses) {
    dayBook.push({
      date: e.date,
      label: `Expense — ${typeNameMap.get(e.typeId) || 'Other'}${e.notes ? ` (${e.notes})` : ''}`,
      kind: 'expense',
      cashDelta: e.paymentMode === 'cash' ? -e.amount : 0,
      upiDelta: e.paymentMode === 'upi' ? -e.amount : 0,
      amount: e.amount,
      ref: e.paymentMode.toUpperCase(),
    });
  }
  dayBook.sort((a, b) => a.date.localeCompare(b.date));

  const moveStatsByItem = new Map<string, { opening: number; inQty: number; outQty: number }>();
  for (const m of data.stockMovements) {
    const cur = moveStatsByItem.get(m.itemId) || { opening: 0, inQty: 0, outQty: 0 };
    if (m.date < fromYmd) {
      cur.opening += m.change;
    } else if (isDateInRange(m.date, fromYmd, toYmd)) {
      if (m.change > 0) cur.inQty += m.change;
      else if (m.change < 0) cur.outQty += Math.abs(m.change);
    }
    moveStatsByItem.set(m.itemId, cur);
  }
  const stockMovementSummary = data.items.map((item) => {
    const st = moveStatsByItem.get(item.id) || { opening: 0, inQty: 0, outQty: 0 };
    const opening = roundMoney(st.opening);
    const inQty = roundMoney(st.inQty);
    const outQty = roundMoney(st.outQty);
    const closing = roundMoney(opening + inQty - outQty);
    return { item, opening, inQty, outQty, closing };
  });

  const monthMap = new Map<string, { month: string; sales: number; cost: number; expenses: number; profit: number }>();
  for (const b of activeBills) {
    const month = b.date.slice(0, 7);
    const entry = monthMap.get(month) || { month, sales: 0, cost: 0, expenses: 0, profit: 0 };
    entry.sales = roundMoney(entry.sales + b.total);
    entry.cost = roundMoney(entry.cost + b.lines.reduce((s, l) => s + (l.cost || 0) * l.qty, 0));
    monthMap.set(month, entry);
  }
  for (const e of rangeExpenses) {
    const month = e.date.slice(0, 7);
    const entry = monthMap.get(month) || { month, sales: 0, cost: 0, expenses: 0, profit: 0 };
    entry.expenses = roundMoney(entry.expenses + e.amount);
    monthMap.set(month, entry);
  }
  const monthlyProfit = Array.from(monthMap.values())
    .map((m) => ({ ...m, profit: roundMoney(m.sales - m.cost - m.expenses) }))
    .sort((a, b) => a.month.localeCompare(b.month));

  return {
    activeBills,
    cancelledBills,
    rangePurchases,
    rangeExpenses,
    rangeCustomerPayments,
    rangeSupplierPayments,
    salesTotal,
    salesCash,
    salesUpi,
    salesUdhar,
    rentalBillTotal,
    collectedCash,
    collectedUpi,
    purchasesTotal,
    expensesTotal,
    cogsTotal,
    estimatedProfit: roundMoney(salesTotal - cogsTotal - expensesTotal),
    byItem: Array.from(itemMap.values()).sort((a, b) => b.revenue - a.revenue),
    byCustomer: Array.from(custMap.values()).sort((a, b) => b.amount - a.amount),
    bySupplier: Array.from(supMap.values()).sort((a, b) => b.total - a.total),
    byMachine,
    byExpenseType: Array.from(expMap.values()).sort((a, b) => b.amount - a.amount),
    customerDues,
    supplierDues,
    stockValueCost,
    stockValueSell,
    dayBook,
    stockMovementSummary,
    monthlyProfit,
  };
}

export interface PurchasePaymentStatus {
  paidAtPurchase: number;
  settledLater: number;
  totalPaid: number;
  remainingDue: number;
}

export function computePurchasePaymentStatuses(
  purchases: Purchase[],
  supplierLedger: LedgerEntry[]
): Map<string, PurchasePaymentStatus> {
  const result = new Map<string, PurchasePaymentStatus>();
  const laterPoolBySupplier = new Map<string, number>();

  for (const entry of supplierLedger) {
    if (entry.partyType === 'supplier' && entry.kind === 'payment' && !entry.purchaseId) {
      const prev = laterPoolBySupplier.get(entry.partyId) || 0;
      // Signed: regular payments are negative (-entry.amount adds), reversals are positive (-entry.amount subtracts)
      laterPoolBySupplier.set(entry.partyId, roundMoney(prev - entry.amount));
    }
  }

  // Group active purchases by supplier sorted oldest-first (FIFO settlement)
  const bySupplier = new Map<string, Purchase[]>();
  for (const p of purchases) {
    if (p.status !== 'active') {
      const paidAtPurchase = roundMoney(Math.max(0, p.paidNow));
      result.set(p.id, { paidAtPurchase, settledLater: 0, totalPaid: paidAtPurchase, remainingDue: 0 });
      continue;
    }
    const list = bySupplier.get(p.supplierId) || [];
    list.push(p);
    bySupplier.set(p.supplierId, list);
  }

  for (const [supplierId, list] of bySupplier.entries()) {
    const sorted = [...list].sort((a, b) => {
      const dc = a.date.localeCompare(b.date);
      return dc !== 0 ? dc : (a.createdAt || '').localeCompare(b.createdAt || '');
    });
    let pool = Math.max(0, laterPoolBySupplier.get(supplierId) || 0);
    for (const p of sorted) {
      const paidAtPurchase = roundMoney(Math.max(0, Math.min(p.total, p.paidNow)));
      const initialDue = roundMoney(Math.max(0, p.total - paidAtPurchase));
      const applied = initialDue > 0 && pool > 0 ? roundMoney(Math.min(initialDue, pool)) : 0;
      pool = roundMoney(Math.max(0, pool - applied));
      const totalPaid = roundMoney(paidAtPurchase + applied);
      const remainingDue = roundMoney(Math.max(0, p.total - totalPaid));
      result.set(p.id, { paidAtPurchase, settledLater: applied, totalPaid, remainingDue });
    }
  }

  return result;
}

export function toCsv(headers: string[], rows: Array<Array<string | number>>): string {
  const esc = (cell: string | number) => {
    const raw = String(cell ?? '');
    const isFormulaRisk =
      typeof cell === 'string' &&
      (raw.startsWith('=') ||
        raw.startsWith('+') ||
        raw.startsWith('@') ||
        raw.startsWith('\t') ||
        raw.startsWith('\r') ||
        (raw.startsWith('-') && !/^-\d/.test(raw)));
    const safe = isFormulaRisk ? `'${raw}` : raw;
    if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
    return safe;
  };
  return [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
}

export const PAYMENT_REVERSAL_STAFF_MS = 24 * 60 * 60 * 1000; // 24 hours
export const PAYMENT_REVERSAL_OWNER_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export function validatePartyPaymentAmount(
  amount: number,
  currentBalance: number
): { ok: boolean; error?: string } {
  const amt = roundMoney(amount);
  const bal = roundMoney(currentBalance);
  if (!Number.isFinite(amt) || amt <= 0) {
    return { ok: false, error: 'Payment amount must be greater than zero.' };
  }
  if (bal <= 0.009) {
    return {
      ok: false,
      error:
        bal < -0.009
          ? 'This account is already overpaid. Reverse the extra payment entry first.'
          : 'No pending balance due on this account.',
    };
  }
  if (amt > bal + 0.01) {
    return {
      ok: false,
      error: `Amount exceeds pending balance of ₹${bal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}. You cannot pay or collect more than what is owed.`,
    };
  }
  return { ok: true };
}

export interface PaymentReversalStatus {
  canReverse: boolean;
  isReversed: boolean;
  isReversalEntry: boolean;
  remainingMs: number;
  windowLabel: string;
  reason?: string;
}

export function formatRemainingWindow(ms: number): string {
  if (ms <= 0) return '';
  const totalMinutes = Math.max(1, Math.ceil(ms / (60 * 1000)));
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  return `${minutes}m left`;
}

export function getPaymentReversalStatus(
  entry: LedgerEntry,
  allPartyEntries: LedgerEntry[],
  role: 'owner' | 'staff' | 'accountant',
  nowMs: number = Date.now()
): PaymentReversalStatus {
  if (entry.kind !== 'payment') {
    return { canReverse: false, isReversed: false, isReversalEntry: false, remainingMs: 0, windowLabel: '', reason: 'Only payments can be reversed.' };
  }
  const isReversalEntry = entry.amount > 0 || Boolean(entry.reversesId);
  if (isReversalEntry) {
    return { canReverse: false, isReversed: false, isReversalEntry: true, remainingMs: 0, windowLabel: '', reason: 'This entry is already a reversal.' };
  }
  const isReversed = allPartyEntries.some((other) => other.reversesId === entry.id);
  if (isReversed) {
    return { canReverse: false, isReversed: true, isReversalEntry: false, remainingMs: 0, windowLabel: '', reason: 'This payment has already been reversed.' };
  }
  if (role === 'accountant') {
    return { canReverse: false, isReversed: false, isReversalEntry: false, remainingMs: 0, windowLabel: '', reason: 'Accountant access is read-only.' };
  }
  const maxWindowMs = role === 'owner' ? PAYMENT_REVERSAL_OWNER_MS : PAYMENT_REVERSAL_STAFF_MS;
  const createdMs = Date.parse(entry.createdAt || entry.clientTime || '');
  if (!Number.isFinite(createdMs)) {
    return { canReverse: false, isReversed: false, isReversalEntry: false, remainingMs: 0, windowLabel: '', reason: 'Payment timestamp missing.' };
  }
  const elapsed = Math.max(0, nowMs - createdMs);
  const remainingMs = Math.max(0, maxWindowMs - elapsed);
  if (remainingMs <= 0) {
    return {
      canReverse: false,
      isReversed: false,
      isReversalEntry: false,
      remainingMs: 0,
      windowLabel: '',
      reason: role === 'owner' ? 'Reversal window (7 days) has expired.' : 'Reversal window (24 hours) has expired.',
    };
  }
  return {
    canReverse: true,
    isReversed: false,
    isReversalEntry: false,
    remainingMs,
    windowLabel: formatRemainingWindow(remainingMs),
  };
}

export interface BillPaymentStatus {
  paidAtSale: number;
  settledLater: number;
  totalPaid: number;
  remainingUdhar: number;
}

export function computeBillPaymentStatuses(
  bills: Bill[],
  customerLedger: LedgerEntry[]
): Map<string, BillPaymentStatus> {
  const result = new Map<string, BillPaymentStatus>();
  const laterPoolByCustomer = new Map<string, number>();

  for (const entry of customerLedger) {
    if (entry.partyType === 'customer' && entry.kind === 'payment' && !entry.billId) {
      const prev = laterPoolByCustomer.get(entry.partyId) || 0;
      // Signed: regular payments are negative (-entry.amount adds), reversals are positive (-entry.amount subtracts)
      laterPoolByCustomer.set(entry.partyId, roundMoney(prev - entry.amount));
    }
  }

  const byCustomer = new Map<string, Bill[]>();
  for (const b of bills) {
    const paidAtSale = roundMoney(Math.max(0, b.cash + b.upi));
    if (b.status !== 'active') {
      result.set(b.id, { paidAtSale, settledLater: 0, totalPaid: paidAtSale, remainingUdhar: 0 });
      continue;
    }
    const list = byCustomer.get(b.customerId) || [];
    list.push(b);
    byCustomer.set(b.customerId, list);
  }

  for (const [customerId, list] of byCustomer.entries()) {
    const sorted = [...list].sort((a, b) => {
      const dc = a.date.localeCompare(b.date);
      return dc !== 0 ? dc : (a.createdAt || '').localeCompare(b.createdAt || '');
    });
    let pool = Math.max(0, laterPoolByCustomer.get(customerId) || 0);
    for (const b of sorted) {
      const paidAtSale = roundMoney(Math.max(0, b.cash + b.upi));
      const initialUdhar = roundMoney(Math.max(0, b.udhar));
      const applied = initialUdhar > 0 && pool > 0 ? roundMoney(Math.min(initialUdhar, pool)) : 0;
      pool = roundMoney(Math.max(0, pool - applied));
      const totalPaid = roundMoney(paidAtSale + applied);
      const remainingUdhar = roundMoney(Math.max(0, initialUdhar - applied));
      result.set(b.id, { paidAtSale, settledLater: applied, totalPaid, remainingUdhar });
    }
  }

  return result;
}

export interface ReceiptSettlementLine {
  billId: string;
  billNo: string;
  billDate: string;
  itemsSummary: string;
  amountApplied: number;
  remainingAfter: number;
}

export interface PaymentReceiptBreakdown {
  previousBalance: number;
  paidNow: number;
  remainingBalance: number;
  settledBills: ReceiptSettlementLine[];
}

export function computePaymentReceiptBreakdown(
  targetEntry: LedgerEntry,
  bills: Bill[],
  customerLedger: LedgerEntry[]
): PaymentReceiptBreakdown {
  const paidNow = roundMoney(Math.max(0, -targetEntry.amount));
  const custEntries = customerLedger
    .filter((e) => e.partyType === 'customer' && e.partyId === targetEntry.partyId)
    .sort((a, b) => {
      const dc = a.date.localeCompare(b.date);
      if (dc !== 0) return dc;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });

  // Compute running balance up through targetEntry (exclusive vs inclusive)
  let balanceBefore = 0;
  let found = false;
  for (const e of custEntries) {
    if (e.id === targetEntry.id) {
      found = true;
      break;
    }
    balanceBefore = roundMoney(balanceBefore + e.amount);
  }
  if (!found) {
    balanceBefore = roundMoney(custEntries.reduce((s, e) => s + e.amount, 0));
  }
  const previousBalance = roundMoney(Math.max(0, balanceBefore));
  const remainingBalance = roundMoney(Math.max(0, balanceBefore - paidNow));

  // Build pool of standalone payments strictly BEFORE targetEntry (excluding reversed pairs)
  const reversedIds = new Set(
    custEntries.filter((e) => Boolean(e.reversesId)).map((e) => e.reversesId as string)
  );
  let priorPaidPool = 0;
  for (const e of custEntries) {
    if (e.id === targetEntry.id) break;
    if (e.kind === 'payment' && !e.billId && !e.reversesId && !reversedIds.has(e.id)) {
      priorPaidPool = roundMoney(priorPaidPool + Math.max(0, -e.amount));
    }
  }

  // Allocate priorPaidPool to oldest active udhar bills first, then allocate THIS payment
  const custUdharBills = bills
    .filter((b) => b.status === 'active' && b.customerId === targetEntry.partyId && b.udhar > 0)
    .sort((a, b) => {
      const dc = a.date.localeCompare(b.date);
      return dc !== 0 ? dc : (a.createdAt || '').localeCompare(b.createdAt || '');
    });

  let remainingThisPayment = paidNow;
  const settledBills: ReceiptSettlementLine[] = [];

  for (const b of custUdharBills) {
    let billDue = roundMoney(Math.max(0, b.udhar));
    if (priorPaidPool > 0 && billDue > 0) {
      const absorbed = roundMoney(Math.min(billDue, priorPaidPool));
      billDue = roundMoney(billDue - absorbed);
      priorPaidPool = roundMoney(priorPaidPool - absorbed);
    }
    if (billDue <= 0.009 || remainingThisPayment <= 0.009) continue;

    const applied = roundMoney(Math.min(billDue, remainingThisPayment));
    const remainingAfter = roundMoney(Math.max(0, billDue - applied));
    remainingThisPayment = roundMoney(Math.max(0, remainingThisPayment - applied));

    const itemsSummary = b.lines
      .slice(0, 3)
      .map((l) => `${l.name} (${formatQtyBrief(l.qty)} ${l.unit})`)
      .join(', ') + (b.lines.length > 3 ? ` +${b.lines.length - 3} more` : '');

    settledBills.push({
      billId: b.id,
      billNo: b.no,
      billDate: b.date,
      itemsSummary,
      amountApplied: applied,
      remainingAfter,
    });
  }

  return {
    previousBalance,
    paidNow,
    remainingBalance,
    settledBills,
  };
}

function formatQtyBrief(qty: number): string {
  const n = roundMoney(qty);
  return Number.isInteger(n) ? String(n) : String(n);
}

export const ALL_NAV_SECTIONS: readonly NavSection[] = [
  'dashboard',
  'sales',
  'products',
  'purchases',
  'customers',
  'suppliers',
  'rentals',
  'expenses',
  'payments',
  'history',
  'reports',
  'attention',
  'settings',
] as const;

export const STAFF_ALLOWED_SECTIONS: readonly NavSection[] = ['sales', 'rentals', 'payments'] as const;

export function getAllowedSectionsForRole(role: MemberRole): readonly NavSection[] {
  return role === 'staff' ? STAFF_ALLOWED_SECTIONS : ALL_NAV_SECTIONS;
}

export function canRoleAccessSection(role: MemberRole, section: NavSection): boolean {
  if (role === 'staff') {
    return section === 'sales' || section === 'rentals' || section === 'payments';
  }
  return true;
}

export function getDefaultSectionForRole(role: MemberRole): NavSection {
  return role === 'staff' ? 'sales' : 'dashboard';
}

export function canRoleRecordPartyPayment(role: MemberRole, partyType: 'customer' | 'supplier'): boolean {
  if (role === 'accountant') return false;
  if (role === 'staff') return partyType === 'customer';
  return true;
}

export function normalizeInviteEmail(email: string): string {
  return sanitizeText(email, 200).toLowerCase();
}

export function isPendingMemberUid(uid: string): boolean {
  return typeof uid === 'string' && uid.startsWith('pending-');
}

export function dedupeShopMembers(members: ShopMember[]): ShopMember[] {
  const byEmail = new Map<string, ShopMember>();
  for (const m of members) {
    const key = normalizeInviteEmail(m.email) || m.uid;
    const prev = byEmail.get(key);
    if (!prev) {
      byEmail.set(key, m);
      continue;
    }
    const prevPending = isPendingMemberUid(prev.uid);
    const currPending = isPendingMemberUid(m.uid);
    if (prevPending && !currPending) {
      byEmail.set(key, m);
    } else if (prevPending === currPending && (m.active && !prev.active)) {
      byEmail.set(key, m);
    }
  }
  return Array.from(byEmail.values());
}

export type InviteResolution = 'none' | 'already_member' | 'auto_join' | 'offer_switch';

export function resolveInviteAction(params: {
  currentShopId: string | null | undefined;
  invite: Pick<ShopInvite, 'shopId' | 'active'> | null | undefined;
}): InviteResolution {
  const { currentShopId, invite } = params;
  if (!invite || !invite.active || !invite.shopId) return 'none';
  if (currentShopId && currentShopId === invite.shopId) return 'already_member';
  if (!currentShopId) return 'auto_join';
  return 'offer_switch';
}

export type AppRoute = 'app' | 'privacy' | 'terms' | 'not_found';

export function resolveAppRoute(pathname: string): AppRoute {
  const withoutHashQuery = (pathname || '/').split('#')[0].split('?')[0].trim().toLowerCase();
  const normalized = withoutHashQuery.length > 1 ? withoutHashQuery.replace(/\/+$/, '') : withoutHashQuery || '/';
  if (normalized === '' || normalized === '/' || normalized === '/index.html') return 'app';
  if (normalized === '/privacy' || normalized === '/privacy-policy') return 'privacy';
  if (normalized === '/terms' || normalized === '/terms-and-conditions') return 'terms';
  return 'not_found';
}

export function formatFirebaseActionError(
  err: unknown,
  fallback = 'Something went wrong while saving. Please try again.'
): string {
  let rawCode = '';
  let rawMsg = '';

  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    rawCode = (err as { code: string }).code;
  }

  const rawText = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (rawText.startsWith('{') && rawText.endsWith('}')) {
    try {
      const parsed = JSON.parse(rawText) as { error?: unknown; path?: unknown };
      if (typeof parsed.error === 'string') rawMsg = parsed.error;
    } catch {
      rawMsg = rawText;
    }
  } else {
    rawMsg = rawText;
  }

  const combined = `${rawCode} ${rawMsg}`.toLowerCase();
  if (combined.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing. Please try again.';
  }
  if (combined.includes('auth/popup-blocked')) {
    return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
  }
  if (combined.includes('auth/cancelled-popup-request')) {
    return 'Sign-in was interrupted by another popup. Please click Continue with Google once.';
  }
  if (combined.includes('auth/unauthorized-domain')) {
    return 'This website domain is not added in Firebase Authentication -> Settings -> Authorized domains.';
  }
  if (combined.includes('timed out') || combined.includes('timeout') || combined.includes('deadline-exceeded')) {
    return 'Cloud save timed out. Check your internet connection, confirm Cloud Firestore database exists, and verify firestore.rules are published.';
  }
  if (combined.includes('not-found') || combined.includes('does not exist')) {
    return 'Cloud Firestore database was not found for this project. Create Firestore Database in Firebase Console first.';
  }
  if (combined.includes('app-check') || combined.includes('appcheck') || combined.includes('recaptcha')) {
    return 'App Check verification blocked this request. Check your App Check or reCAPTCHA site key configuration.';
  }
  if (combined.includes('failed-precondition')) {
    return 'Cloud storage lock or precondition failed. Close other tabs of this app, refresh, and try again.';
  }
  if (combined.includes('auth/network-request-failed') || combined.includes('unavailable') || combined.includes('offline')) {
    return 'Network unavailable. Check your internet connection and try again.';
  }
  if (combined.includes('permission-denied') || combined.includes('missing or insufficient permissions')) {
    return 'Permission denied by Firestore rules. Verify your latest firestore.rules are published and you signed in with a verified Google account.';
  }
  if (combined.includes('unauthenticated')) {
    return 'Your Google sign-in session expired. Sign out and sign in again.';
  }

  return rawMsg.trim() || fallback;
}

export function classifyFirestoreProbeResponse(params: {
  status: number;
  bodyText: string;
  projectId: string;
  databaseId: string;
}): { ok: true } | { ok: false; message: string } {
  const { status, bodyText, projectId, databaseId } = params;
  if (status === 200 || status === 401) {
    return { ok: true };
  }
  const lower = (bodyText || '').toLowerCase();
  if (status === 404 && lower.includes('database') && lower.includes('does not exist')) {
    return {
      ok: false,
      message: `Cloud Firestore database "${databaseId}" does not exist in Firebase project "${projectId}". Open Firebase Console -> Firestore Database to create the database (or set VITE_FIREBASE_DATABASE_ID to your database ID and redeploy).`,
    };
  }
  if (status === 403 && (lower.includes('has not been used') || lower.includes('is disabled') || lower.includes('service_disabled'))) {
    return {
      ok: false,
      message: `Cloud Firestore API is not enabled on Firebase project "${projectId}". Create Firestore Database in Firebase Console first.`,
    };
  }
  return { ok: true };
}

export type AuthScreenMode =
  | 'booting'
  | 'access_denied'
  | 'session_expired'
  | 'auth_signin'
  | 'checking_shop'
  | 'lookup_error'
  | 'shop_setup'
  | 'app';

export function resolveAuthScreenMode(params: {
  authReady: boolean;
  firebaseEnabled: boolean;
  hasUser: boolean;
  hasShop: boolean;
  shopLookupPending: boolean;
  shopLookupError: string | null;
  accessDenied: boolean;
  sessionExpired: boolean;
}): AuthScreenMode {
  if (!params.authReady) return 'booting';
  if (params.accessDenied) return 'access_denied';
  if (params.sessionExpired) return 'session_expired';
  if (params.firebaseEnabled && !params.hasUser) return 'auth_signin';
  if (params.hasShop) return 'app';
  if (params.firebaseEnabled && params.shopLookupPending) return 'checking_shop';
  if (params.firebaseEnabled && params.shopLookupError) return 'lookup_error';
  return 'shop_setup';
}



