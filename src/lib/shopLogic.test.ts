import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allocateBillNumber,
  calculateBillTotals,
  calculateRentalHours,
  computeLedgerBalance,
  computeItemQtyFromMovements,
  computeBillPaymentStatuses,
  computePaymentReceiptBreakdown,
  computePurchasePaymentStatuses,
  computeReports,
  detectDoubleBookedRentals,
  detectDuplicateCustomers,
  getRentalBillId,
  isSessionExpired,
  isValidIndianMobile,
  reconcileShopData,
  sanitizeText,
  toCsv,
  validatePartyPaymentAmount,
  validatePaymentSplit,
  getPaymentReversalStatus,
  canRoleAccessSection,
  canRoleRecordPartyPayment,
  getAllowedSectionsForRole,
  getDefaultSectionForRole,
  normalizeInviteEmail,
  isPendingMemberUid,
  dedupeShopMembers,
  resolveInviteAction,
  resolveAppRoute,
  formatFirebaseActionError,
  classifyFirestoreProbeResponse,
  resolveAuthScreenMode,
  PAYMENT_REVERSAL_OWNER_MS,
  PAYMENT_REVERSAL_STAFF_MS,
} from './shopLogic';
import { buildWhatsAppChatUrl } from './format';
import { wrapTextLinesByMeasure } from './billImage';
import { buildAllReportsPdfFilename } from './reportsPdf';
import type { ShopSnapshotData } from '../types/shop';
import { WALK_IN_ID } from '../types/shop';

function emptyShop(): ShopSnapshotData {
  return {
    shop: null,
    members: [],
    billCounterNext: 1201,
    billBlock: { deviceId: 'dev-a', from: 1201, to: 1250, usedUpTo: 1200, reservedAt: '2026-01-01T00:00:00Z' },
    tempBillSeq: 0,
    items: [],
    stockMovements: [],
    customers: [],
    suppliers: [],
    customerLedger: [],
    supplierLedger: [],
    purchases: [],
    bills: [],
    machines: [],
    rentals: [],
    expenseTypes: [{ id: 't1', name: 'Fuel', active: true, updatedAt: '', updatedBy: '' }],
    expenses: [],
    attention: [],
    activityLog: [],
    lastSyncAt: null,
    pendingCount: 0,
    failedCount: 0,
    lastAuditAt: null,
  };
}

test('calculateBillTotals computes exact line amounts, discount cap, and total', () => {
  const res = calculateBillTotals(
    [
      { name: 'Sand', unit: 'cft', qty: 12.5, rate: 48, cost: 35, amount: 0 },
      { name: 'Cement', unit: 'bag', qty: 4, rate: 390, cost: 340, amount: 0 },
    ],
    60
  );
  assert.equal(res.subtotal, 2160);
  assert.equal(res.discount, 60);
  assert.equal(res.total, 2100);
  assert.equal(res.lines[0].amount, 600);
});

test('validatePaymentSplit rejects cash+upi > total and walk-in udhar', () => {
  const ok = validatePaymentSplit({ total: 1000, cash: 400, upi: 300, customerId: 'c1' });
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.udhar, 300);

  const over = validatePaymentSplit({ total: 500, cash: 300, upi: 250, customerId: 'c1' });
  assert.equal(over.ok, false);

  const walkInUdhar = validatePaymentSplit({ total: 500, cash: 200, upi: 0, customerId: WALK_IN_ID });
  assert.equal(walkInUdhar.ok, false);
});

test('allocateBillNumber uses reserved block then falls back to temporary number', () => {
  const first = allocateBillNumber({
    deviceId: 'dev-a',
    block: { deviceId: 'dev-a', from: 1201, to: 1202, usedUpTo: 1200, reservedAt: '' },
    tempBillSeq: 0,
  });
  assert.equal(first.no, '1201');
  assert.equal(first.isTempNumber, false);

  const exhausted = allocateBillNumber({
    deviceId: 'dev-a',
    block: { deviceId: 'dev-a', from: 1201, to: 1202, usedUpTo: 1202, reservedAt: '' },
    tempBillSeq: 0,
  });
  assert.equal(exhausted.no, 'T-dev-a-1');
  assert.equal(exhausted.isTempNumber, true);
});

