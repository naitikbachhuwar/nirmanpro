export type Language = 'en' | 'mr' | 'hi';
export type PrintFormat = 'a4' | 'thermal';
export type PaymentMode = 'cash' | 'upi';
export type SyncState = 'local' | 'online' | 'offline' | 'syncing' | 'pending' | 'failed';
export type RecordSyncStatus = 'saved_local' | 'synced' | 'sync_failed';

export type NavSection =
  | 'dashboard'
  | 'products'
  | 'sales'
  | 'purchases'
  | 'customers'
  | 'suppliers'
  | 'rentals'
  | 'expenses'
  | 'payments'
  | 'history'
  | 'reports'
  | 'attention'
  | 'settings';

export interface ShopProfile {
  id: string;
  name: string;
  tagline: string;
  address: string;
  city: string;
  phone1: string;
  phone2: string;
  language: Language;
  defaultPrintFormat: PrintFormat;
  units: string[];
  allowWalkIn: boolean;
  defaultLowStockLevel: number;
  ownerUid: string;
  ownerEmail: string;
  schemaVersion: 1;
  createdAt: string;
}

export type MemberRole = 'owner' | 'staff' | 'accountant';

export interface ShopMember {
  uid: string;
  email: string;
  role: MemberRole;
  active: boolean;
  addedBy: string;
  addedAt: string;
}

export interface ShopInvite {
  email: string;
  shopId: string;
  shopName: string;
  role: MemberRole;
  active: boolean;
  pendingMemberId?: string;
  invitedBy: string;
  invitedAt: string;
}

export interface BillBlock {
  deviceId: string;
  from: number;
  to: number;
  usedUpTo: number;
  reservedAt: string;
}

export interface Item {
  id: string;
  name: string;
  sku?: string;
  category?: string;
  unit: string;
  sellPrice: number;
  costPrice: number;
  qty: number;
  lowLevel: number;
  notes: string;
  active: boolean;
  stockAlert?: boolean;
  updatedAt: string;
  updatedBy: string;
}

export type StockMovementType = 'purchase' | 'sale' | 'cancel' | 'adjust' | 'opening';

export interface StockMovement {
  id: string;
  itemId: string;
  itemName?: string;
  change: number;
  type: StockMovementType;
  refId: string;
  reason: string;
  date: string; // YYYY-MM-DD
  deviceId: string;
  createdBy: string;
  createdAt: string;
  clientTime: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  active: boolean;
  balance: number; // cached from ledger (positive = customer owes shop)
  mergedInto?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface Supplier {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes: string;
  active: boolean;
  balance: number; // cached from ledger (positive = shop owes supplier)
  updatedAt: string;
  updatedBy: string;
}

export interface LedgerEntry {
  id: string;
  partyType: 'customer' | 'supplier';
  partyId: string;
  kind: 'bill' | 'purchase' | 'payment' | 'adjust';
  amount: number; // positive increases balance owed, negative reduces it
  billId?: string;
  purchaseId?: string;
  reversesId?: string;
  mode?: PaymentMode;
  notes: string;
  date: string;
  createdBy: string;
  createdAt: string;
  clientTime: string;
}

export interface Purchase {
  id: string;
  supplierId: string;
  supplierName: string;
  invoiceRef?: string;
  itemId: string;
  itemName: string;
  unit: string;
  qty: number;
  costPerUnit: number;
  additionalCharges: number;
  total: number;
  paidNow: number;
  paidMode: PaymentMode;
  notes: string;
  date: string;
  status: 'active' | 'cancelled';
  createdBy: string;
  createdAt: string;
  deviceId: string;
}

export interface BillLine {
  itemId?: string;
  name: string;
  unit: string;
  qty: number;
  rate: number;
  cost: number;
  amount: number;
}

export interface Bill {
  id: string;
  no: string;
  type: 'sale' | 'rent';
  customerId: string;
  customerName: string;
  customerPhone: string;
  date: string; // YYYY-MM-DD
  lines: BillLine[];
  subtotal: number;
  discount: number;
  total: number;
  cash: number;
  upi: number;
  udhar: number;
  notes: string;
  status: 'active' | 'cancelled';
  cancelReason?: string;
  cancelledBy?: string;
  cancelledAt?: string;
  rentalId?: string;
  isTempNumber?: boolean;
  createdBy: string;
  createdAt: string;
  clientTime: string;
  deviceId: string;
  syncStatus?: RecordSyncStatus;
}

export interface Machine {
  id: string;
  name: string;
  machineType: string;
  ratePerHour: number;
  notes: string;
  maintenance: 'ok' | 'in_repair';
  active: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface Rental {
  id: string;
  machineId: string;
  machineName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  workLocation?: string;
  rate: number;
  startAt: string; // ISO datetime string
  meterStart?: number;
  notes: string;
  status: 'open' | 'closed' | 'conflict';
  endAt?: string;
  meterEnd?: number;
  hours?: number;
  extraCharges?: number;
  total?: number;
  billId?: string;
  createdBy: string;
  createdAt: string;
  clientTime: string;
  deviceId: string;
}

export interface ExpenseType {
  id: string;
  name: string;
  active: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface Expense {
  id: string;
  date: string;
  typeId: string;
  amount: number;
  paymentMode: PaymentMode;
  machineId?: string;
  notes: string;
  active: boolean;
  updatedAt: string;
  updatedBy: string;
  createdBy: string;
  createdAt: string;
}

export type AttentionKind =
  | 'stock_negative'
  | 'rental_double_booked'
  | 'rental_already_closed'
  | 'bill_rejected'
  | 'temp_bill_number'
  | 'duplicate_customer'
  | 'balance_mismatch'
  | 'concurrent_edit';

export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  message: string;
  recordPath: string;
  payload?: Record<string, unknown>;
  status: 'open' | 'resolved';
  resolution?: string;
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface ActivityLog {
  id: string;
  action: string;
  recordPath: string;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  userEmail: string;
  deviceId: string;
  clientTime: string;
  createdAt: string;
}

export interface ShopSnapshotData {
  shop: ShopProfile | null;
  members: ShopMember[];
  billCounterNext: number;
  billBlock: BillBlock | null;
  tempBillSeq: number;
  items: Item[];
  stockMovements: StockMovement[];
  customers: Customer[];
  suppliers: Supplier[];
  customerLedger: LedgerEntry[];
  supplierLedger: LedgerEntry[];
  purchases: Purchase[];
  bills: Bill[];
  machines: Machine[];
  rentals: Rental[];
  expenseTypes: ExpenseType[];
  expenses: Expense[];
  attention: AttentionItem[];
  activityLog: ActivityLog[];
  lastSyncAt: string | null;
  pendingCount: number;
  failedCount: number;
  lastSyncError?: string | null;
  lastAuditAt: string | null;
}

export const DEFAULT_UNITS = ['cft', 'ton', 'truck load', 'kg', 'piece', 'bag', 'litre', 'other'];
export const DEFAULT_EXPENSE_TYPES = ['Fuel', 'Labour', 'Transport', 'Electricity', 'Repairs', 'Supplies', 'Other'];
export const WALK_IN_ID = 'walk-in';