test('calculateRentalHours supports meter readings and timestamps to 2 decimals', () => {
  const byMeter = calculateRentalHours({
    startAt: '2026-01-01T08:00:00Z',
    endAt: '2026-01-01T12:00:00Z',
    meterStart: 100.5,
    meterEnd: 103.75,
  });
  assert.equal(byMeter.hours, 3.25);
  assert.equal(byMeter.basis, 'meter');

  const byTime = calculateRentalHours({
    startAt: '2026-01-01T08:00:00Z',
    endAt: '2026-01-01T10:30:00Z',
  });
  assert.equal(byTime.hours, 2.5);
  assert.equal(byTime.basis, 'time');
  assert.equal(getRentalBillId('abc-123'), 'rent_abc-123');
});

test('detectDuplicateCustomers flags active customers with identical 10-digit phones', () => {
  const dupes = detectDuplicateCustomers([
    { id: 'c1', name: 'Ramesh', phone: '+91 9876543210', address: '', notes: '', active: true, balance: 0, updatedAt: '', updatedBy: '' },
    { id: 'c2', name: 'Ramesh Patil', phone: '9876543210', address: '', notes: '', active: true, balance: 50, updatedAt: '', updatedBy: '' },
    { id: 'c3', name: 'Old Merged', phone: '9876543210', address: '', notes: '', active: false, balance: 0, mergedInto: 'c1', updatedAt: '', updatedBy: '' },
  ]);
  assert.equal(dupes.length, 1);
  assert.equal(dupes[0].customers.length, 2);
});

test('detectDoubleBookedRentals keeps earliest open rental and flags later conflict', () => {
  const conflicts = detectDoubleBookedRentals([
    { id: 'r2', machineId: 'm1', machineName: 'JCB', customerId: 'c2', customerName: 'B', customerPhone: '', rate: 1000, startAt: '', notes: '', status: 'open', createdBy: '', createdAt: '2026-01-01T10:05:00Z', clientTime: '', deviceId: '' },
    { id: 'r1', machineId: 'm1', machineName: 'JCB', customerId: 'c1', customerName: 'A', customerPhone: '', rate: 1000, startAt: '', notes: '', status: 'open', createdBy: '', createdAt: '2026-01-01T10:00:00Z', clientTime: '', deviceId: '' },
  ]);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].keep.id, 'r1');
  assert.equal(conflicts[0].conflicts[0].id, 'r2');
});

test('reconcileShopData detects balance mismatch and negative stock', () => {
  const data = emptyShop();
  data.customers.push({ id: 'c1', name: 'Sunil', phone: '9999999999', address: '', notes: '', active: true, balance: 500, updatedAt: '', updatedBy: '' });
  data.customerLedger.push({ id: 'l1', partyType: 'customer', partyId: 'c1', kind: 'bill', amount: 800, notes: '', date: '2026-01-02', createdBy: '', createdAt: '', clientTime: '' });
  data.items.push({ id: 'i1', name: 'Bricks', unit: 'piece', sellPrice: 10, costPrice: 7, qty: -5, lowLevel: 100, notes: '', active: true, updatedAt: '', updatedBy: '' });
  data.stockMovements.push({ id: 'm1', itemId: 'i1', change: -5, type: 'sale', refId: 'b1', reason: 'sale', date: '2026-01-02', deviceId: 'd', createdBy: '', createdAt: '', clientTime: '' });

  assert.equal(computeLedgerBalance(data.customerLedger), 800);
  assert.equal(computeItemQtyFromMovements(data.stockMovements), -5);

  const findings = reconcileShopData(data, '2026-01-03T00:00:00Z');
  assert.equal(findings.some((f) => f.kind === 'balance_mismatch'), true);
  assert.equal(findings.some((f) => f.kind === 'stock_negative'), true);
});

test('computeReports excludes cancelled bills and calculates profit accurately', () => {
  const data = emptyShop();
  data.bills.push({
    id: 'b1',
    no: '1201',
    type: 'sale',
    customerId: 'c1',
    customerName: 'A',
    customerPhone: '',
    date: '2026-01-10',
    lines: [{ itemId: 'i1', name: 'Cement', unit: 'bag', qty: 10, rate: 400, cost: 340, amount: 4000 }],
    subtotal: 4000,
    discount: 100,
    total: 3900,
    cash: 2000,
    upi: 900,
    udhar: 1000,
    notes: '',
    status: 'active',
    createdBy: '',
    createdAt: '',
    clientTime: '',
    deviceId: '',
  });
  data.bills.push({
    id: 'b2',
    no: '1202',
    type: 'sale',
    customerId: 'c1',
    customerName: 'A',
    customerPhone: '',
    date: '2026-01-10',
    lines: [{ itemId: 'i1', name: 'Cement', unit: 'bag', qty: 5, rate: 400, cost: 340, amount: 2000 }],
    subtotal: 2000,
    discount: 0,
    total: 2000,
    cash: 2000,
    upi: 0,
    udhar: 0,
    notes: '',
    status: 'cancelled',
    cancelReason: 'wrong item',
    createdBy: '',
    createdAt: '',
    clientTime: '',
    deviceId: '',
  });
  data.expenses.push({
    id: 'e1',
    date: '2026-01-10',
    typeId: 't1',
    amount: 200,
    paymentMode: 'cash',
    notes: 'Diesel',
    active: true,
    updatedAt: '',
    updatedBy: '',
    createdBy: '',
    createdAt: '',
  });

  const rep = computeReports(data, '2026-01-01', '2026-01-31');
  assert.equal(rep.salesTotal, 3900);
  assert.equal(rep.cancelledBills.length, 1);
  assert.equal(rep.cogsTotal, 3400);
  assert.equal(rep.expensesTotal, 200);
  assert.equal(rep.estimatedProfit, 300);
});

test('toCsv escapes commas and quotes properly and neutralizes spreadsheet formulas', () => {
  const csv = toCsv(['Name', 'Note'], [['Sand, Fine', 'He said "ok"'], ['=cmd|calc', '-500']]);
  assert.equal(csv, 'Name,Note\n"Sand, Fine","He said ""ok"""\n\'=cmd|calc,-500');
});

test('isValidIndianMobile accepts valid 10-digit Indian mobiles and rejects invalid ones', () => {
  assert.equal(isValidIndianMobile('9823011223'), true);
  assert.equal(isValidIndianMobile('+91 70123-45678'), true);
  assert.equal(isValidIndianMobile('5123456789'), false);
  assert.equal(isValidIndianMobile('98230'), false);
  assert.equal(isValidIndianMobile(''), false);
});

test('sanitizeText strips control characters and trims to max length', () => {
  assert.equal(sanitizeText('  Ramesh\u0000\u0007Patil  ', 10), 'Ramesh  Pa');
  assert.equal(sanitizeText('Line 1\nLine 2\u0000', 50, true), 'Line 1\nLine 2');
});

test('isSessionExpired enforces 7 days offline and 30 days since sign-in', () => {
  const now = Date.parse('2026-12-27T00:00:00Z');
  const day = 24 * 60 * 60 * 1000;
  assert.equal(
    isSessionExpired({
      lastSignInAt: new Date(now - 2 * day).toISOString(),
      lastOnlineAt: new Date(now - 1 * day).toISOString(),
      isOnline: true,
      nowMs: now,
    }).expired,
    false
  );
  const offline8d = isSessionExpired({
    lastSignInAt: new Date(now - 10 * day).toISOString(),
    lastOnlineAt: new Date(now - 8 * day).toISOString(),
    isOnline: false,
    nowMs: now,
  });
  assert.equal(offline8d.expired, true);
  assert.equal(offline8d.reason, 'offline_7d');

  const signin31d = isSessionExpired({
    lastSignInAt: new Date(now - 31 * day).toISOString(),
    lastOnlineAt: new Date(now - 1 * day).toISOString(),
    isOnline: true,
    nowMs: now,
  });
  assert.equal(signin31d.expired, true);
  assert.equal(signin31d.reason, 'signin_30d');
});

test('computePurchasePaymentStatuses settles unpaid purchases FIFO using subsequent supplier payments', () => {
  const statuses = computePurchasePaymentStatuses(
    [
      {
        id: 'p1', supplierId: 's1', supplierName: 'Sup', itemId: 'i1', itemName: 'Sand', unit: 'cft',
        qty: 100, costPerUnit: 10, additionalCharges: 0, total: 1000, paidNow: 400, paidMode: 'cash',
        notes: '', date: '2026-01-01', status: 'active', createdBy: '', createdAt: '2026-01-01T10:00:00Z', deviceId: 'd1',
      },
      {
        id: 'p2', supplierId: 's1', supplierName: 'Sup', itemId: 'i1', itemName: 'Gravel', unit: 'cft',
        qty: 100, costPerUnit: 8, additionalCharges: 0, total: 800, paidNow: 0, paidMode: 'upi',
        notes: '', date: '2026-01-02', status: 'active', createdBy: '', createdAt: '2026-01-02T10:00:00Z', deviceId: 'd1',
      },
    ],
    [
      // Initial paidNow entry (must NOT be double-counted)
      { id: 'l1', partyType: 'supplier', partyId: 's1', kind: 'payment', amount: -400, purchaseId: 'p1', mode: 'cash', notes: '', date: '2026-01-01', createdBy: '', createdAt: '', clientTime: '' },
      // Later supplier payment (600 settles p1 completely, 250 partially settles p2)
      { id: 'l2', partyType: 'supplier', partyId: 's1', kind: 'payment', amount: -850, mode: 'upi', notes: '', date: '2026-01-05', createdBy: '', createdAt: '', clientTime: '' },
    ]
  );

  assert.deepEqual(statuses.get('p1'), { paidAtPurchase: 400, settledLater: 600, totalPaid: 1000, remainingDue: 0 });
  assert.deepEqual(statuses.get('p2'), { paidAtPurchase: 0, settledLater: 250, totalPaid: 250, remainingDue: 550 });
});

test('validatePartyPaymentAmount blocks overpayments and zero/negative balances', () => {
  assert.equal(validatePartyPaymentAmount(40000, 40000).ok, true);
  assert.equal(validatePartyPaymentAmount(100000, 40000).ok, false);
  assert.equal(validatePartyPaymentAmount(100, 0).ok, false);
  assert.equal(validatePartyPaymentAmount(100, -60000).ok, false);
  assert.equal(validatePartyPaymentAmount(0, 500).ok, false);
});

test('getPaymentReversalStatus enforces 24h staff window, 7d owner window, single reversal, and read-only accountant', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  const twoDaysAgo = new Date(now - 2 * PAYMENT_REVERSAL_STAFF_MS).toISOString();
  const eightDaysAgo = new Date(now - PAYMENT_REVERSAL_OWNER_MS - 3600 * 1000).toISOString();
  const oneHourAgo = new Date(now - 3600 * 1000).toISOString();

  const recentEntry = {
    id: 'e1', partyType: 'supplier' as const, partyId: 's1', kind: 'payment' as const,
    amount: -100000, mode: 'cash' as const, notes: '', date: '2026-12-27', createdBy: '', createdAt: oneHourAgo, clientTime: oneHourAgo,
  };
  const twoDayEntry = { ...recentEntry, id: 'e2', createdAt: twoDaysAgo, clientTime: twoDaysAgo };
  const oldEntry = { ...recentEntry, id: 'e3', createdAt: eightDaysAgo, clientTime: eightDaysAgo };
  const revEntry = { ...recentEntry, id: 'r1', amount: 100000, reversesId: 'e1' };

  assert.equal(getPaymentReversalStatus(recentEntry, [recentEntry], 'staff', now).canReverse, true);
  assert.equal(getPaymentReversalStatus(recentEntry, [recentEntry], 'accountant', now).canReverse, false);
  assert.equal(getPaymentReversalStatus(twoDayEntry, [twoDayEntry], 'staff', now).canReverse, false);
  assert.equal(getPaymentReversalStatus(twoDayEntry, [twoDayEntry], 'owner', now).canReverse, true);
  assert.equal(getPaymentReversalStatus(oldEntry, [oldEntry], 'owner', now).canReverse, false);
  assert.equal(getPaymentReversalStatus(recentEntry, [recentEntry, revEntry], 'owner', now).isReversed, true);
  assert.equal(getPaymentReversalStatus(recentEntry, [recentEntry, revEntry], 'owner', now).canReverse, false);
  assert.equal(getPaymentReversalStatus(revEntry, [recentEntry, revEntry], 'owner', now).isReversalEntry, true);
});

test('reversed supplier payment restores purchase due status and customer reversal reduces collected total', () => {
  const statuses = computePurchasePaymentStatuses(
    [
      {
        id: 'p1', supplierId: 's1', supplierName: 'Sup', itemId: 'i1', itemName: 'Cement', unit: 'bag',
        qty: 100, costPerUnit: 400, additionalCharges: 0, total: 40000, paidNow: 0, paidMode: 'cash',
        notes: '', date: '2026-12-20', status: 'active', createdBy: '', createdAt: '2026-12-20T10:00:00Z', deviceId: 'd1',
      },
    ],
    [
      { id: 'l1', partyType: 'supplier', partyId: 's1', kind: 'payment', amount: -100000, mode: 'cash', notes: '', date: '2026-12-26', createdBy: '', createdAt: '', clientTime: '' },
      { id: 'l2', partyType: 'supplier', partyId: 's1', kind: 'payment', amount: 100000, reversesId: 'l1', mode: 'cash', notes: 'Reversed', date: '2026-12-27', createdBy: '', createdAt: '', clientTime: '' },
    ]
  );
  assert.deepEqual(statuses.get('p1'), { paidAtPurchase: 0, settledLater: 0, totalPaid: 0, remainingDue: 40000 });

  const rep = computeReports(
    {
      shop: null, members: [], items: [], stockMovements: [], customers: [{ id: 'c1', name: 'Raj', phone: '', address: '', notes: '', active: true, balance: 0, updatedAt: '', updatedBy: '' }],
      suppliers: [],
      customerLedger: [
        { id: 'cl1', partyType: 'customer', partyId: 'c1', kind: 'payment', amount: -5000, mode: 'upi', notes: '', date: '2026-12-27', createdBy: '', createdAt: '', clientTime: '' },
        { id: 'cl2', partyType: 'customer', partyId: 'c1', kind: 'payment', amount: 5000, reversesId: 'cl1', mode: 'upi', notes: 'Reversed', date: '2026-12-27', createdBy: '', createdAt: '', clientTime: '' },
      ],
      supplierLedger: [], purchases: [], bills: [], machines: [], rentals: [], expenseTypes: [], expenses: [], attention: [], activityLog: [],
      billCounterNext: 1, billBlock: null, tempBillSeq: 1, pendingCount: 0, failedCount: 0, lastSyncAt: null, lastAuditAt: null,
    },
    '2026-12-27',
    '2026-12-27'
  );
  assert.equal(rep.collectedUpi, 0);
  assert.equal(rep.dayBook.reduce((s, d) => s + d.upiDelta, 0), 0);
});

test('computeBillPaymentStatuses and computePaymentReceiptBreakdown track settled bills and items accurately', () => {
  const b1 = {
    id: 'b1', no: '101', type: 'sale' as const, customerId: 'c1', customerName: 'Ramesh', customerPhone: '9876543210',
    date: '2026-12-20',
    lines: [{ name: 'Cement', unit: 'bag', qty: 10, rate: 400, cost: 350, amount: 4000 }],
    subtotal: 4000, discount: 0, total: 4000, cash: 1000, upi: 0, udhar: 3000,
    notes: '', status: 'active' as const, createdBy: '', createdAt: '2026-12-20T10:00:00Z', clientTime: '2026-12-20T10:00:00Z', deviceId: 'd1',
  };
  const b2 = {
    id: 'b2', no: '102', type: 'sale' as const, customerId: 'c1', customerName: 'Ramesh', customerPhone: '9876543210',
    date: '2026-12-22',
    lines: [{ name: 'Sand', unit: 'cft', qty: 50, rate: 60, cost: 45, amount: 3000 }],
    subtotal: 3000, discount: 0, total: 3000, cash: 0, upi: 0, udhar: 3000,
    notes: '', status: 'active' as const, createdBy: '', createdAt: '2026-12-22T10:00:00Z', clientTime: '2026-12-22T10:00:00Z', deviceId: 'd1',
  };
  const ledger = [
    { id: 'l1', partyType: 'customer' as const, partyId: 'c1', kind: 'bill' as const, billId: 'b1', amount: 3000, notes: 'Bill 101', date: '2026-12-20', createdBy: '', createdAt: '2026-12-20T10:00:00Z', clientTime: '' },
    { id: 'l2', partyType: 'customer' as const, partyId: 'c1', kind: 'bill' as const, billId: 'b2', amount: 3000, notes: 'Bill 102', date: '2026-12-22', createdBy: '', createdAt: '2026-12-22T10:00:00Z', clientTime: '' },
    { id: 'p1', partyType: 'customer' as const, partyId: 'c1', kind: 'payment' as const, mode: 'cash' as const, amount: -4500, notes: 'Paid udhar', date: '2026-12-25', createdBy: '', createdAt: '2026-12-25T10:00:00Z', clientTime: '' },
  ];

  const statuses = computeBillPaymentStatuses([b1, b2], ledger);
  assert.deepEqual(statuses.get('b1'), { paidAtSale: 1000, settledLater: 3000, totalPaid: 4000, remainingUdhar: 0 });
  assert.deepEqual(statuses.get('b2'), { paidAtSale: 0, settledLater: 1500, totalPaid: 1500, remainingUdhar: 1500 });

  const receipt = computePaymentReceiptBreakdown(ledger[2], [b1, b2], ledger);
  assert.equal(receipt.previousBalance, 6000);
  assert.equal(receipt.paidNow, 4500);
  assert.equal(receipt.remainingBalance, 1500);
  assert.equal(receipt.settledBills.length, 2);
  assert.equal(receipt.settledBills[0].billNo, '101');
  assert.equal(receipt.settledBills[0].amountApplied, 3000);
  assert.equal(receipt.settledBills[0].remainingAfter, 0);
  assert.equal(receipt.settledBills[1].billNo, '102');
  assert.equal(receipt.settledBills[1].amountApplied, 1500);
  assert.equal(receipt.settledBills[1].remainingAfter, 1500);
  assert.match(receipt.settledBills[0].itemsSummary, /Cement \(10 bag\)/);
});

test('wrapTextLinesByMeasure wraps item text cleanly and buildWhatsAppChatUrl normalizes phone', () => {
  const lines = wrapTextLinesByMeasure(
    'Ambuja PPC Cement 50kg Special Grade Bag',
    16,
    (s) => s.length
  );
  assert.ok(lines.length >= 2);
  assert.ok(lines.every((l) => l.length <= 16));
  assert.equal(buildWhatsAppChatUrl('+91 98230-11223'), 'https://wa.me/919823011223');
  assert.equal(buildWhatsAppChatUrl('12345'), 'https://wa.me/');
});

test('staff role can access only bills, rentals, and customer money receiving', () => {
  assert.deepEqual([...getAllowedSectionsForRole('staff')], ['sales', 'rentals', 'payments']);
  assert.equal(getDefaultSectionForRole('staff'), 'sales');
  assert.equal(getDefaultSectionForRole('owner'), 'dashboard');
  assert.equal(getDefaultSectionForRole('accountant'), 'dashboard');

  assert.equal(canRoleAccessSection('staff', 'sales'), true);
  assert.equal(canRoleAccessSection('staff', 'rentals'), true);
  assert.equal(canRoleAccessSection('staff', 'payments'), true);
  assert.equal(canRoleAccessSection('staff', 'dashboard'), false);
  assert.equal(canRoleAccessSection('staff', 'products'), false);
  assert.equal(canRoleAccessSection('staff', 'purchases'), false);
  assert.equal(canRoleAccessSection('staff', 'customers'), false);
  assert.equal(canRoleAccessSection('staff', 'suppliers'), false);
  assert.equal(canRoleAccessSection('staff', 'expenses'), false);
  assert.equal(canRoleAccessSection('staff', 'history'), false);
  assert.equal(canRoleAccessSection('staff', 'reports'), false);
  assert.equal(canRoleAccessSection('staff', 'attention'), false);
  assert.equal(canRoleAccessSection('staff', 'settings'), false);

  assert.equal(canRoleAccessSection('owner', 'reports'), true);
  assert.equal(canRoleAccessSection('owner', 'settings'), true);
  assert.equal(canRoleAccessSection('accountant', 'reports'), true);

  assert.equal(canRoleRecordPartyPayment('staff', 'customer'), true);
  assert.equal(canRoleRecordPartyPayment('staff', 'supplier'), false);
  assert.equal(canRoleRecordPartyPayment('owner', 'customer'), true);
  assert.equal(canRoleRecordPartyPayment('owner', 'supplier'), true);
  assert.equal(canRoleRecordPartyPayment('accountant', 'customer'), false);
  assert.equal(canRoleRecordPartyPayment('accountant', 'supplier'), false);

  assert.equal(
    buildAllReportsPdfFilename('2026-12-01', '2026-12-31'),
    'NirmanPro-All-Reports-2026-12-01-to-2026-12-31.pdf'
  );
});

test('invite helpers normalize email, prefer claimed uid over pending stub, and resolve join/switch', () => {
  assert.equal(normalizeInviteEmail('  Staff.User@Gmail.COM '), 'staff.user@gmail.com');
  assert.equal(isPendingMemberUid('pending-abc123'), true);
  assert.equal(isPendingMemberUid('firebaseUid99'), false);

  const deduped = dedupeShopMembers([
    { uid: 'pending-111', email: 'Staff@Gmail.com', role: 'staff', active: true, addedBy: 'o@g.com', addedAt: '2026-01-01' },
    { uid: 'uid-real', email: 'staff@gmail.com', role: 'staff', active: true, addedBy: 'o@g.com', addedAt: '2026-01-02' },
    { uid: 'uid-owner', email: 'owner@gmail.com', role: 'owner', active: true, addedBy: 'owner@gmail.com', addedAt: '2026-01-01' },
  ]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped.find((m) => m.email === 'staff@gmail.com')?.uid, 'uid-real');

  assert.equal(resolveInviteAction({ currentShopId: null, invite: { shopId: 'shop-1', active: true } }), 'auto_join');
  assert.equal(resolveInviteAction({ currentShopId: 'shop-1', invite: { shopId: 'shop-1', active: true } }), 'already_member');
  assert.equal(resolveInviteAction({ currentShopId: 'shop-2', invite: { shopId: 'shop-1', active: true } }), 'offer_switch');
  assert.equal(resolveInviteAction({ currentShopId: null, invite: { shopId: 'shop-1', active: false } }), 'none');
});

test('resolveAppRoute maps home, privacy, terms, and unknown 404 paths', () => {
  assert.equal(resolveAppRoute('/'), 'app');
  assert.equal(resolveAppRoute('/index.html'), 'app');
  assert.equal(resolveAppRoute('/privacy'), 'privacy');
  assert.equal(resolveAppRoute('/privacy-policy/'), 'privacy');
  assert.equal(resolveAppRoute('/terms'), 'terms');
  assert.equal(resolveAppRoute('/terms-and-conditions/'), 'terms');
  assert.equal(resolveAppRoute('/unknown-page'), 'not_found');
  assert.equal(resolveAppRoute('/billing/123'), 'not_found');
});

test('formatFirebaseActionError turns JSON Firestore and Firebase Auth errors into readable text', () => {
  const wrappedPerm = new Error(JSON.stringify({ error: 'Missing or insufficient permissions.', path: 'shops/123' }));
  assert.match(formatFirebaseActionError(wrappedPerm), /Permission denied by Firestore rules/i);

  assert.match(
    formatFirebaseActionError({ code: 'auth/popup-closed-by-user', message: 'Firebase: Error (auth/popup-closed-by-user).' }),
    /popup was closed/i
  );
  assert.match(
    formatFirebaseActionError({ code: 'auth/unauthorized-domain', message: 'Unauthorized domain' }),
    /Authorized domains/i
  );
  assert.match(
    formatFirebaseActionError(new Error('unavailable: client offline')),
    /Network unavailable/i
  );
  assert.match(
    formatFirebaseActionError(new Error('Cloud save timed out while creating your shop')),
    /timed out/i
  );
  assert.match(
    formatFirebaseActionError({ code: 'not-found', message: 'The database (default) does not exist' }),
    /database was not found/i
  );
  assert.equal(formatFirebaseActionError(null, 'Custom fallback'), 'Custom fallback');
});

test('classifyFirestoreProbeResponse detects missing database 404 and disabled API 403 while allowing rules 403', () => {
  const missingDb = classifyFirestoreProbeResponse({
    status: 404,
    bodyText: '{"error":{"code":404,"message":"The database (default) does not exist for project nirmanpro-2e698"}}',
    projectId: 'nirmanpro-2e698',
    databaseId: '(default)',
  });
  assert.equal(missingDb.ok, false);
  if (!missingDb.ok) {
    assert.match(missingDb.message, /\(default\).*does not exist/i);
    assert.match(missingDb.message, /nirmanpro-2e698/);
  }

  const disabledApi = classifyFirestoreProbeResponse({
    status: 403,
    bodyText: 'Cloud Firestore API has not been used in project nirmanpro-2e698 before or it is disabled.',
    projectId: 'nirmanpro-2e698',
    databaseId: '(default)',
  });
  assert.equal(disabledApi.ok, false);
  if (!disabledApi.ok) {
    assert.match(disabledApi.message, /API is not enabled/i);
  }

  const permDenied = classifyFirestoreProbeResponse({
    status: 403,
    bodyText: '{"error":{"code":403,"message":"Missing or insufficient permissions.","status":"PERMISSION_DENIED"}}',
    projectId: 'nirmanpro-2e698',
    databaseId: '(default)',
  });
  assert.deepEqual(permDenied, { ok: true });
});

test('resolveAuthScreenMode blocks new-shop setup while shop lookup is pending or failed', () => {
  const base = {
    authReady: true,
    firebaseEnabled: true,
    hasUser: true,
    hasShop: false,
    shopLookupPending: false,
    shopLookupError: null as string | null,
    accessDenied: false,
    sessionExpired: false,
  };

  assert.equal(resolveAuthScreenMode({ ...base, authReady: false }), 'booting');
  assert.equal(resolveAuthScreenMode({ ...base, hasUser: false }), 'auth_signin');
  assert.equal(resolveAuthScreenMode({ ...base, shopLookupPending: true }), 'checking_shop');
  assert.equal(resolveAuthScreenMode({ ...base, shopLookupError: 'Network unavailable' }), 'lookup_error');
  assert.equal(resolveAuthScreenMode(base), 'shop_setup');
  assert.equal(resolveAuthScreenMode({ ...base, hasShop: true, shopLookupPending: true }), 'app');
});




