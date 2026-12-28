import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  onSnapshot,
  setDoc,
  waitForPendingWrites,
  writeBatch,
  increment,
  runTransaction,
  type DocumentData,
  type DocumentReference,
  type WriteBatch,
} from 'firebase/firestore';
import {
  DEFAULT_EXPENSE_TYPES,
  DEFAULT_UNITS,
  WALK_IN_ID,
  type ActivityLog,
  type AttentionItem,
  type Bill,
  type BillLine,
  type Customer,
  type Expense,
  type ExpenseType,
  type Item,
  type Language,
  type LedgerEntry,
  type Machine,
  type MemberRole,
  type PaymentMode,
  type PrintFormat,
  type Purchase,
  type Rental,
  type ShopInvite,
  type ShopMember,
  type ShopProfile,
  type ShopSnapshotData,
  type StockMovement,
  type Supplier,
  type SyncState,
} from '../types/shop';
import {
  allocateBillNumber,
  calculateBillTotals,
  calculateRentalHours,
  canRoleRecordPartyPayment,
  dedupeShopMembers,
  formatFirebaseActionError,
  getPaymentReversalStatus,
  getRentalBillId,
  isPendingMemberUid,
  isSessionExpired,
  normalizeInviteEmail,
  normalizePhone,
  reconcileShopData,
  resolveInviteAction,
  roundMoney,
  sanitizeText,
  validatePartyPaymentAmount,
  validatePaymentSplit,
} from './shopLogic';
import { generateUuid, getOrCreateDeviceId, todayYmd } from './format';
import { getFirebaseServices, isFirebaseConfigured, logFirestoreError, OperationType, probeFirestoreReachability } from './firebaseConfig';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) out[k] = stripUndefined(v);
    }
    return out as T;
  }
  return value;
}

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error(timeoutMessage)), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function getDocPreferServer(ref: DocumentReference<DocumentData, DocumentData>, timeoutMs = 8000) {
  const online = typeof navigator === 'undefined' || navigator.onLine;
  if (online) {
    try {
      return await withTimeout(getDocFromServer(ref), timeoutMs, 'Timed out loading account data from Cloud Firestore.');
    } catch (err) {
      const cached = await getDoc(ref).catch(() => null);
      if (cached && cached.exists()) return cached;
      throw err;
    }
  }
  return await getDoc(ref);
}

function sortDescByTime<T extends { createdAt?: string; updatedAt?: string; date?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const ta = a.createdAt || a.date || a.updatedAt || '';
    const tb = b.createdAt || b.date || b.updatedAt || '';
    return tb.localeCompare(ta);
  });
}

const LOCAL_STORAGE_KEY = 'nirmanpro_shop_data_v1';
const SESSION_META_KEY = 'nirmanpro_session_meta_v1';

interface SessionMeta {
  lastSignInAt: string | null;
  lastOnlineAt: string | null;
}

function loadSessionMeta(): SessionMeta {
  try {
    const raw = localStorage.getItem(SESSION_META_KEY);
    if (!raw) return { lastSignInAt: null, lastOnlineAt: null };
    const parsed = JSON.parse(raw) as Partial<SessionMeta>;
    return {
      lastSignInAt: typeof parsed.lastSignInAt === 'string' ? parsed.lastSignInAt : null,
      lastOnlineAt: typeof parsed.lastOnlineAt === 'string' ? parsed.lastOnlineAt : null,
    };
  } catch {
    return { lastSignInAt: null, lastOnlineAt: null };
  }
}

function saveSessionMeta(meta: SessionMeta) {
  try {
    localStorage.setItem(SESSION_META_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors
  }
}

function createEmptyData(): ShopSnapshotData {
  return {
    shop: null,
    members: [],
    billCounterNext: 1201,
    billBlock: null,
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
    expenseTypes: [],
    expenses: [],
    attention: [],
    activityLog: [],
    lastSyncAt: null,
    pendingCount: 0,
    failedCount: 0,
    lastSyncError: null,
    lastAuditAt: null,
  };
}

function normalizeShopProfile(raw: ShopProfile | null | undefined): ShopProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  return {
    ...raw,
    name: typeof raw.name === 'string' ? raw.name : '',
    tagline: typeof raw.tagline === 'string' ? raw.tagline : '',
    address: typeof raw.address === 'string' ? raw.address : '',
    city: typeof raw.city === 'string' ? raw.city : '',
    phone1: typeof raw.phone1 === 'string' ? raw.phone1 : '',
    phone2: typeof raw.phone2 === 'string' ? raw.phone2 : '',
    language: raw.language === 'mr' || raw.language === 'hi' ? raw.language : 'en',
    defaultPrintFormat: raw.defaultPrintFormat === 'thermal' ? 'thermal' : 'a4',
    units: Array.isArray(raw.units) && raw.units.length > 0 ? raw.units : [...DEFAULT_UNITS],
    allowWalkIn: raw.allowWalkIn !== false,
    defaultLowStockLevel: Number.isFinite(raw.defaultLowStockLevel) ? raw.defaultLowStockLevel : 10,
  };
}

function loadLocalData(): ShopSnapshotData {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return createEmptyData();
    const parsed = JSON.parse(raw) as Partial<ShopSnapshotData>;
    const empty = createEmptyData();
    return {
      ...empty,
      ...parsed,
      shop: normalizeShopProfile(parsed.shop),
      members: Array.isArray(parsed.members) ? parsed.members : [],
      items: Array.isArray(parsed.items) ? parsed.items : [],
      stockMovements: Array.isArray(parsed.stockMovements) ? parsed.stockMovements : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
      customerLedger: Array.isArray(parsed.customerLedger) ? parsed.customerLedger : [],
      supplierLedger: Array.isArray(parsed.supplierLedger) ? parsed.supplierLedger : [],
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
      bills: Array.isArray(parsed.bills) ? parsed.bills : [],
      machines: Array.isArray(parsed.machines) ? parsed.machines : [],
      rentals: Array.isArray(parsed.rentals) ? parsed.rentals : [],
      expenseTypes: Array.isArray(parsed.expenseTypes) ? parsed.expenseTypes : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      attention: Array.isArray(parsed.attention) ? parsed.attention : [],
      activityLog: Array.isArray(parsed.activityLog) ? parsed.activityLog : [],
      // Never carry stale pending/failed sync errors across browser reloads
      pendingCount: 0,
      failedCount: 0,
      lastSyncError: null,
    };
  } catch {
    return createEmptyData();
  }
}

function saveLocalData(data: ShopSnapshotData) {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.error('Failed to persist local shop data:', err);
  }
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'warning' | 'danger' | 'info';
}

interface SetupInput {
  name: string;
  tagline: string;
  address: string;
  city: string;
  phone1: string;
  phone2: string;
  language: Language;
  startingBillNo: number;
  loadStarterCatalog: boolean;
}

interface ShopContextValue {
  data: ShopSnapshotData;
  firebaseEnabled: boolean;
  authReady: boolean;
  firebaseUser: User | null;
  shopLookupPending: boolean;
  shopLookupError: string | null;
  accessDenied: boolean;
  sessionExpired: boolean;
  sessionExpiredReason: 'offline_7d' | 'signin_30d' | null;
  currentMemberRole: MemberRole;
  userEmail: string;
  deviceId: string;
  syncState: SyncState;
  isOnline: boolean;
  language: Language;
  setLanguage: (lang: Language) => void;
  toasts: ToastMessage[];
  dismissToast: (id: string) => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  retryShopLookup: () => Promise<void>;
  completeSetup: (input: SetupInput) => Promise<void>;
  syncNow: () => Promise<{ ok: boolean; message: string }>;
  updateShopProfile: (patch: Partial<ShopProfile>) => void;
  updateStartingBillNumber: (num: number) => { ok: boolean; error?: string };
  addMemberEmail: (email: string, role: MemberRole) => void;
  toggleMemberActive: (uid: string) => void;
  pendingInvite: ShopInvite | null;
  joiningInvite: boolean;
  acceptPendingInvite: () => Promise<void>;
  dismissPendingInvite: () => void;
  // Items
  saveItem: (item: {
    id?: string;
    name: string;
    sku?: string;
    category?: string;
    unit: string;
    sellPrice: number;
    costPrice: number;
    openingQty?: number;
    lowLevel: number;
    notes: string;
  }) => string;
  toggleItemActive: (id: string) => void;
  adjustStock: (itemId: string, change: number, reason: string, date?: string) => { ok: boolean; error?: string };
  // Parties
  saveCustomer: (c: { id?: string; name: string; phone: string; address: string; notes: string }) => string;
  toggleCustomerActive: (id: string) => void;
  saveSupplier: (s: { id?: string; name: string; phone: string; address: string; notes: string }) => string;
  toggleSupplierActive: (id: string) => void;
  recordPayment: (params: {
    partyType: 'customer' | 'supplier';
    partyId: string;
    amount: number;
    mode: PaymentMode;
    date: string;
    notes: string;
  }) => { ok: boolean; error?: string; entry?: LedgerEntry };
  reversePayment: (params: {
    partyType: 'customer' | 'supplier';
    entryId: string;
    reason: string;
  }) => { ok: boolean; error?: string };
  // Purchases
  createPurchase: (params: {
    supplierId: string;
    invoiceRef?: string;
    itemId: string;
    qty: number;
    costPerUnit: number;
    additionalCharges: number;
    paidNow: number;
    paidMode: PaymentMode;
    date: string;
    notes: string;
  }) => { ok: boolean; error?: string };
  // Billing
  createSaleBill: (params: {
    customerId: string;
    date: string;
    lines: BillLine[];
    discount: number;
    cash: number;
    upi: number;
    notes: string;
  }) => { ok: true; bill: Bill } | { ok: false; error: string };
  cancelBill: (billId: string, reason: string) => { ok: boolean; error?: string };
  // Rentals
  saveMachine: (m: { id?: string; name: string; machineType: string; ratePerHour: number; notes: string }) => string;
  toggleMachineRepair: (machineId: string) => { ok: boolean; error?: string };
  startRental: (params: {
    machineId: string;
    customerId: string;
    rate: number;
    workLocation: string;
    startAt: string;
    meterStart?: number;
    notes: string;
  }) => { ok: true; rental: Rental } | { ok: false; error: string };
  endRentalAndBill: (params: {
    rentalId: string;
    endAt: string;
    meterEnd?: number;
    extraCharges: number;
    cash: number;
    upi: number;
    notes: string;
  }) => { ok: true; bill: Bill } | { ok: false; error: string };
  // Expenses
  saveExpenseType: (name: string, id?: string) => { ok: boolean; error?: string };
  removeOrArchiveExpenseType: (id: string) => { ok: boolean; error?: string };
  saveExpense: (e: {
    id?: string;
    date: string;
    typeId: string;
    amount: number;
    paymentMode: PaymentMode;
    machineId?: string;
    notes: string;
  }) => { ok: boolean; error?: string };
  // Attention & Audit
  runIntegrityCheck: () => number;
  resolveAttention: (id: string, resolution: string, action?: 'fix_balance' | 'merge_customers' | 'cancel_conflict_rental' | 'assign_bill_number') => void;
  exportBackupJson: () => string;
  resetLocalPreview: () => void;
}

const ShopContext = createContext<ShopContextValue | null>(null);

export const ShopProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isOnline = useOnlineStatus();
  const firebaseEnabled = isFirebaseConfigured();
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);
  const [data, setData] = useState<ShopSnapshotData>(() => loadLocalData());
  const [language, setLanguageState] = useState<Language>(() => loadLocalData().shop?.language || 'en');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [shopLookupPending, setShopLookupPending] = useState(false);
  const [shopLookupError, setShopLookupError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [pendingInvite, setPendingInvite] = useState<ShopInvite | null>(null);
  const [joiningInvite, setJoiningInvite] = useState(false);
  const [sessionMeta, setSessionMeta] = useState<SessionMeta>(() => loadSessionMeta());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const pendingWritesRef = useRef<Record<string, boolean>>({});
  const syncedInvitesRef = useRef<Set<string>>(new Set());
  const setupInProgressRef = useRef(false);

  const userEmail = firebaseUser?.email || data.shop?.ownerEmail || 'owner@local-device';

  const currentMemberRole: MemberRole = useMemo(() => {
    if (!firebaseEnabled) return 'owner';
    if (!firebaseUser) return 'staff';
    if (data.shop?.ownerUid && data.shop.ownerUid === firebaseUser.uid) return 'owner';
    const match = data.members.find((m) => m.uid === firebaseUser.uid && m.active);
    if (match) return match.role;
    return data.shop?.ownerUid && data.shop.ownerUid !== firebaseUser.uid ? 'staff' : 'owner';
  }, [firebaseEnabled, firebaseUser, data.shop?.ownerUid, data.members]);

  const sessionCheck = useMemo(() => {
    if (!firebaseEnabled || !firebaseUser) return { expired: false as const };
    return isSessionExpired({
      lastSignInAt: sessionMeta.lastSignInAt,
      lastOnlineAt: sessionMeta.lastOnlineAt,
      isOnline,
    });
  }, [firebaseEnabled, firebaseUser, sessionMeta.lastSignInAt, sessionMeta.lastOnlineAt, isOnline]);

  useEffect(() => {
    if (!firebaseEnabled || !firebaseUser || !isOnline) return;
    const nowIso = new Date().toISOString();
    setSessionMeta((prev) => {
      const next: SessionMeta = { lastSignInAt: prev.lastSignInAt || nowIso, lastOnlineAt: nowIso };
      saveSessionMeta(next);
      return next;
    });
  }, [firebaseEnabled, firebaseUser, isOnline]);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    const id = generateUuid();
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist local cache debounced (500ms) so scrolling & live sync never freeze the main thread
  const saveTimerRef = useRef<number | null>(null);
  const latestDataRef = useRef<ShopSnapshotData>(data);
  latestDataRef.current = data;

  useEffect(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      saveLocalData(latestDataRef.current);
    }, 500);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [data]);

  useEffect(() => {
    const flush = () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        if (latestDataRef.current.shop) saveLocalData(latestDataRef.current);
      }
    };
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, []);

  const resolveUserAccountShop = useCallback(
    async (user: User, isCancelled?: () => boolean) => {
      if (!firebaseEnabled) return;
      const services = getFirebaseServices();
      if (!services) return;
      const shouldBlock = !latestDataRef.current.shop;
      if (shouldBlock) setShopLookupPending(true);
      setShopLookupError(null);

      try {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          const probe = await probeFirestoreReachability();
          if (isCancelled?.()) return;
          if (!probe.ok) {
            if (!latestDataRef.current.shop) {
              setShopLookupError(probe.message);
            }
            return;
          }
        }

        const emailLower = user.email ? normalizeInviteEmail(user.email) : '';
        const [userDoc, inviteDoc] = await Promise.all([
          getDocPreferServer(doc(services.db, 'users', user.uid)),
          emailLower ? getDocPreferServer(doc(services.db, 'shopInvites', emailLower)).catch(() => null) : Promise.resolve(null),
        ]);
        if (isCancelled?.()) return;

        const shopIds = userDoc.exists()
          ? (((userDoc.data().shopIds as string[]) || []).filter((id) => typeof id === 'string' && id))
          : [];
        const invite = inviteDoc?.exists() ? (inviteDoc.data() as ShopInvite) : null;
        const resolution = resolveInviteAction({ currentShopId: shopIds[0] || null, invite });

        if (resolution === 'auto_join' && invite && emailLower) {
          const nowIso = new Date().toISOString();
          const memberRecord: ShopMember = {
            uid: user.uid,
            email: emailLower,
            role: invite.role,
            active: true,
            addedBy: invite.invitedBy || '',
            addedAt: invite.invitedAt || nowIso,
          };
          const batch = writeBatch(services.db);
          batch.set(doc(services.db, 'shops', invite.shopId, 'members', user.uid), stripUndefined(memberRecord));
          batch.set(
            doc(services.db, 'users', user.uid),
            {
              email: user.email || emailLower,
              name: user.displayName || invite.shopName || 'Team Member',
              shopIds: [invite.shopId],
              createdAt: nowIso,
            },
            { merge: true }
          );
          await batch.commit();
          if (invite.pendingMemberId && isPendingMemberUid(invite.pendingMemberId)) {
            await deleteDoc(doc(services.db, 'shops', invite.shopId, 'members', invite.pendingMemberId)).catch(() => undefined);
          }
          const joinedShopDoc = await getDocPreferServer(doc(services.db, 'shops', invite.shopId));
          if (isCancelled?.() || !joinedShopDoc.exists()) return;
          const joinedShop = normalizeShopProfile(joinedShopDoc.data() as ShopProfile);
          if (joinedShop) {
            localStorage.removeItem(LOCAL_STORAGE_KEY);
            setPendingInvite(null);
            setData({
              ...createEmptyData(),
              shop: joinedShop,
              members: [memberRecord],
              lastSyncAt: new Date().toISOString(),
            });
            setLanguageState(joinedShop.language || 'en');
            notify(`Joined ${joinedShop.name} as ${invite.role}.`, 'success');
          }
          return;
        }

        if (resolution === 'offer_switch' && invite) {
          setPendingInvite(invite);
        } else {
          setPendingInvite(null);
        }

        if (latestDataRef.current.shop?.ownerUid === 'local-owner') {
          localStorage.removeItem(LOCAL_STORAGE_KEY);
          setData(createEmptyData());
        }

        if (shopIds.length === 0) {
          if (latestDataRef.current.shop && (userDoc.exists() || latestDataRef.current.shop.ownerUid !== user.uid)) {
            localStorage.removeItem(LOCAL_STORAGE_KEY);
            setData(createEmptyData());
          }
          return;
        }

        let sawRevoked = false;
        for (const targetShopId of shopIds) {
          const memberDoc = await getDocPreferServer(doc(services.db, 'shops', targetShopId, 'members', user.uid));
          if (isCancelled?.()) return;
          if (!memberDoc.exists()) continue;
          if (memberDoc.data().active === false) {
            sawRevoked = true;
            continue;
          }
          const shopDoc = await getDocPreferServer(doc(services.db, 'shops', targetShopId));
          if (isCancelled?.()) return;
          if (!shopDoc.exists()) continue;
          const shopData = normalizeShopProfile(shopDoc.data() as ShopProfile);
          if (shopData) {
            setData((prev) => ({
              ...prev,
              shop: shopData,
              failedCount: 0,
              lastSyncError: null,
              lastSyncAt: new Date().toISOString(),
            }));
            setLanguageState(shopData.language || 'en');
            return;
          }
        }

        if (sawRevoked) {
          localStorage.removeItem(LOCAL_STORAGE_KEY);
          setData(createEmptyData());
          setAccessDenied(true);
        }
      } catch (err) {
        if (isCancelled?.()) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('offline') || msg.toLowerCase().includes('unavailable')) {
          console.warn('Firestore initial fetch deferred while offline; will sync automatically when connected.');
        } else {
          logFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
        const readableErr = formatFirebaseActionError(
          err,
          'Could not check your shop account from Cloud Firestore. Check your internet connection and tap Retry.'
        );
        if (!latestDataRef.current.shop) {
          setShopLookupError(readableErr);
        } else {
          setData((prev) => ({
            ...prev,
            failedCount: Math.max(1, prev.failedCount),
            lastSyncError: readableErr,
          }));
        }
      } finally {
        if (!isCancelled?.()) {
          setShopLookupPending(false);
        }
      }
    },
    [firebaseEnabled, notify]
  );

  // Listen to Firebase Auth when configured (non-blocking when cached; awaits shop lookup when uncached)
  useEffect(() => {
    if (!firebaseEnabled) return;
    const services = getFirebaseServices();
    if (!services) return;
    let cancelled = false;
    const authFallbackTimer = window.setTimeout(() => {
      if (!cancelled) setAuthReady(true);
    }, 2000);

    getRedirectResult(services.auth)
      .then((res) => {
        if (!cancelled && res?.user) {
          const nowIso = new Date().toISOString();
          const nextMeta: SessionMeta = { lastSignInAt: nowIso, lastOnlineAt: nowIso };
          saveSessionMeta(nextMeta);
          setSessionMeta(nextMeta);
        }
      })
      .catch((err) => {
        console.error('Redirect sign-in error:', err instanceof Error ? err.message : String(err));
      });

    let userDocUnsub: (() => void) | null = null;
    const unsub = onAuthStateChanged(services.auth, (user) => {
      if (cancelled) return;
      if (userDocUnsub) {
        userDocUnsub();
        userDocUnsub = null;
      }
      window.clearTimeout(authFallbackTimer);
      setFirebaseUser(user);
      setAccessDenied(false);

      if (!user) {
        setShopLookupPending(false);
        setShopLookupError(null);
        setAuthReady(true);
        return;
      }

      if (!user.emailVerified) {
        setShopLookupPending(false);
        setShopLookupError(null);
        setAccessDenied(true);
        setAuthReady(true);
        return;
      }

      const nowIso = new Date().toISOString();
      setSessionMeta((prev) => {
        const signInTime = user.metadata.lastSignInTime
          ? new Date(user.metadata.lastSignInTime).toISOString()
          : prev.lastSignInAt || nowIso;
        const next: SessionMeta = { lastSignInAt: signInTime, lastOnlineAt: nowIso };
        saveSessionMeta(next);
        return next;
      });

      if (!latestDataRef.current.shop) {
        setShopLookupPending(true);
      }
      setShopLookupError(null);
      setAuthReady(true);

      void resolveUserAccountShop(user, () => cancelled);

      // Live watch on users/{uid} so another device/tab creating or linking a shop updates this browser automatically
      userDocUnsub = onSnapshot(
        doc(services.db, 'users', user.uid),
        (snap) => {
          if (cancelled || setupInProgressRef.current || !snap.exists()) return;
          const liveShopIds = ((snap.data().shopIds as string[]) || []).filter((id) => typeof id === 'string' && id);
          if (liveShopIds.length === 0) return;
          const primaryId = liveShopIds[0];
          if (!latestDataRef.current.shop || latestDataRef.current.shop.id !== primaryId) {
            void resolveUserAccountShop(user, () => cancelled);
          }
        },
        (err) => {
          logFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      );
    });

    return () => {
      cancelled = true;
      window.clearTimeout(authFallbackTimer);
      if (userDocUnsub) userDocUnsub();
      unsub();
    };
  }, [firebaseEnabled, resolveUserAccountShop]);

  // Wake up Firestore network transport whenever the device comes back online, and probe reachability fast when signed in
  useEffect(() => {
    if (!firebaseEnabled || !isOnline) return;
    const services = getFirebaseServices();
    if (!services) return;
    enableNetwork(services.db).catch(() => undefined);
    if (!firebaseUser) return;
    let cancelled = false;
    void probeFirestoreReachability().then((probe) => {
      if (cancelled) return;
      if (!probe.ok) {
        setData((prev) => ({
          ...prev,
          failedCount: Math.max(1, prev.failedCount),
          lastSyncError: probe.message,
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [firebaseEnabled, isOnline, firebaseUser, data.shop?.id]);

  // Subscribe to Firestore subcollections & metadata when authenticated & shop exists
  useEffect(() => {
    if (!firebaseEnabled || !firebaseUser || !data.shop?.id || accessDenied) return;
    const services = getFirebaseServices();
    if (!services) return;
    const shopId = data.shop.id;
    const unsubs: Array<() => void> = [];
    pendingWritesRef.current = {};

    // Coalesce bursty Firestore snapshot ticks into a single state update per frame window
    let pendingPatch: Partial<ShopSnapshotData> = {};
    let pendingSyncTs: string | undefined;
    let pendingDirty = false;
    let flushTimer: number | null = null;
    const serverSyncedKeys: Record<string, boolean> = {};

    const scheduleFlush = () => {
      if (flushTimer !== null) return;
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        if (!pendingDirty) return;
        const patch = pendingPatch;
        const syncTs = pendingSyncTs;
        pendingPatch = {};
        pendingSyncTs = undefined;
        pendingDirty = false;
        const totalPending = Object.values(pendingWritesRef.current).filter(Boolean).length;
        const anyServerSynced = Object.values(serverSyncedKeys).some(Boolean);
        setData((prev) => ({
          ...prev,
          ...patch,
          lastSyncAt: syncTs ?? prev.lastSyncAt,
          pendingCount: totalPending,
          ...(anyServerSynced && totalPending === 0 && (prev.failedCount > 0 || prev.lastSyncError)
            ? { failedCount: 0, lastSyncError: null }
            : {}),
        }));
      }, 60);
    };

    const queuePending = (key: string, hasPending: boolean, fromCache: boolean) => {
      const prevFlag = pendingWritesRef.current[key];
      pendingWritesRef.current[key] = hasPending;
      if (prevFlag !== hasPending) pendingDirty = true;
      if (!fromCache) {
        const firstServerAck = !serverSyncedKeys[key];
        serverSyncedKeys[key] = true;
        pendingSyncTs = new Date().toISOString();
        if (firstServerAck || latestDataRef.current.failedCount > 0 || latestDataRef.current.lastSyncError) {
          pendingDirty = true;
        }
      }
      scheduleFlush();
    };

    const recordListenerError = (err: unknown, op: OperationType, path: string) => {
      logFirestoreError(err, op, path);
      const msg = formatFirebaseActionError(err, 'Cloud sync failed.');
      setData((prev) => ({ ...prev, failedCount: prev.failedCount + 1, lastSyncError: msg }));
    };

    const bind = <T,>(sub: string, field: keyof ShopSnapshotData, sort = false) => {
      const colRef = collection(services.db, 'shops', shopId, sub);
      let initialized = false;
      unsubs.push(
        onSnapshot(
          colRef,
          { includeMetadataChanges: true },
          (snap) => {
            const hasChanges = !initialized || snap.docChanges().length > 0;
            const prevPending = pendingWritesRef.current[sub];
            if (!hasChanges && prevPending === snap.metadata.hasPendingWrites && snap.metadata.fromCache) {
              return;
            }
            if (hasChanges) {
              initialized = true;
              const rawRows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
              const rows = sort ? (sortDescByTime(rawRows as Array<{ createdAt?: string; updatedAt?: string; date?: string }>) as T[]) : rawRows;
              (pendingPatch as Record<string, unknown>)[field] = rows;
              pendingDirty = true;
            }
            queuePending(sub, snap.metadata.hasPendingWrites, snap.metadata.fromCache);
          },
          (err) => recordListenerError(err, OperationType.LIST, `shops/${shopId}/${sub}`)
        )
      );
    };

    // Shop root live sync (name, units, language, preferences)
    unsubs.push(
      onSnapshot(
        doc(services.db, 'shops', shopId),
        { includeMetadataChanges: true },
        (snap) => {
          if (!snap.exists()) return;
          const shopData = normalizeShopProfile(snap.data() as ShopProfile);
          if (!shopData) return;
          pendingPatch.shop = shopData;
          pendingDirty = true;
          queuePending('shop', snap.metadata.hasPendingWrites, snap.metadata.fromCache);
          if (shopData.language) setLanguageState((prevLang) => (prevLang === shopData.language ? prevLang : shopData.language));
        },
        (err) => recordListenerError(err, OperationType.GET, `shops/${shopId}`)
      )
    );

    unsubs.push(() => {
      if (flushTimer !== null) {
        window.clearTimeout(flushTimer);
        flushTimer = null;
      }
    });

    // Bill counter live sync
    unsubs.push(
      onSnapshot(
        doc(services.db, 'shops', shopId, 'meta', 'billCounter'),
        (snap) => {
          if (!snap.exists()) return;
          const next = Number(snap.data().next);
          if (Number.isFinite(next) && next >= 1) {
            setData((prev) => ({ ...prev, billCounterNext: next }));
          }
        },
        (err) => recordListenerError(err, OperationType.GET, `shops/${shopId}/meta/billCounter`)
      )
    );

    // Device bill block live sync (even 4-segment document path)
    unsubs.push(
      onSnapshot(
        doc(services.db, 'shops', shopId, 'billBlocks', deviceId),
        (snap) => {
          if (!snap.exists()) return;
          setData((prev) => ({ ...prev, billBlock: snap.data() as ShopSnapshotData['billBlock'] }));
        },
        (err) => recordListenerError(err, OperationType.GET, `shops/${shopId}/billBlocks/${deviceId}`)
      )
    );

    // Remote revocation guard: watch own membership document in real time
    unsubs.push(
      onSnapshot(
        doc(services.db, 'shops', shopId, 'members', firebaseUser.uid),
        (snap) => {
          if (snap.exists() && snap.data().active === false) {
            localStorage.removeItem(LOCAL_STORAGE_KEY);
            localStorage.removeItem(SESSION_META_KEY);
            setData(createEmptyData());
            setAccessDenied(true);
            firebaseSignOut(services.auth).catch(() => undefined);
            notify('Your access to this shop was revoked by the owner.', 'warning');
          }
        },
        (err) => recordListenerError(err, OperationType.GET, `shops/${shopId}/members/${firebaseUser.uid}`)
      )
    );

    bind<ShopMember>('members', 'members');
    bind<Item>('items', 'items');
    bind<StockMovement>('stockMovements', 'stockMovements', true);
    bind<Customer>('customers', 'customers');
    bind<Supplier>('suppliers', 'suppliers');
    bind<LedgerEntry>('customerLedger', 'customerLedger', true);
    bind<LedgerEntry>('supplierLedger', 'supplierLedger', true);
    bind<Purchase>('purchases', 'purchases', true);
    bind<Bill>('bills', 'bills', true);
    bind<Machine>('machines', 'machines');
    bind<Rental>('rentals', 'rentals', true);
    bind<ExpenseType>('expenseTypes', 'expenseTypes');
    bind<Expense>('expenses', 'expenses', true);
    bind<AttentionItem>('attention', 'attention', true);
    bind<ActivityLog>('activityLog', 'activityLog', true);

    return () => unsubs.forEach((u) => u());
  }, [firebaseEnabled, firebaseUser, data.shop?.id, accessDenied, deviceId, notify]);

  // Backfill email-indexed shopInvites for any pending members added earlier by the owner
  useEffect(() => {
    if (!firebaseEnabled || !firebaseUser || !data.shop?.id || currentMemberRole !== 'owner') return;
    const services = getFirebaseServices();
    if (!services) return;
    const shopId = data.shop.id;
    const shopName = data.shop.name || 'NirmanPro Shop';
    for (const m of data.members) {
      if (!isPendingMemberUid(m.uid) || !m.active) continue;
      const cleanEmail = normalizeInviteEmail(m.email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) continue;
      const cacheKey = `${shopId}:${cleanEmail}:${m.role}:${m.active}`;
      if (syncedInvitesRef.current.has(cacheKey)) continue;
      syncedInvitesRef.current.add(cacheKey);
      const inviteDoc: ShopInvite = {
        email: cleanEmail,
        shopId,
        shopName: sanitizeText(shopName, 160) || 'NirmanPro Shop',
        role: m.role,
        active: m.active,
        pendingMemberId: m.uid,
        invitedBy: m.addedBy || userEmail,
        invitedAt: m.addedAt || new Date().toISOString(),
      };
      setDoc(doc(services.db, 'shopInvites', cleanEmail), stripUndefined(inviteDoc), { merge: true }).catch((err) => {
        syncedInvitesRef.current.delete(cacheKey);
        logFirestoreError(err, OperationType.WRITE, `shopInvites/${cleanEmail}`);
      });
    }
  }, [firebaseEnabled, firebaseUser, data.shop?.id, data.shop?.name, data.members, currentMemberRole, userEmail]);

  const syncState: SyncState = useMemo(() => {
    if (!firebaseEnabled) return 'local';
    if (!isOnline) return 'offline';
    if (data.failedCount > 0) return 'failed';
    if (data.pendingCount > 0) return 'pending';
    return 'online';
  }, [firebaseEnabled, isOnline, data.failedCount, data.pendingCount]);

  // Execute an atomic Firestore writeBatch when cloud sync is active
  const commitCloudBatch = useCallback(
    (path: string, logEntry: ActivityLog | null, build: (batch: WriteBatch, shopId: string, db: NonNullable<ReturnType<typeof getFirebaseServices>>['db']) => void) => {
      if (!firebaseEnabled || !firebaseUser || !data.shop?.id) return;
      const services = getFirebaseServices();
      if (!services) return;
      const shopId = data.shop.id;
      try {
        const batch = writeBatch(services.db);
        build(batch, shopId, services.db);
        if (logEntry) {
          const safeLog: ActivityLog = {
            ...logEntry,
            action: logEntry.action.slice(0, 80),
            summary: logEntry.summary.slice(0, 400),
            userEmail: logEntry.userEmail.slice(0, 200),
          };
          batch.set(doc(services.db, 'shops', shopId, 'activityLog', safeLog.id), stripUndefined(safeLog));
        }
        batch
          .commit()
          .then(() => {
            setData((prev) => ({
              ...prev,
              failedCount: 0,
              lastSyncError: null,
              lastSyncAt: new Date().toISOString(),
            }));
          })
          .catch((err) => {
            logFirestoreError(err, OperationType.WRITE, path);
            const msg = formatFirebaseActionError(err, 'Could not sync latest change to cloud. Check connection or Firestore rules.');
            setData((prev) => ({ ...prev, failedCount: prev.failedCount + 1, lastSyncError: msg }));
            notify(msg, 'warning');
          });
      } catch (err) {
        logFirestoreError(err, OperationType.WRITE, path);
        const msg = formatFirebaseActionError(err, 'Could not prepare cloud sync write. Please check data and try again.');
        setData((prev) => ({ ...prev, failedCount: prev.failedCount + 1, lastSyncError: msg }));
        notify(msg, 'warning');
      }
    },
    [firebaseEnabled, firebaseUser, data.shop?.id, notify]
  );

  // Helper to update state atomically with an Activity Log entry (and optional Firestore batch)
  const commitMutation = useCallback(
    (
      updater: (prev: ShopSnapshotData, nowIso: string) => ShopSnapshotData,
      log: { action: string; recordPath: string; summary: string; before?: Record<string, unknown> | null; after?: Record<string, unknown> | null },
      cloudBuild?: (batch: WriteBatch, shopId: string, db: NonNullable<ReturnType<typeof getFirebaseServices>>['db'], nowIso: string) => void
    ) => {
      if (currentMemberRole === 'accountant') {
        notify('Accountant access is read-only. Ask the owner to make changes.', 'warning');
        return;
      }
      const nowIso = new Date().toISOString();
      const logEntry: ActivityLog = {
        id: generateUuid(),
        action: sanitizeText(log.action, 80),
        recordPath: log.recordPath,
        summary: sanitizeText(log.summary, 400),
        before: log.before ?? null,
        after: log.after ?? null,
        userEmail: sanitizeText(userEmail, 200),
        deviceId,
        clientTime: nowIso,
        createdAt: nowIso,
      };
      setData((prev) => {
        const next = updater(prev, nowIso);
        return {
          ...next,
          activityLog: [logEntry, ...next.activityLog],
        };
      });
      commitCloudBatch(log.recordPath, logEntry, (batch, shopId, db) => {
        if (cloudBuild) cloudBuild(batch, shopId, db, nowIso);
      });
    },
    [currentMemberRole, userEmail, deviceId, commitCloudBatch, notify]
  );

  const setLanguage = useCallback(
    (lang: Language) => {
      setLanguageState(lang);
      setData((prev) => {
        if (!prev.shop) return prev;
        return { ...prev, shop: { ...prev.shop, language: lang } };
      });
      if (firebaseEnabled && firebaseUser && data.shop?.id && data.shop.ownerUid && currentMemberRole === 'owner') {
        const services = getFirebaseServices();
        if (services) {
          setDoc(doc(services.db, 'shops', data.shop.id), { language: lang }, { merge: true }).catch((err) => {
            logFirestoreError(err, OperationType.UPDATE, `shops/${data.shop!.id}`);
          });
        }
      }
    },
    [firebaseEnabled, firebaseUser, data.shop?.id, data.shop?.ownerUid, currentMemberRole]
  );

  const signInWithGoogle = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    try {
      const isIosStandalone =
        typeof window !== 'undefined' &&
        /iPad|iPhone|iPod/.test(navigator.userAgent) &&
        (window.navigator as unknown as { standalone?: boolean }).standalone === true;
      if (isIosStandalone) {
        await signInWithRedirect(services.auth, services.googleProvider);
        return;
      }
      const cred = await signInWithPopup(services.auth, services.googleProvider);
      if (cred?.user) {
        const nowIso = new Date().toISOString();
        const nextMeta: SessionMeta = { lastSignInAt: nowIso, lastOnlineAt: nowIso };
        saveSessionMeta(nextMeta);
        setSessionMeta(nextMeta);
      }
    } catch (err) {
      const msg = formatFirebaseActionError(err, 'Could not sign in with Google. Please try again.');
      notify(msg, 'danger');
      throw new Error(msg);
    }
  }, [notify]);

  const signOutUser = useCallback(async () => {
    const services = getFirebaseServices();
    if (services) {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        await withTimeout(waitForPendingWrites(services.db), 2500, 'flush').catch(() => undefined);
      }
      await firebaseSignOut(services.auth);
    }
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    localStorage.removeItem(SESSION_META_KEY);
    setSessionMeta({ lastSignInAt: null, lastOnlineAt: null });
    setData(createEmptyData());
    setPendingInvite(null);
    setAccessDenied(false);
    setShopLookupPending(false);
    setShopLookupError(null);
    setFirebaseUser(null);
    notify('Signed out and cleared local device cache safely.', 'info');
  }, [notify]);

  const retryShopLookup = useCallback(async () => {
    if (!firebaseUser) return;
    await resolveUserAccountShop(firebaseUser);
  }, [firebaseUser, resolveUserAccountShop]);

  const dismissPendingInvite = useCallback(() => {
    setPendingInvite(null);
  }, []);

  const acceptPendingInvite = useCallback(async () => {
    if (!firebaseEnabled || !firebaseUser || !pendingInvite) return;
    const services = getFirebaseServices();
    if (!services) return;
    const emailLower = firebaseUser.email ? normalizeInviteEmail(firebaseUser.email) : '';
    if (!emailLower) return;
    setJoiningInvite(true);
    try {
      const nowIso = new Date().toISOString();
      const memberRecord: ShopMember = {
        uid: firebaseUser.uid,
        email: emailLower,
        role: pendingInvite.role,
        active: true,
        addedBy: pendingInvite.invitedBy || '',
        addedAt: pendingInvite.invitedAt || nowIso,
      };
      const userSnap = await getDoc(doc(services.db, 'users', firebaseUser.uid));
      const existingShopIds = userSnap.exists() ? ((userSnap.data().shopIds as string[]) || []) : [];
      const nextShopIds = [pendingInvite.shopId, ...existingShopIds.filter((id) => id !== pendingInvite.shopId)].slice(0, 10);

      const batch = writeBatch(services.db);
      batch.set(doc(services.db, 'shops', pendingInvite.shopId, 'members', firebaseUser.uid), stripUndefined(memberRecord));
      batch.set(
        doc(services.db, 'users', firebaseUser.uid),
        {
          email: firebaseUser.email || emailLower,
          name: firebaseUser.displayName || pendingInvite.shopName || 'Team Member',
          shopIds: nextShopIds,
          createdAt: nowIso,
        },
        { merge: true }
      );
      await batch.commit();
      if (pendingInvite.pendingMemberId && isPendingMemberUid(pendingInvite.pendingMemberId)) {
        await deleteDoc(doc(services.db, 'shops', pendingInvite.shopId, 'members', pendingInvite.pendingMemberId)).catch(() => undefined);
      }

      const shopDoc = await getDoc(doc(services.db, 'shops', pendingInvite.shopId));
      if (!shopDoc.exists()) {
        notify('Invited shop could not be loaded.', 'warning');
        return;
      }
      const shopData = normalizeShopProfile(shopDoc.data() as ShopProfile);
      if (!shopData) return;

      localStorage.removeItem(LOCAL_STORAGE_KEY);
      setData({
        ...createEmptyData(),
        shop: shopData,
        members: [memberRecord],
        lastSyncAt: new Date().toISOString(),
      });
      setLanguageState(shopData.language || 'en');
      setPendingInvite(null);
      notify(`Switched to ${shopData.name} (${pendingInvite.role}).`, 'success');
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${pendingInvite.shopId}/members/${firebaseUser.uid}`);
      notify('Could not join the invited shop yet. Make sure the latest Firestore rules are published.', 'danger');
    } finally {
      setJoiningInvite(false);
    }
  }, [firebaseEnabled, firebaseUser, pendingInvite, notify]);

  const completeSetup = useCallback(
    async (input: SetupInput) => {
      const nowIso = new Date().toISOString();
      const today = todayYmd();
      const shopId = generateUuid();
      const startNo = Math.max(1, Math.round(input.startingBillNo || 1201));
      const shop: ShopProfile = {
        id: shopId,
        name: sanitizeText(input.name, 160),
        tagline: sanitizeText(input.tagline, 160),
        address: sanitizeText(input.address, 250),
        city: sanitizeText(input.city, 120),
        phone1: sanitizeText(input.phone1, 20),
        phone2: sanitizeText(input.phone2, 20),
        language: input.language,
        defaultPrintFormat: 'a4',
        units: [...DEFAULT_UNITS],
        allowWalkIn: true,
        defaultLowStockLevel: 10,
        ownerUid: firebaseUser?.uid || 'local-owner',
        ownerEmail: firebaseUser?.email || 'owner@local-device',
        schemaVersion: 1,
        createdAt: nowIso,
      };
      const expenseTypes: ExpenseType[] = DEFAULT_EXPENSE_TYPES.map((name) => ({
        id: generateUuid(),
        name,
        active: true,
        updatedAt: nowIso,
        updatedBy: shop.ownerEmail,
      }));
      const members: ShopMember[] = [
        {
          uid: shop.ownerUid,
          email: shop.ownerEmail,
          role: 'owner',
          active: true,
          addedBy: shop.ownerEmail,
          addedAt: nowIso,
        },
      ];

      // Optional user-requested starter items (never silently seeded as mock data)
      const items: Item[] = [];
      const stockMovements: StockMovement[] = [];
      const machines: Machine[] = [];
      const customers: Customer[] = [];
      const suppliers: Supplier[] = [];

      if (input.loadStarterCatalog) {
        const starterItems = [
          { name: 'River Sand (रेती)', category: 'Aggregates', unit: 'cft', sellPrice: 52, costPrice: 38, qty: 800, lowLevel: 150 },
          { name: 'Crushed Gravel 20mm (खडी)', category: 'Aggregates', unit: 'cft', sellPrice: 46, costPrice: 34, qty: 650, lowLevel: 150 },
          { name: 'Red Bricks (विटा)', category: 'Masonry', unit: 'piece', sellPrice: 9, costPrice: 6.5, qty: 5000, lowLevel: 1000 },
          { name: 'Portland Cement 50kg', category: 'Cement', unit: 'bag', sellPrice: 390, costPrice: 345, qty: 120, lowLevel: 25 },
          { name: 'GI Roof Sheet 10ft', category: 'Roofing', unit: 'piece', sellPrice: 780, costPrice: 670, qty: 8, lowLevel: 10 },
          { name: 'NPK Fertilizer 50kg', category: 'Farm Supply', unit: 'bag', sellPrice: 1350, costPrice: 1220, qty: 45, lowLevel: 10 },
        ];
        for (const s of starterItems) {
          const id = generateUuid();
          items.push({
            id,
            ...s,
            notes: 'Starter catalog item',
            active: true,
            updatedAt: nowIso,
            updatedBy: shop.ownerEmail,
          });
          stockMovements.push({
            id: generateUuid(),
            itemId: id,
            itemName: s.name,
            change: s.qty,
            type: 'opening',
            refId: 'setup',
            reason: 'Opening stock during setup',
            date: today,
            deviceId,
            createdBy: shop.ownerEmail,
            createdAt: nowIso,
            clientTime: nowIso,
          });
        }
        machines.push(
          {
            id: generateUuid(),
            name: 'JCB 3DX Excavator',
            machineType: 'JCB',
            ratePerHour: 1100,
            notes: 'With operator',
            maintenance: 'ok',
            active: true,
            updatedAt: nowIso,
            updatedBy: shop.ownerEmail,
          },
          {
            id: generateUuid(),
            name: 'Mahindra 575 Tractor & Trolley',
            machineType: 'Tractor',
            ratePerHour: 650,
            notes: 'Transport & farm work',
            maintenance: 'ok',
            active: true,
            updatedAt: nowIso,
            updatedBy: shop.ownerEmail,
          }
        );
        customers.push({
          id: generateUuid(),
          name: 'Rajesh Patil',
          phone: '9823011223',
          address: input.city.trim() || 'Main Road',
          notes: 'Regular contractor',
          active: true,
          balance: 0,
          updatedAt: nowIso,
          updatedBy: shop.ownerEmail,
        });
        suppliers.push({
          id: generateUuid(),
          name: 'Sahyadri Quarries & Traders',
          phone: '9822044556',
          address: 'MIDC Area',
          notes: 'Sand & gravel supplier',
          active: true,
          balance: 0,
          updatedAt: nowIso,
          updatedBy: shop.ownerEmail,
        });
      }

      const nextData: ShopSnapshotData = {
        ...createEmptyData(),
        shop,
        members,
        billCounterNext: startNo + 50,
        billBlock: { deviceId, from: startNo, to: startNo + 49, usedUpTo: startNo - 1, reservedAt: nowIso },
        items,
        stockMovements,
        customers,
        suppliers,
        machines,
        expenseTypes,
        activityLog: [
          {
            id: generateUuid(),
            action: 'shop_setup',
            recordPath: `shops/${shopId}`,
            summary: `Shop "${shop.name}" created (starting bill #${startNo})`,
            userEmail: shop.ownerEmail,
            deviceId,
            clientTime: nowIso,
            createdAt: nowIso,
          },
        ],
      };

      // Write to Firestore if Firebase is enabled.
      // Step 1 creates users/{uid}, shops/{shopId}, and members/{uid} first because
      // Firestore subcollection rules require exists(.../members/{uid}) to already be committed.
      const services = getFirebaseServices();
      setupInProgressRef.current = true;
      try {
        if (firebaseEnabled) {
          if (!services || !firebaseUser) {
            const msg = 'Please sign in with your Google account first before creating a shop.';
            notify(msg, 'danger');
            throw new Error(msg);
          }
          if (!firebaseUser.emailVerified) {
            const msg = 'Your Google email must be verified before creating a shop.';
            notify(msg, 'danger');
            throw new Error(msg);
          }

          await enableNetwork(services.db).catch(() => undefined);
          const probe = await probeFirestoreReachability();
          if (!probe.ok) {
            notify(probe.message, 'danger');
            throw new Error(probe.message);
          }

          const existingUserSnap = await getDocPreferServer(
            doc(services.db, 'users', firebaseUser.uid),
            4000
          ).catch(() => null);
          const existingShopIds = existingUserSnap?.exists()
            ? (((existingUserSnap.data().shopIds as string[]) || []).filter((id) => typeof id === 'string' && id))
            : [];
          const nextShopIds = [shopId, ...existingShopIds.filter((id) => id !== shopId)].slice(0, 10);

          try {
            const rootBatch = writeBatch(services.db);
            rootBatch.set(
              doc(services.db, 'users', firebaseUser.uid),
              {
                email: firebaseUser.email || '',
                name: sanitizeText(firebaseUser.displayName || shop.name, 160),
                shopIds: nextShopIds,
                createdAt: nowIso,
              },
              { merge: true }
            );
            rootBatch.set(doc(services.db, 'shops', shopId), stripUndefined(shop));
            rootBatch.set(doc(services.db, 'shops', shopId, 'members', firebaseUser.uid), stripUndefined(members[0]));
            await withTimeout(
              rootBatch.commit(),
              15000,
              'Cloud save timed out while creating your shop. Check your internet connection, confirm Cloud Firestore database exists, and verify firestore.rules are published.'
            );
          } catch (err) {
            logFirestoreError(err, OperationType.WRITE, `shops/${shopId}`);
            const msg = formatFirebaseActionError(err, 'Could not save your shop profile to cloud.');
            notify(msg, 'danger');
            throw new Error(msg);
          }

          try {
            const initBatch = writeBatch(services.db);
            initBatch.set(doc(services.db, 'shops', shopId, 'meta', 'billCounter'), { next: startNo + 50 });
            initBatch.set(doc(services.db, 'shops', shopId, 'billBlocks', deviceId), stripUndefined(nextData.billBlock));
            for (const et of expenseTypes) initBatch.set(doc(services.db, 'shops', shopId, 'expenseTypes', et.id), stripUndefined(et));
            for (const it of items) initBatch.set(doc(services.db, 'shops', shopId, 'items', it.id), stripUndefined(it));
            for (const mv of stockMovements) initBatch.set(doc(services.db, 'shops', shopId, 'stockMovements', mv.id), stripUndefined(mv));
            for (const m of machines) initBatch.set(doc(services.db, 'shops', shopId, 'machines', m.id), stripUndefined(m));
            for (const c of customers) initBatch.set(doc(services.db, 'shops', shopId, 'customers', c.id), stripUndefined(c));
            for (const s of suppliers) initBatch.set(doc(services.db, 'shops', shopId, 'suppliers', s.id), stripUndefined(s));
            for (const log of nextData.activityLog) initBatch.set(doc(services.db, 'shops', shopId, 'activityLog', log.id), stripUndefined(log));
            await withTimeout(
              initBatch.commit(),
              15000,
              'Cloud save timed out while saving starter shop items.'
            );
            nextData.lastSyncAt = new Date().toISOString();
          } catch (err) {
            logFirestoreError(err, OperationType.WRITE, `shops/${shopId}/init`);
            const msg = formatFirebaseActionError(err, 'Shop created, but starter items could not sync yet.');
            // Shop & owner access are already committed in cloud; keep opening dashboard instead of looping on setup
            nextData.failedCount = 1;
            nextData.lastSyncError = msg;
            setDoc(doc(services.db, 'shops', shopId, 'meta', 'billCounter'), { next: startNo + 50 }).catch(() => undefined);
            setDoc(doc(services.db, 'shops', shopId, 'billBlocks', deviceId), stripUndefined(nextData.billBlock)).catch(() => undefined);
            setLanguageState(input.language);
            setShopLookupPending(false);
            setShopLookupError(null);
            setData(nextData);
            notify(`${msg} You can still use the shop now.`, 'warning');
            return;
          }
        }

        setLanguageState(input.language);
        setShopLookupPending(false);
        setShopLookupError(null);
        setData(nextData);
        notify(`Welcome to ${shop.name}! Shop setup is complete.`, 'success');
      } finally {
        setupInProgressRef.current = false;
      }
    },
    [firebaseEnabled, firebaseUser, deviceId, notify]
  );

  const syncNow = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseEnabled) {
      const msg = 'Saved locally on this device (cloud sync not configured).';
      notify(msg, 'info');
      return { ok: true, message: msg };
    }
    if (!isOnline) {
      const msg = 'Device is offline. Reconnect to the internet to sync with cloud.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const services = getFirebaseServices();
    if (!services || !firebaseUser) {
      const msg = 'Please sign in with Google first to sync.';
      notify(msg, 'warning');
      return { ok: false, message: msg };
    }
    const probe = await probeFirestoreReachability();
    if (!probe.ok) {
      setData((prev) => ({
        ...prev,
        failedCount: Math.max(1, prev.failedCount),
        lastSyncError: probe.message,
      }));
      notify(probe.message, 'danger');
      return { ok: false, message: probe.message };
    }
    try {
      await enableNetwork(services.db);
      await withTimeout(
        waitForPendingWrites(services.db),
        10000,
        'Cloud sync timed out while uploading pending changes.'
      );
      if (latestDataRef.current.shop?.id) {
        await withTimeout(
          getDocFromServer(doc(services.db, 'shops', latestDataRef.current.shop.id)),
          8000,
          'Cloud sync timed out while checking server status.'
        );
      }
      const syncIso = new Date().toISOString();
      pendingWritesRef.current = {};
      setData((prev) => ({
        ...prev,
        pendingCount: 0,
        failedCount: 0,
        lastSyncError: null,
        lastSyncAt: syncIso,
      }));
      const msg = 'Synced with Cloud Firestore.';
      notify(msg, 'success');
      return { ok: true, message: msg };
    } catch (err) {
      logFirestoreError(err, OperationType.WRITE, `shops/${latestDataRef.current.shop?.id || 'sync'}`);
      const msg = formatFirebaseActionError(err, 'Cloud sync failed. Check your connection and Firestore rules.');
      setData((prev) => ({
        ...prev,
        failedCount: Math.max(1, prev.failedCount),
        lastSyncError: msg,
      }));
      notify(msg, 'danger');
      return { ok: false, message: msg };
    }
  }, [firebaseEnabled, isOnline, firebaseUser, notify]);

  const updateShopProfile = useCallback(
    (patch: Partial<ShopProfile>) => {
      if (currentMemberRole === 'staff') {
        notify('Only the shop owner can change shop settings.', 'warning');
        return;
      }
      commitMutation(
        (prev) => {
          if (!prev.shop) return prev;
          const updated = { ...prev.shop, ...patch };
          if (patch.language) setLanguageState(patch.language);
          return { ...prev, shop: updated };
        },
        { action: 'shop_updated', recordPath: `shops/${data.shop?.id || ''}`, summary: 'Updated shop profile or preferences', after: patch as Record<string, unknown> },
        (batch, shopId, db) => {
          batch.set(doc(db, 'shops', shopId), stripUndefined(patch), { merge: true });
        }
      );
      notify('Settings saved.', 'success');
    },
    [currentMemberRole, commitMutation, data.shop?.id, notify]
  );

  const updateStartingBillNumber = useCallback(
    (num: number): { ok: boolean; error?: string } => {
      if (currentMemberRole === 'staff') {
        return { ok: false, error: 'Only the shop owner can change bill numbering.' };
      }
      if (data.bills.length > 0) {
        return { ok: false, error: 'Starting bill number can only be changed before the first bill is created.' };
      }
      const clean = Math.max(1, Math.round(num));
      const nowIso = new Date().toISOString();
      const nextBlock = { deviceId, from: clean, to: clean + 49, usedUpTo: clean - 1, reservedAt: nowIso };
      commitMutation(
        (prev) => ({
          ...prev,
          billCounterNext: clean + 50,
          billBlock: nextBlock,
        }),
        { action: 'bill_counter_set', recordPath: 'meta/billCounter', summary: `Set starting bill number to ${clean}` },
        (batch, shopId, db) => {
          batch.set(doc(db, 'shops', shopId, 'meta', 'billCounter'), { next: clean + 50 });
          batch.set(doc(db, 'shops', shopId, 'billBlocks', deviceId), stripUndefined(nextBlock));
        }
      );
      notify(`Next bill number set to #${clean}.`, 'success');
      return { ok: true };
    },
    [currentMemberRole, data.bills.length, commitMutation, deviceId, notify]
  );

  const addMemberEmail = useCallback(
    (email: string, role: MemberRole) => {
      if (currentMemberRole !== 'owner') {
        notify('Only a shop owner can authorize members.', 'warning');
        return;
      }
      const clean = normalizeInviteEmail(email);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
        notify('Enter a valid Google email address.', 'warning');
        return;
      }
      const deduped = dedupeShopMembers(data.members);
      const existingReal = deduped.find((m) => normalizeInviteEmail(m.email) === clean && !isPendingMemberUid(m.uid));
      if (existingReal) {
        if (!existingReal.active) {
          notify('This member is already listed below—click Restore to re-enable access.', 'info');
        } else {
          notify('This email is already an active member of your shop.', 'info');
        }
        return;
      }
      const existingPending = deduped.find((m) => normalizeInviteEmail(m.email) === clean && isPendingMemberUid(m.uid));
      const nowIso = new Date().toISOString();
      const member: ShopMember = {
        uid: existingPending?.uid || `pending-${generateUuid().slice(0, 8)}`,
        email: clean,
        role,
        active: true,
        addedBy: userEmail,
        addedAt: existingPending?.addedAt || nowIso,
      };
      const shopName = sanitizeText(data.shop?.name || 'NirmanPro Shop', 160) || 'NirmanPro Shop';
      commitMutation(
        (prev) => ({
          ...prev,
          members: dedupeShopMembers([...prev.members.filter((m) => m.uid !== member.uid), member]),
        }),
        { action: 'member_added', recordPath: `members/${member.uid}`, summary: `Authorized ${clean} as ${role}` },
        (batch, shopId, db) => {
          batch.set(doc(db, 'shops', shopId, 'members', member.uid), stripUndefined(member));
          const inviteDoc: ShopInvite = {
            email: clean,
            shopId,
            shopName,
            role,
            active: true,
            pendingMemberId: member.uid,
            invitedBy: userEmail,
            invitedAt: nowIso,
          };
          batch.set(doc(db, 'shopInvites', clean), stripUndefined(inviteDoc));
        }
      );
      notify(`Added ${clean} as ${role}. They can now sign in with this Gmail to join.`, 'success');
    },
    [currentMemberRole, data.members, data.shop?.name, commitMutation, userEmail, notify]
  );

  const toggleMemberActive = useCallback(
    (uid: string) => {
      const target = data.members.find((m) => m.uid === uid);
      if (!target || target.role === 'owner') return;
      const nextActive = !target.active;
      const cleanEmail = normalizeInviteEmail(target.email);
      const shopName = sanitizeText(data.shop?.name || 'NirmanPro Shop', 160) || 'NirmanPro Shop';
      commitMutation(
        (prev) => ({
          ...prev,
          members: prev.members.map((m) => (m.uid === uid ? { ...m, active: nextActive } : m)),
        }),
        { action: 'member_toggled', recordPath: `members/${uid}`, summary: `Changed member access status` },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'members', uid), { active: nextActive });
          if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            const inviteDoc: ShopInvite = {
              email: cleanEmail,
              shopId,
              shopName,
              role: target.role,
              active: nextActive,
              pendingMemberId: isPendingMemberUid(target.uid) ? target.uid : undefined,
              invitedBy: target.addedBy || userEmail,
              invitedAt: target.addedAt || new Date().toISOString(),
            };
            batch.set(doc(db, 'shopInvites', cleanEmail), stripUndefined(inviteDoc), { merge: true });
          }
        }
      );
    },
    [data.members, data.shop?.name, userEmail, commitMutation]
  );

  const saveItem = useCallback(
    (input: {
      id?: string;
      name: string;
      sku?: string;
      category?: string;
      unit: string;
      sellPrice: number;
      costPrice: number;
      openingQty?: number;
      lowLevel: number;
      notes: string;
    }) => {
      if (currentMemberRole === 'staff') {
        notify('Staff accounts cannot manage products.', 'warning');
        return '';
      }
      const id = input.id || generateUuid();
      const isNew = !input.id;
      const today = todayYmd();
      const nowIso = new Date().toISOString();
      const openingQty = roundMoney(Math.max(0, input.openingQty || 0));
      const newItem: Item | null = isNew
        ? {
            id,
            name: input.name.trim(),
            sku: input.sku?.trim() || '',
            category: input.category?.trim() || 'General',
            unit: input.unit.trim(),
            sellPrice: roundMoney(input.sellPrice),
            costPrice: roundMoney(input.costPrice),
            qty: openingQty,
            lowLevel: roundMoney(Math.max(0, input.lowLevel)),
            notes: input.notes.trim(),
            active: true,
            updatedAt: nowIso,
            updatedBy: userEmail,
          }
        : null;
      const openingMove: StockMovement | null =
        isNew && openingQty > 0
          ? {
              id: generateUuid(),
              itemId: id,
              itemName: newItem!.name,
              change: openingQty,
              type: 'opening',
              refId: id,
              reason: 'Opening stock',
              date: today,
              deviceId,
              createdBy: userEmail,
              createdAt: nowIso,
              clientTime: nowIso,
            }
          : null;
      const itemPatch = !isNew
        ? {
            name: input.name.trim(),
            sku: input.sku?.trim() || '',
            category: input.category?.trim() || 'General',
            unit: input.unit.trim(),
            sellPrice: roundMoney(input.sellPrice),
            costPrice: roundMoney(input.costPrice),
            lowLevel: roundMoney(Math.max(0, input.lowLevel)),
            notes: input.notes.trim(),
            updatedAt: nowIso,
            updatedBy: userEmail,
          }
        : null;

      commitMutation(
        (prev) => {
          if (isNew && newItem) {
            return {
              ...prev,
              items: [newItem, ...prev.items],
              stockMovements: openingMove ? [openingMove, ...prev.stockMovements] : prev.stockMovements,
            };
          }
          return {
            ...prev,
            items: prev.items.map((it) => (it.id === id && itemPatch ? { ...it, ...itemPatch } : it)),
          };
        },
        {
          action: isNew ? 'item_created' : 'item_updated',
          recordPath: `items/${id}`,
          summary: `${isNew ? 'Added' : 'Updated'} item "${input.name.trim()}"`,
        },
        (batch, shopId, db) => {
          if (isNew && newItem) {
            batch.set(doc(db, 'shops', shopId, 'items', id), stripUndefined(newItem));
            if (openingMove) {
              batch.set(doc(db, 'shops', shopId, 'stockMovements', openingMove.id), stripUndefined(openingMove));
            }
          } else if (itemPatch) {
            batch.update(doc(db, 'shops', shopId, 'items', id), stripUndefined(itemPatch));
          }
        }
      );
      notify(isNew ? 'Product added.' : 'Product updated.', 'success');
      return id;
    },
    [currentMemberRole, commitMutation, userEmail, deviceId, notify]
  );

  const toggleItemActive = useCallback(
    (id: string) => {
      if (currentMemberRole === 'staff') {
        notify('Staff accounts cannot change product status.', 'warning');
        return;
      }
      const target = data.items.find((i) => i.id === id);
      if (!target) return;
      const nextActive = !target.active;
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          items: prev.items.map((i) => (i.id === id ? { ...i, active: nextActive, updatedAt: nowIso, updatedBy: userEmail } : i)),
        }),
        { action: 'item_toggled', recordPath: `items/${id}`, summary: `${target.active ? 'Deactivated' : 'Activated'} "${target.name}"` },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'items', id), { active: nextActive, updatedAt: nowIso, updatedBy: userEmail });
        }
      );
      notify(target.active ? 'Product deactivated (kept in history).' : 'Product reactivated.', 'info');
    },
    [currentMemberRole, data.items, commitMutation, userEmail, notify]
  );

  const adjustStock = useCallback(
    (itemId: string, change: number, reason: string, date?: string): { ok: boolean; error?: string } => {
      if (currentMemberRole === 'staff') {
        return { ok: false, error: 'Staff accounts cannot adjust stock manually.' };
      }
      const delta = roundMoney(change);
      if (delta === 0) return { ok: false, error: 'Adjustment quantity cannot be zero.' };
      if (!reason.trim()) return { ok: false, error: 'Please enter a reason for this stock adjustment.' };
      const item = data.items.find((i) => i.id === itemId);
      if (!item) return { ok: false, error: 'Product not found.' };
      const nowIso = new Date().toISOString();
      const newQty = roundMoney(item.qty + delta);
      const mv: StockMovement = {
        id: generateUuid(),
        itemId,
        itemName: item.name,
        change: delta,
        type: 'adjust',
        refId: 'manual',
        reason: reason.trim().slice(0, 300),
        date: date || todayYmd(),
        deviceId,
        createdBy: userEmail,
        createdAt: nowIso,
        clientTime: nowIso,
      };
      commitMutation(
        (prev) => ({
          ...prev,
          items: prev.items.map((i) =>
            i.id === itemId
              ? { ...i, qty: roundMoney(i.qty + delta), stockAlert: newQty < 0, updatedAt: nowIso, updatedBy: userEmail }
              : i
          ),
          stockMovements: [mv, ...prev.stockMovements],
        }),
        { action: 'stock_adjusted', recordPath: `items/${itemId}`, summary: `Adjusted "${item.name}" by ${delta > 0 ? '+' : ''}${delta} ${item.unit}: ${reason.trim()}` },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'items', itemId), {
            qty: increment(delta),
            stockAlert: newQty < 0,
            updatedAt: nowIso,
            updatedBy: userEmail,
          });
          batch.set(doc(db, 'shops', shopId, 'stockMovements', mv.id), stripUndefined(mv));
        }
      );
      notify(`Stock updated for ${item.name}.`, 'success');
      return { ok: true };
    },
    [currentMemberRole, data.items, commitMutation, deviceId, userEmail, notify]
  );

  const saveCustomer = useCallback(
    (input: { id?: string; name: string; phone: string; address: string; notes: string }) => {
      const id = input.id || generateUuid();
      const isNew = !input.id;
      const cleanPhone = normalizePhone(input.phone);
      const nowIso = new Date().toISOString();
      const newCust: Customer | null = isNew
        ? {
            id,
            name: input.name.trim(),
            phone: cleanPhone,
            address: input.address.trim(),
            notes: input.notes.trim(),
            active: true,
            balance: 0,
            updatedAt: nowIso,
            updatedBy: userEmail,
          }
        : null;
      const dupes = isNew && cleanPhone.length === 10
        ? [newCust!, ...data.customers.filter((c) => c.active && !c.mergedInto && c.phone === cleanPhone)]
        : [];
      const dupAttention: AttentionItem | null =
        dupes.length > 1
          ? {
              id: generateUuid(),
              kind: 'duplicate_customer',
              message: `Possible duplicate customers share phone ${cleanPhone}: ${dupes.map((d) => d.name).join(' / ')}. Merge them?`.slice(0, 500),
              recordPath: `customers/phone_${cleanPhone}`,
              payload: { phone: cleanPhone, customerIds: dupes.map((d) => d.id) },
              status: 'open',
              createdAt: nowIso,
            }
          : null;
      const patch = !isNew
        ? { name: input.name.trim(), phone: cleanPhone, address: input.address.trim(), notes: input.notes.trim(), updatedAt: nowIso, updatedBy: userEmail }
        : null;

      commitMutation(
        (prev) => {
          if (isNew && newCust) {
            return {
              ...prev,
              customers: [newCust, ...prev.customers],
              attention: dupAttention ? [dupAttention, ...prev.attention] : prev.attention,
            };
          }
          return {
            ...prev,
            customers: prev.customers.map((c) => (c.id === id && patch ? { ...c, ...patch } : c)),
          };
        },
        { action: isNew ? 'customer_created' : 'customer_updated', recordPath: `customers/${id}`, summary: `${isNew ? 'Added' : 'Updated'} customer "${input.name.trim()}"` },
        (batch, shopId, db) => {
          if (isNew && newCust) {
            batch.set(doc(db, 'shops', shopId, 'customers', id), stripUndefined(newCust));
            if (dupAttention) batch.set(doc(db, 'shops', shopId, 'attention', dupAttention.id), stripUndefined(dupAttention));
          } else if (patch) {
            batch.update(doc(db, 'shops', shopId, 'customers', id), stripUndefined(patch));
          }
        }
      );
      notify(isNew ? 'Customer added.' : 'Customer updated.', 'success');
      return id;
    },
    [data.customers, commitMutation, userEmail, notify]
  );

  const toggleCustomerActive = useCallback(
    (id: string) => {
      const target = data.customers.find((c) => c.id === id);
      if (!target) return;
      const nextActive = !target.active;
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          customers: prev.customers.map((c) => (c.id === id ? { ...c, active: nextActive, updatedAt: nowIso, updatedBy: userEmail } : c)),
        }),
        { action: 'customer_toggled', recordPath: `customers/${id}`, summary: 'Changed customer active status' },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'customers', id), { active: nextActive, updatedAt: nowIso, updatedBy: userEmail });
        }
      );
    },
    [data.customers, commitMutation, userEmail]
  );

  const saveSupplier = useCallback(
    (input: { id?: string; name: string; phone: string; address: string; notes: string }) => {
      if (currentMemberRole === 'staff') {
        notify('Staff accounts cannot manage suppliers.', 'warning');
        return '';
      }
      const id = input.id || generateUuid();
      const isNew = !input.id;
      const cleanPhone = normalizePhone(input.phone);
      const nowIso = new Date().toISOString();
      const newSup: Supplier | null = isNew
        ? {
            id,
            name: input.name.trim(),
            phone: cleanPhone,
            address: input.address.trim(),
            notes: input.notes.trim(),
            active: true,
            balance: 0,
            updatedAt: nowIso,
            updatedBy: userEmail,
          }
        : null;
      const patch = !isNew
        ? { name: input.name.trim(), phone: cleanPhone, address: input.address.trim(), notes: input.notes.trim(), updatedAt: nowIso, updatedBy: userEmail }
        : null;
      commitMutation(
        (prev) => {
          if (isNew && newSup) return { ...prev, suppliers: [newSup, ...prev.suppliers] };
          return {
            ...prev,
            suppliers: prev.suppliers.map((s) => (s.id === id && patch ? { ...s, ...patch } : s)),
          };
        },
        { action: isNew ? 'supplier_created' : 'supplier_updated', recordPath: `suppliers/${id}`, summary: `${isNew ? 'Added' : 'Updated'} supplier "${input.name.trim()}"` },
        (batch, shopId, db) => {
          if (isNew && newSup) batch.set(doc(db, 'shops', shopId, 'suppliers', id), stripUndefined(newSup));
          else if (patch) batch.update(doc(db, 'shops', shopId, 'suppliers', id), stripUndefined(patch));
        }
      );
      notify(isNew ? 'Supplier added.' : 'Supplier updated.', 'success');
      return id;
    },
    [currentMemberRole, commitMutation, userEmail, notify]
  );

  const toggleSupplierActive = useCallback(
    (id: string) => {
      if (currentMemberRole === 'staff') {
        notify('Staff accounts cannot manage suppliers.', 'warning');
        return;
      }
      const target = data.suppliers.find((s) => s.id === id);
      if (!target) return;
      const nextActive = !target.active;
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          suppliers: prev.suppliers.map((s) => (s.id === id ? { ...s, active: nextActive, updatedAt: nowIso, updatedBy: userEmail } : s)),
        }),
        { action: 'supplier_toggled', recordPath: `suppliers/${id}`, summary: 'Changed supplier active status' },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'suppliers', id), { active: nextActive, updatedAt: nowIso, updatedBy: userEmail });
        }
      );
    },
    [currentMemberRole, data.suppliers, commitMutation, userEmail]
  );

  const recordPayment = useCallback(
    (params: {
      partyType: 'customer' | 'supplier';
      partyId: string;
      amount: number;
      mode: PaymentMode;
      date: string;
      notes: string;
    }): { ok: boolean; error?: string; entry?: LedgerEntry } => {
      if (!canRoleRecordPartyPayment(currentMemberRole, params.partyType)) {
        return {
          ok: false,
          error:
            currentMemberRole === 'staff'
              ? 'Staff accounts can only receive money from customers.'
              : 'Accountant access is read-only.',
        };
      }
      const amt = roundMoney(params.amount);
      const isCust = params.partyType === 'customer';
      const party = isCust
        ? data.customers.find((c) => c.id === params.partyId)
        : data.suppliers.find((s) => s.id === params.partyId);
      if (!party) return { ok: false, error: 'Selected account was not found.' };

      const validAmt = validatePartyPaymentAmount(amt, party.balance);
      if (!validAmt.ok) return validAmt;

      const partyName = party.name;
      const nowIso = new Date().toISOString();
      const entry: LedgerEntry = {
        id: generateUuid(),
        partyType: params.partyType,
        partyId: params.partyId,
        kind: 'payment',
        amount: -amt,
        mode: params.mode,
        notes: params.notes.trim() || `${params.mode.toUpperCase()} payment`,
        date: params.date || todayYmd(),
        createdBy: userEmail,
        createdAt: nowIso,
        clientTime: nowIso,
      };

      commitMutation(
        (prev) => {
          if (isCust) {
            return {
              ...prev,
              customers: prev.customers.map((c) =>
                c.id === params.partyId ? { ...c, balance: roundMoney(c.balance - amt), updatedAt: nowIso, updatedBy: userEmail } : c
              ),
              customerLedger: [entry, ...prev.customerLedger],
            };
          }
          return {
            ...prev,
            suppliers: prev.suppliers.map((s) =>
              s.id === params.partyId ? { ...s, balance: roundMoney(s.balance - amt), updatedAt: nowIso, updatedBy: userEmail } : s
            ),
            supplierLedger: [entry, ...prev.supplierLedger],
          };
        },
        {
          action: isCust ? 'customer_payment' : 'supplier_payment',
          recordPath: `${isCust ? 'customers' : 'suppliers'}/${params.partyId}`,
          summary: `${isCust ? 'Received' : 'Paid'} ₹${amt.toFixed(2)} (${params.mode.toUpperCase()}) ${isCust ? 'from' : 'to'} ${partyName}`,
        },
        (batch, shopId, db) => {
          const partyCol = isCust ? 'customers' : 'suppliers';
          const ledgerCol = isCust ? 'customerLedger' : 'supplierLedger';
          batch.update(doc(db, 'shops', shopId, partyCol, params.partyId), {
            balance: increment(-amt),
            updatedAt: nowIso,
            updatedBy: userEmail,
          });
          batch.set(doc(db, 'shops', shopId, ledgerCol, entry.id), stripUndefined(entry));
        }
      );
      notify(`Payment of ₹${amt.toFixed(2)} recorded.`, 'success');
      return { ok: true, entry };
    },
    [currentMemberRole, data.customers, data.suppliers, commitMutation, userEmail, notify]
  );

  const reversePayment = useCallback(
    (params: {
      partyType: 'customer' | 'supplier';
      entryId: string;
      reason: string;
    }): { ok: boolean; error?: string } => {
      if (!canRoleRecordPartyPayment(currentMemberRole, params.partyType)) {
        return {
          ok: false,
          error:
            currentMemberRole === 'staff'
              ? 'Staff accounts can only manage customer payments.'
              : 'Accountant access is read-only.',
        };
      }
      const cleanReason = sanitizeText(params.reason, 300);
      if (cleanReason.length < 2) {
        return { ok: false, error: 'Please enter a short reason for reversing this payment.' };
      }
      const isCust = params.partyType === 'customer';
      const ledger = isCust ? data.customerLedger : data.supplierLedger;
      const orig = ledger.find((e) => e.id === params.entryId);
      if (!orig) return { ok: false, error: 'Payment entry not found.' };

      const party = isCust
        ? data.customers.find((c) => c.id === orig.partyId)
        : data.suppliers.find((s) => s.id === orig.partyId);
      if (!party) return { ok: false, error: 'Account not found.' };

      const revStatus = getPaymentReversalStatus(orig, ledger, currentMemberRole, Date.now());
      if (!revStatus.canReverse) {
        return { ok: false, error: revStatus.reason || 'This payment cannot be reversed.' };
      }

      const revAmt = roundMoney(Math.abs(orig.amount));
      const nowIso = new Date().toISOString();
      const reversalEntry: LedgerEntry = {
        id: generateUuid(),
        partyType: params.partyType,
        partyId: orig.partyId,
        kind: 'payment',
        amount: revAmt,
        mode: orig.mode,
        reversesId: orig.id,
        notes: sanitizeText(`Reversed payment (${orig.mode?.toUpperCase() || 'PAY'}): ${cleanReason}`, 480),
        date: todayYmd(),
        createdBy: userEmail,
        createdAt: nowIso,
        clientTime: nowIso,
      };

      commitMutation(
        (prev) => {
          if (isCust) {
            return {
              ...prev,
              customers: prev.customers.map((c) =>
                c.id === orig.partyId ? { ...c, balance: roundMoney(c.balance + revAmt), updatedAt: nowIso, updatedBy: userEmail } : c
              ),
              customerLedger: [reversalEntry, ...prev.customerLedger],
            };
          }
          return {
            ...prev,
            suppliers: prev.suppliers.map((s) =>
              s.id === orig.partyId ? { ...s, balance: roundMoney(s.balance + revAmt), updatedAt: nowIso, updatedBy: userEmail } : s
            ),
            supplierLedger: [reversalEntry, ...prev.supplierLedger],
          };
        },
        {
          action: isCust ? 'customer_payment_reversed' : 'supplier_payment_reversed',
          recordPath: `${isCust ? 'customers' : 'suppliers'}/${orig.partyId}`,
          summary: `Reversed ${isCust ? 'customer' : 'supplier'} payment of ₹${revAmt.toFixed(2)} for ${party.name} — ${cleanReason}`,
        },
        (batch, shopId, db) => {
          const partyCol = isCust ? 'customers' : 'suppliers';
          const ledgerCol = isCust ? 'customerLedger' : 'supplierLedger';
          batch.update(doc(db, 'shops', shopId, partyCol, orig.partyId), {
            balance: increment(revAmt),
            updatedAt: nowIso,
            updatedBy: userEmail,
          });
          batch.set(doc(db, 'shops', shopId, ledgerCol, reversalEntry.id), stripUndefined(reversalEntry));
        }
      );
      notify(`Payment of ₹${revAmt.toFixed(2)} reversed. Balance restored.`, 'info');
      return { ok: true };
    },
    [data.customers, data.suppliers, data.customerLedger, data.supplierLedger, currentMemberRole, commitMutation, userEmail, notify]
  );

  const createPurchase = useCallback(
    (params: {
      supplierId: string;
      invoiceRef?: string;
      itemId: string;
      qty: number;
      costPerUnit: number;
      additionalCharges: number;
      paidNow: number;
      paidMode: PaymentMode;
      date: string;
      notes: string;
    }): { ok: boolean; error?: string } => {
      if (currentMemberRole === 'staff') {
        return { ok: false, error: 'Staff accounts cannot record purchases.' };
      }
      const sup = data.suppliers.find((s) => s.id === params.supplierId);
      const item = data.items.find((i) => i.id === params.itemId);
      if (!sup) return { ok: false, error: 'Please select a supplier.' };
      if (!item) return { ok: false, error: 'Please select a product.' };
      const qty = roundMoney(params.qty);
      const cost = roundMoney(params.costPerUnit);
      const extra = roundMoney(Math.max(0, params.additionalCharges || 0));
      if (qty <= 0) return { ok: false, error: 'Quantity must be greater than zero.' };
      if (cost < 0) return { ok: false, error: 'Cost rate cannot be negative.' };
      const total = roundMoney(qty * cost + extra);
      const paidNow = roundMoney(Math.max(0, Math.min(params.paidNow || 0, total)));
      const balanceAdd = roundMoney(total - paidNow);
      const purchaseId = generateUuid();
      const nowIso = new Date().toISOString();
      const purchaseDate = params.date || todayYmd();

      const purchase: Purchase = {
        id: purchaseId,
        supplierId: sup.id,
        supplierName: sup.name,
        invoiceRef: params.invoiceRef?.trim() || '',
        itemId: item.id,
        itemName: item.name,
        unit: item.unit,
        qty,
        costPerUnit: cost,
        additionalCharges: extra,
        total,
        paidNow,
        paidMode: params.paidMode,
        notes: params.notes.trim(),
        date: purchaseDate,
        status: 'active',
        createdBy: userEmail,
        createdAt: nowIso,
        deviceId,
      };
      const move: StockMovement = {
        id: generateUuid(),
        itemId: item.id,
        itemName: item.name,
        change: qty,
        type: 'purchase',
        refId: purchaseId,
        reason: `Purchase from ${sup.name}${purchase.invoiceRef ? ` (Ref: ${purchase.invoiceRef})` : ''}`.slice(0, 300),
        date: purchaseDate,
        deviceId,
        createdBy: userEmail,
        createdAt: nowIso,
        clientTime: nowIso,
      };
      const ledgerEntries: LedgerEntry[] = [
        {
          id: generateUuid(),
          partyType: 'supplier',
          partyId: sup.id,
          kind: 'purchase',
          amount: total,
          purchaseId,
          notes: `Purchase: ${qty} ${item.unit} ${item.name}`,
          date: purchaseDate,
          createdBy: userEmail,
          createdAt: nowIso,
          clientTime: nowIso,
        },
      ];
      if (paidNow > 0) {
        ledgerEntries.push({
          id: generateUuid(),
          partyType: 'supplier',
          partyId: sup.id,
          kind: 'payment',
          amount: -paidNow,
          purchaseId,
          mode: params.paidMode,
          notes: `Paid at purchase (${params.paidMode.toUpperCase()})`,
          date: purchaseDate,
          createdBy: userEmail,
          createdAt: nowIso,
          clientTime: nowIso,
        });
      }

      const canChangeCost = currentMemberRole === 'owner';
      commitMutation(
        (prev) => ({
          ...prev,
          purchases: [purchase, ...prev.purchases],
          items: prev.items.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  qty: roundMoney(it.qty + qty),
                  ...(canChangeCost ? { costPrice: cost } : {}),
                  stockAlert: it.qty + qty < 0,
                  updatedAt: nowIso,
                  updatedBy: userEmail,
                }
              : it
          ),
          stockMovements: [move, ...prev.stockMovements],
          suppliers: prev.suppliers.map((s) =>
            s.id === sup.id ? { ...s, balance: roundMoney(s.balance + balanceAdd), updatedAt: nowIso, updatedBy: userEmail } : s
          ),
          supplierLedger: [...ledgerEntries, ...prev.supplierLedger],
        }),
        { action: 'purchase_created', recordPath: `purchases/${purchaseId}`, summary: `Bought ${qty} ${item.unit} ${item.name} from ${sup.name} for ₹${total.toFixed(2)}` },
        (batch, shopId, db) => {
          batch.set(doc(db, 'shops', shopId, 'purchases', purchaseId), stripUndefined(purchase));
          batch.update(doc(db, 'shops', shopId, 'items', item.id), {
            qty: increment(qty),
            ...(canChangeCost ? { costPrice: cost } : {}),
            stockAlert: item.qty + qty < 0,
            updatedAt: nowIso,
            updatedBy: userEmail,
          });
          batch.set(doc(db, 'shops', shopId, 'stockMovements', move.id), stripUndefined(move));
          batch.update(doc(db, 'shops', shopId, 'suppliers', sup.id), {
            balance: increment(balanceAdd),
            updatedAt: nowIso,
            updatedBy: userEmail,
          });
          for (const entry of ledgerEntries) {
            batch.set(doc(db, 'shops', shopId, 'supplierLedger', entry.id), stripUndefined(entry));
          }
        }
      );
      notify(`Purchase saved. Added ${qty} ${item.unit} to ${item.name}.`, 'success');
      return { ok: true };
    },
    [data.suppliers, data.items, currentMemberRole, commitMutation, userEmail, deviceId, notify]
  );

  const createSaleBill = useCallback(
    (params: {
      customerId: string;
      date: string;
      lines: BillLine[];
      discount: number;
      cash: number;
      upi: number;
      notes: string;
    }): { ok: true; bill: Bill } | { ok: false; error: string } => {
      if (params.lines.length === 0) return { ok: false, error: 'Add at least one item to save the bill.' };
      const totals = calculateBillTotals(params.lines, params.discount);
      const split = validatePaymentSplit({
        total: totals.total,
        cash: params.cash,
        upi: params.upi,
        customerId: params.customerId,
      });
      if (!split.ok) return split;

      // Online stock guard per database.md §4.2
      if (isOnline && firebaseEnabled) {
        for (const l of totals.lines) {
          if (!l.itemId) continue;
          const stockItem = data.items.find((it) => it.id === l.itemId);
          if (stockItem && stockItem.qty < l.qty) {
            return { ok: false, error: `Not enough stock for "${stockItem.name}". Available: ${stockItem.qty} ${stockItem.unit}.` };
          }
        }
      }

      const cust = params.customerId === WALK_IN_ID ? null : data.customers.find((c) => c.id === params.customerId);
      const billId = generateUuid();
      const nowIso = new Date().toISOString();
      const allocated = allocateBillNumber({ deviceId, block: data.billBlock, tempBillSeq: data.tempBillSeq });
      const bill: Bill = {
        id: billId,
        no: allocated.no,
        type: 'sale',
        customerId: cust ? cust.id : WALK_IN_ID,
        customerName: cust ? cust.name : 'Walk-in Customer',
        customerPhone: cust ? cust.phone : '',
        date: params.date || todayYmd(),
        lines: totals.lines,
        subtotal: totals.subtotal,
        discount: totals.discount,
        total: totals.total,
        cash: split.cash,
        upi: split.upi,
        udhar: split.udhar,
        notes: params.notes.trim(),
        status: 'active',
        isTempNumber: allocated.isTempNumber,
        createdBy: userEmail,
        createdAt: nowIso,
        clientTime: nowIso,
        deviceId,
        syncStatus: firebaseEnabled ? (isOnline ? 'synced' : 'saved_local') : 'saved_local',
      };

      const newMoves: StockMovement[] = [];
      const newAttention: AttentionItem[] = [];
      const itemDeltas: Array<{ id: string; qtySold: number; nextQty: number }> = [];
      for (const it of data.items) {
        const qtySold = totals.lines.filter((l) => l.itemId === it.id).reduce((s, l) => s + l.qty, 0);
        if (qtySold <= 0) continue;
        const nextQty = roundMoney(it.qty - qtySold);
        itemDeltas.push({ id: it.id, qtySold, nextQty });
        newMoves.push({
          id: generateUuid(),
          itemId: it.id,
          itemName: it.name,
          change: -qtySold,
          type: 'sale',
          refId: billId,
          reason: `Sale Bill #${bill.no} (${bill.customerName})`.slice(0, 300),
          date: bill.date,
          deviceId,
          createdBy: userEmail,
          createdAt: nowIso,
          clientTime: nowIso,
        });
        if (nextQty < 0) {
          newAttention.push({
            id: generateUuid(),
            kind: 'stock_negative',
            message: `"${it.name}" sold more than stock on hand (${nextQty} ${it.unit}). Please check and adjust.`.slice(0, 500),
            recordPath: `items/${it.id}`,
            payload: { itemId: it.id, qty: nextQty },
            status: 'open',
            createdAt: nowIso,
          });
        }
      }
      if (allocated.isTempNumber) {
        newAttention.push({
          id: generateUuid(),
          kind: 'temp_bill_number',
          message: `Bill ${bill.no} saved with a temporary number. Connect to assign a permanent number.`.slice(0, 500),
          recordPath: `bills/${billId}`,
          payload: { billId, tempNo: bill.no },
          status: 'open',
          createdAt: nowIso,
        });
      }
      const ledgerEntry: LedgerEntry | null =
        cust && split.udhar > 0
          ? {
              id: generateUuid(),
              partyType: 'customer',
              partyId: cust.id,
              kind: 'bill',
              amount: split.udhar,
              billId,
              notes: `Bill #${bill.no} udhar balance`,
              date: bill.date,
              createdBy: userEmail,
              createdAt: nowIso,
              clientTime: nowIso,
            }
          : null;

      commitMutation(
        (prev) => ({
          ...prev,
          billBlock: allocated.nextBlock,
          tempBillSeq: allocated.nextTempSeq,
          bills: [bill, ...prev.bills],
          items: prev.items.map((it) => {
            const delta = itemDeltas.find((d) => d.id === it.id);
            if (!delta) return it;
            const nextQty = roundMoney(it.qty - delta.qtySold);
            return { ...it, qty: nextQty, stockAlert: nextQty < 0, updatedAt: nowIso, updatedBy: userEmail };
          }),
          stockMovements: [...newMoves, ...prev.stockMovements],
          customers:
            cust && split.udhar > 0
              ? prev.customers.map((c) =>
                  c.id === cust.id ? { ...c, balance: roundMoney(c.balance + split.udhar), updatedAt: nowIso, updatedBy: userEmail } : c
                )
              : prev.customers,
          customerLedger: ledgerEntry ? [ledgerEntry, ...prev.customerLedger] : prev.customerLedger,
          attention: newAttention.length > 0 ? [...newAttention, ...prev.attention] : prev.attention,
        }),
        { action: 'bill_created', recordPath: `bills/${billId}`, summary: `Created Bill #${bill.no} for ${bill.customerName} (₹${bill.total.toFixed(2)})` },
        (batch, shopId, db) => {
          batch.set(doc(db, 'shops', shopId, 'bills', billId), stripUndefined(bill));
          if (allocated.nextBlock) {
            batch.set(doc(db, 'shops', shopId, 'billBlocks', deviceId), stripUndefined(allocated.nextBlock));
          }
          for (const delta of itemDeltas) {
            batch.update(doc(db, 'shops', shopId, 'items', delta.id), {
              qty: increment(-delta.qtySold),
              stockAlert: delta.nextQty < 0,
              updatedAt: nowIso,
              updatedBy: userEmail,
            });
          }
          for (const mv of newMoves) {
            batch.set(doc(db, 'shops', shopId, 'stockMovements', mv.id), stripUndefined(mv));
          }
          if (cust && split.udhar > 0 && ledgerEntry) {
            batch.update(doc(db, 'shops', shopId, 'customers', cust.id), {
              balance: increment(split.udhar),
              updatedAt: nowIso,
              updatedBy: userEmail,
            });
            batch.set(doc(db, 'shops', shopId, 'customerLedger', ledgerEntry.id), stripUndefined(ledgerEntry));
          }
          for (const att of newAttention) {
            batch.set(doc(db, 'shops', shopId, 'attention', att.id), stripUndefined(att));
          }
        }
      );

      notify(`Bill #${bill.no} saved.`, 'success');
      return { ok: true, bill };
    },
    [data.billBlock, data.tempBillSeq, data.customers, data.items, deviceId, userEmail, isOnline, firebaseEnabled, commitMutation, notify]
  );

  const cancelBill = useCallback(
    (billId: string, reason: string): { ok: boolean; error?: string } => {
      if (reason.trim().length < 2) return { ok: false, error: 'Please provide a reason to cancel this bill.' };
      const bill = data.bills.find((b) => b.id === billId);
      if (!bill) return { ok: false, error: 'Bill not found.' };
      if (bill.status === 'cancelled') return { ok: false, error: 'This bill is already cancelled.' };

      const nowIso = new Date().toISOString();
      const cleanReason = reason.trim().slice(0, 300);
      const reverseMoves: StockMovement[] = [];
      const itemReturns: Array<{ id: string; qtyReturn: number }> = [];
      for (const it of data.items) {
        const qtyToReturn = bill.lines.filter((l) => l.itemId === it.id).reduce((s, l) => s + l.qty, 0);
        if (qtyToReturn <= 0) continue;
        itemReturns.push({ id: it.id, qtyReturn: qtyToReturn });
        reverseMoves.push({
          id: generateUuid(),
          itemId: it.id,
          itemName: it.name,
          change: qtyToReturn,
          type: 'cancel',
          refId: bill.id,
          reason: `Cancelled Bill #${bill.no}: ${cleanReason}`.slice(0, 300),
          date: todayYmd(),
          deviceId,
          createdBy: userEmail,
          createdAt: nowIso,
          clientTime: nowIso,
        });
      }
      const adjustEntry: LedgerEntry | null =
        bill.customerId !== WALK_IN_ID && bill.udhar > 0
          ? {
              id: generateUuid(),
              partyType: 'customer',
              partyId: bill.customerId,
              kind: 'adjust',
              amount: -bill.udhar,
              billId: bill.id,
              notes: `Reversed udhar for cancelled Bill #${bill.no}: ${cleanReason}`,
              date: todayYmd(),
              createdBy: userEmail,
              createdAt: nowIso,
              clientTime: nowIso,
            }
          : null;

      commitMutation(
        (prev) => ({
          ...prev,
          bills: prev.bills.map((b) =>
            b.id === billId
              ? { ...b, status: 'cancelled', cancelReason: cleanReason, cancelledBy: userEmail, cancelledAt: nowIso }
              : b
          ),
          items: prev.items.map((it) => {
            const ret = itemReturns.find((r) => r.id === it.id);
            return ret ? { ...it, qty: roundMoney(it.qty + ret.qtyReturn), updatedAt: nowIso, updatedBy: userEmail } : it;
          }),
          stockMovements: [...reverseMoves, ...prev.stockMovements],
          customers:
            adjustEntry
              ? prev.customers.map((c) =>
                  c.id === bill.customerId ? { ...c, balance: roundMoney(c.balance - bill.udhar), updatedAt: nowIso, updatedBy: userEmail } : c
                )
              : prev.customers,
          customerLedger: adjustEntry ? [adjustEntry, ...prev.customerLedger] : prev.customerLedger,
        }),
        { action: 'bill_cancelled', recordPath: `bills/${billId}`, summary: `Cancelled Bill #${bill.no}: ${cleanReason}` },
        (batch, shopId, db) => {
          // Only update the 4 keys allowed by firestore.rules
          batch.update(doc(db, 'shops', shopId, 'bills', billId), {
            status: 'cancelled',
            cancelReason: cleanReason,
            cancelledBy: userEmail,
            cancelledAt: nowIso,
          });
          for (const ret of itemReturns) {
            batch.update(doc(db, 'shops', shopId, 'items', ret.id), {
              qty: increment(ret.qtyReturn),
              updatedAt: nowIso,
              updatedBy: userEmail,
            });
          }
          for (const mv of reverseMoves) {
            batch.set(doc(db, 'shops', shopId, 'stockMovements', mv.id), stripUndefined(mv));
          }
          if (adjustEntry) {
            batch.update(doc(db, 'shops', shopId, 'customers', bill.customerId), {
              balance: increment(-bill.udhar),
              updatedAt: nowIso,
              updatedBy: userEmail,
            });
            batch.set(doc(db, 'shops', shopId, 'customerLedger', adjustEntry.id), stripUndefined(adjustEntry));
          }
        }
      );
      notify(`Bill #${bill.no} cancelled. Stock and balance reversed.`, 'info');
      return { ok: true };
    },
    [data.bills, data.items, commitMutation, deviceId, userEmail, notify]
  );

  const saveMachine = useCallback(
    (input: { id?: string; name: string; machineType: string; ratePerHour: number; notes: string }) => {
      const id = input.id || generateUuid();
      const isNew = !input.id;
      const nowIso = new Date().toISOString();
      const newMachine: Machine | null = isNew
        ? {
            id,
            name: input.name.trim(),
            machineType: input.machineType.trim() || 'Machine',
            ratePerHour: roundMoney(input.ratePerHour),
            notes: input.notes.trim(),
            maintenance: 'ok',
            active: true,
            updatedAt: nowIso,
            updatedBy: userEmail,
          }
        : null;
      const patch = !isNew
        ? {
            name: input.name.trim(),
            machineType: input.machineType.trim(),
            ratePerHour: roundMoney(input.ratePerHour),
            notes: input.notes.trim(),
            updatedAt: nowIso,
            updatedBy: userEmail,
          }
        : null;
      commitMutation(
        (prev) => {
          if (isNew && newMachine) return { ...prev, machines: [newMachine, ...prev.machines] };
          return {
            ...prev,
            machines: prev.machines.map((m) => (m.id === id && patch ? { ...m, ...patch } : m)),
          };
        },
        { action: isNew ? 'machine_created' : 'machine_updated', recordPath: `machines/${id}`, summary: `${isNew ? 'Added' : 'Updated'} machine "${input.name.trim()}"` },
        (batch, shopId, db) => {
          if (isNew && newMachine) batch.set(doc(db, 'shops', shopId, 'machines', id), stripUndefined(newMachine));
          else if (patch) batch.update(doc(db, 'shops', shopId, 'machines', id), stripUndefined(patch));
        }
      );
      notify(isNew ? 'Machine added.' : 'Machine updated.', 'success');
      return id;
    },
    [commitMutation, userEmail, notify]
  );

  const toggleMachineRepair = useCallback(
    (machineId: string): { ok: boolean; error?: string } => {
      const machine = data.machines.find((m) => m.id === machineId);
      if (!machine) return { ok: false, error: 'Machine not found.' };
      const busy = data.rentals.some((r) => r.machineId === machineId && r.status === 'open');
      if (busy && machine.maintenance === 'ok') {
        return { ok: false, error: `"${machine.name}" is currently rented out. End the rental before marking it in repair.` };
      }
      const nextStatus = machine.maintenance === 'ok' ? 'in_repair' : 'ok';
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          machines: prev.machines.map((m) => (m.id === machineId ? { ...m, maintenance: nextStatus, updatedAt: nowIso, updatedBy: userEmail } : m)),
        }),
        { action: 'machine_maintenance', recordPath: `machines/${machineId}`, summary: `Marked "${machine.name}" as ${nextStatus === 'in_repair' ? 'In Repair' : 'Ready'}` },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'machines', machineId), { maintenance: nextStatus, updatedAt: nowIso, updatedBy: userEmail });
        }
      );
      notify(`${machine.name} marked as ${nextStatus === 'in_repair' ? 'In Repair' : 'Ready to Rent'}.`, 'info');
      return { ok: true };
    },
    [data.machines, data.rentals, commitMutation, userEmail, notify]
  );

  const startRental = useCallback(
    (params: {
      machineId: string;
      customerId: string;
      rate: number;
      workLocation: string;
      startAt: string;
      meterStart?: number;
      notes: string;
    }): { ok: true; rental: Rental } | { ok: false; error: string } => {
      const machine = data.machines.find((m) => m.id === params.machineId);
      const cust = data.customers.find((c) => c.id === params.customerId);
      if (!machine) return { ok: false, error: 'Please select a machine.' };
      if (!cust) return { ok: false, error: 'A named customer is required for machine rentals.' };
      if (machine.maintenance === 'in_repair') return { ok: false, error: `"${machine.name}" is in repair and cannot be rented.` };
      if (data.rentals.some((r) => r.machineId === machine.id && r.status === 'open')) {
        return { ok: false, error: `"${machine.name}" is already out on an active rental.` };
      }
      const rentalId = generateUuid();
      const nowIso = new Date().toISOString();
      const rental: Rental = {
        id: rentalId,
        machineId: machine.id,
        machineName: machine.name,
        customerId: cust.id,
        customerName: cust.name,
        customerPhone: cust.phone,
        workLocation: params.workLocation.trim(),
        rate: roundMoney(params.rate),
        startAt: params.startAt,
        meterStart: params.meterStart,
        notes: params.notes.trim(),
        status: 'open',
        createdBy: userEmail,
        createdAt: nowIso,
        clientTime: nowIso,
        deviceId,
      };
      commitMutation(
        (prev) => ({ ...prev, rentals: [rental, ...prev.rentals] }),
        { action: 'rental_started', recordPath: `rentals/${rentalId}`, summary: `Started rental: ${machine.name} → ${cust.name}` },
        (batch, shopId, db) => {
          batch.set(doc(db, 'shops', shopId, 'rentals', rentalId), stripUndefined(rental));
        }
      );
      notify(`Rental started for ${machine.name}.`, 'success');
      return { ok: true, rental };
    },
    [data.machines, data.customers, data.rentals, commitMutation, userEmail, deviceId, notify]
  );

  const endRentalAndBill = useCallback(
    (params: {
      rentalId: string;
      endAt: string;
      meterEnd?: number;
      extraCharges: number;
      cash: number;
      upi: number;
      notes: string;
    }): { ok: true; bill: Bill } | { ok: false; error: string } => {
      const rental = data.rentals.find((r) => r.id === params.rentalId);
      if (!rental) return { ok: false, error: 'Rental not found.' };

      const billId = getRentalBillId(rental.id);
      if (rental.status === 'closed' || data.bills.some((b) => b.id === billId)) {
        const nowIso = new Date().toISOString();
        const att: AttentionItem = {
          id: generateUuid(),
          kind: 'rental_already_closed',
          message: `Rental for ${rental.machineName} with ${rental.customerName} was already ended. Your attempted end time was ${params.endAt}.`.slice(0, 500),
          recordPath: `rentals/${rental.id}`,
          payload: { rentalId: rental.id, attemptedEndAt: params.endAt },
          status: 'open',
          createdAt: nowIso,
        };
        commitMutation(
          (prev) => ({ ...prev, attention: [att, ...prev.attention] }),
          { action: 'rental_close_conflict', recordPath: `rentals/${rental.id}`, summary: `Duplicate rental close flagged for ${rental.machineName}` },
          (batch, shopId, db) => {
            batch.set(doc(db, 'shops', shopId, 'attention', att.id), stripUndefined(att));
          }
        );
        return { ok: false, error: 'This rental was already ended. Added to Needs Attention for review.' };
      }

      const { hours } = calculateRentalHours({
        startAt: rental.startAt,
        endAt: params.endAt,
        meterStart: rental.meterStart,
        meterEnd: params.meterEnd,
      });
      if (hours <= 0) return { ok: false, error: 'End time or meter reading must be greater than start.' };

      const extra = roundMoney(Math.max(0, params.extraCharges || 0));
      const lines: BillLine[] = [
        {
          name: `${rental.machineName} Rental (${rental.workLocation || 'Site Work'})`,
          unit: 'hour',
          qty: hours,
          rate: rental.rate,
          cost: 0,
          amount: roundMoney(hours * rental.rate),
        },
      ];
      if (extra > 0) {
        lines.push({ name: 'Transport / Additional Charges', unit: 'job', qty: 1, rate: extra, cost: 0, amount: extra });
      }
      const totals = calculateBillTotals(lines, 0);
      const split = validatePaymentSplit({
        total: totals.total,
        cash: params.cash,
        upi: params.upi,
        customerId: rental.customerId,
      });
      if (!split.ok) return split;

      const nowIso = new Date().toISOString();
      const allocated = allocateBillNumber({ deviceId, block: data.billBlock, tempBillSeq: data.tempBillSeq });
      const bill: Bill = {
        id: billId,
        no: allocated.no,
        type: 'rent',
        customerId: rental.customerId,
        customerName: rental.customerName,
        customerPhone: rental.customerPhone,
        date: params.endAt.slice(0, 10) || todayYmd(),
        lines: totals.lines,
        subtotal: totals.subtotal,
        discount: 0,
        total: totals.total,
        cash: split.cash,
        upi: split.upi,
        udhar: split.udhar,
        notes: params.notes.trim() || rental.notes,
        status: 'active',
        rentalId: rental.id,
        isTempNumber: allocated.isTempNumber,
        createdBy: userEmail,
        createdAt: nowIso,
        clientTime: nowIso,
        deviceId,
        syncStatus: firebaseEnabled ? (isOnline ? 'synced' : 'saved_local') : 'saved_local',
      };
      const rentalClosePatch = stripUndefined({
        status: 'closed' as const,
        endAt: params.endAt,
        meterEnd: params.meterEnd,
        hours,
        extraCharges: extra,
        total: bill.total,
        billId,
      });
      const ledgerEntry: LedgerEntry | null =
        split.udhar > 0
          ? {
              id: generateUuid(),
              partyType: 'customer',
              partyId: rental.customerId,
              kind: 'bill',
              amount: split.udhar,
              billId,
              notes: `Rental Bill #${bill.no} (${rental.machineName})`,
              date: bill.date,
              createdBy: userEmail,
              createdAt: nowIso,
              clientTime: nowIso,
            }
          : null;

      // Optimistic local state update
      const logEntry: ActivityLog = {
        id: generateUuid(),
        action: 'rental_closed',
        recordPath: `rentals/${rental.id}`,
        summary: `Ended rental ${rental.machineName} (${hours} hrs) → Bill #${bill.no}`.slice(0, 400),
        userEmail: userEmail.slice(0, 200),
        deviceId,
        clientTime: nowIso,
        createdAt: nowIso,
      };
      setData((prev) => ({
        ...prev,
        billBlock: allocated.nextBlock,
        tempBillSeq: allocated.nextTempSeq,
        bills: [bill, ...prev.bills],
        rentals: prev.rentals.map((r) => (r.id === rental.id ? { ...r, ...rentalClosePatch } : r)),
        customers: ledgerEntry
          ? prev.customers.map((c) =>
              c.id === rental.customerId ? { ...c, balance: roundMoney(c.balance + split.udhar), updatedAt: nowIso, updatedBy: userEmail } : c
            )
          : prev.customers,
        customerLedger: ledgerEntry ? [ledgerEntry, ...prev.customerLedger] : prev.customerLedger,
        activityLog: [logEntry, ...prev.activityLog],
      }));

      // Cloud Firestore atomic transaction when online (prevents duplicate billing across two phones)
      if (firebaseEnabled && firebaseUser && data.shop?.id) {
        const services = getFirebaseServices();
        if (services) {
          const shopId = data.shop.id;
          const rentalRef = doc(services.db, 'shops', shopId, 'rentals', rental.id);
          const billRef = doc(services.db, 'shops', shopId, 'bills', billId);
          runTransaction(services.db, async (tx) => {
            const snap = await tx.get(rentalRef);
            const existingBill = await tx.get(billRef);
            if (!snap.exists() || snap.data().status !== 'open' || existingBill.exists()) {
              const conflictAtt: AttentionItem = {
                id: generateUuid(),
                kind: 'rental_already_closed',
                message: `Rental for ${rental.machineName} was already ended on another device. Attempted end time: ${params.endAt}.`.slice(0, 500),
                recordPath: `rentals/${rental.id}`,
                payload: { rentalId: rental.id, attemptedEndAt: params.endAt },
                status: 'open',
                createdAt: nowIso,
              };
              tx.set(doc(services.db, 'shops', shopId, 'attention', conflictAtt.id), stripUndefined(conflictAtt));
              return;
            }
            tx.update(rentalRef, rentalClosePatch);
            tx.set(billRef, stripUndefined(bill));
            if (allocated.nextBlock) {
              tx.set(doc(services.db, 'shops', shopId, 'billBlocks', deviceId), stripUndefined(allocated.nextBlock));
            }
            if (ledgerEntry) {
              tx.update(doc(services.db, 'shops', shopId, 'customers', rental.customerId), {
                balance: increment(split.udhar),
                updatedAt: nowIso,
                updatedBy: userEmail,
              });
              tx.set(doc(services.db, 'shops', shopId, 'customerLedger', ledgerEntry.id), stripUndefined(ledgerEntry));
            }
            tx.set(doc(services.db, 'shops', shopId, 'activityLog', logEntry.id), stripUndefined(logEntry));
          }).catch((err) => {
            logFirestoreError(err, OperationType.WRITE, `shops/${shopId}/rentals/${rental.id}`);
            const msg = formatFirebaseActionError(err, 'Could not sync rental close to cloud. Check connection or Firestore rules.');
            setData((prev) => ({ ...prev, failedCount: prev.failedCount + 1, lastSyncError: msg }));
            notify(msg, 'warning');
          });
        }
      }

      notify(`Rental ended (${hours} hrs). Bill #${bill.no} created.`, 'success');
      return { ok: true, bill };
    },
    [data.rentals, data.bills, data.billBlock, data.tempBillSeq, data.shop?.id, deviceId, userEmail, firebaseEnabled, firebaseUser, isOnline, commitMutation, notify]
  );

  const saveExpenseType = useCallback(
    (name: string, id?: string): { ok: boolean; error?: string } => {
      if (currentMemberRole === 'staff') {
        return { ok: false, error: 'Staff accounts cannot manage expenses.' };
      }
      const clean = name.trim().slice(0, 80);
      if (!clean) return { ok: false, error: 'Category name is required.' };
      const targetId = id || generateUuid();
      const nowIso = new Date().toISOString();
      const newType: ExpenseType = { id: targetId, name: clean, active: true, updatedAt: nowIso, updatedBy: userEmail };
      commitMutation(
        (prev) => {
          if (id) {
            return {
              ...prev,
              expenseTypes: prev.expenseTypes.map((t) => (t.id === id ? { ...t, name: clean, updatedAt: nowIso, updatedBy: userEmail } : t)),
            };
          }
          return {
            ...prev,
            expenseTypes: [...prev.expenseTypes, newType],
          };
        },
        { action: id ? 'expense_type_renamed' : 'expense_type_added', recordPath: `expenseTypes/${targetId}`, summary: `${id ? 'Renamed' : 'Added'} expense category "${clean}"` },
        (batch, shopId, db) => {
          if (id) {
            batch.update(doc(db, 'shops', shopId, 'expenseTypes', targetId), { name: clean, updatedAt: nowIso, updatedBy: userEmail });
          } else {
            batch.set(doc(db, 'shops', shopId, 'expenseTypes', targetId), stripUndefined(newType));
          }
        }
      );
      notify(id ? 'Category renamed across all expenses.' : 'Category added.', 'success');
      return { ok: true };
    },
    [currentMemberRole, commitMutation, userEmail, notify]
  );

  const removeOrArchiveExpenseType = useCallback(
    (id: string): { ok: boolean; error?: string } => {
      if (currentMemberRole === 'staff') {
        return { ok: false, error: 'Staff accounts cannot manage expenses.' };
      }
      const inUse = data.expenses.some((e) => e.typeId === id && e.active);
      if (inUse) {
        return { ok: false, error: 'This category is used by existing expenses and cannot be removed. You can rename it instead.' };
      }
      const nowIso = new Date().toISOString();
      commitMutation(
        (prev) => ({
          ...prev,
          expenseTypes: prev.expenseTypes.map((t) => (t.id === id ? { ...t, active: false, updatedAt: nowIso, updatedBy: userEmail } : t)),
        }),
        { action: 'expense_type_archived', recordPath: `expenseTypes/${id}`, summary: 'Archived unused expense category' },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'expenseTypes', id), { active: false, updatedAt: nowIso, updatedBy: userEmail });
        }
      );
      notify('Category removed.', 'info');
      return { ok: true };
    },
    [currentMemberRole, data.expenses, commitMutation, userEmail, notify]
  );

  const saveExpense = useCallback(
    (input: {
      id?: string;
      date: string;
      typeId: string;
      amount: number;
      paymentMode: PaymentMode;
      machineId?: string;
      notes: string;
    }): { ok: boolean; error?: string } => {
      if (currentMemberRole === 'staff') {
        return { ok: false, error: 'Staff accounts cannot record expenses.' };
      }
      const amt = roundMoney(input.amount);
      if (amt <= 0) return { ok: false, error: 'Expense amount must be greater than zero.' };
      if (!input.typeId) return { ok: false, error: 'Please select an expense category.' };
      const id = input.id || generateUuid();
      const isNew = !input.id;
      const nowIso = new Date().toISOString();
      const newExp: Expense | null = isNew
        ? {
            id,
            date: input.date || todayYmd(),
            typeId: input.typeId,
            amount: amt,
            paymentMode: input.paymentMode,
            ...(input.machineId ? { machineId: input.machineId } : {}),
            notes: input.notes.trim(),
            active: true,
            updatedAt: nowIso,
            updatedBy: userEmail,
            createdBy: userEmail,
            createdAt: nowIso,
          }
        : null;
      const patch = !isNew
        ? {
            date: input.date || todayYmd(),
            typeId: input.typeId,
            amount: amt,
            paymentMode: input.paymentMode,
            machineId: input.machineId || '',
            notes: input.notes.trim(),
            updatedAt: nowIso,
            updatedBy: userEmail,
          }
        : null;

      commitMutation(
        (prev) => {
          if (isNew && newExp) return { ...prev, expenses: [newExp, ...prev.expenses] };
          return {
            ...prev,
            expenses: prev.expenses.map((e) =>
              e.id === id && patch ? { ...e, ...patch, machineId: input.machineId || undefined } : e
            ),
          };
        },
        { action: isNew ? 'expense_added' : 'expense_updated', recordPath: `expenses/${id}`, summary: `${isNew ? 'Added' : 'Updated'} expense ₹${amt.toFixed(2)}` },
        (batch, shopId, db) => {
          if (isNew && newExp) batch.set(doc(db, 'shops', shopId, 'expenses', id), stripUndefined(newExp));
          else if (patch) batch.update(doc(db, 'shops', shopId, 'expenses', id), stripUndefined(patch));
        }
      );
      notify(isNew ? 'Expense saved.' : 'Expense updated.', 'success');
      return { ok: true };
    },
    [currentMemberRole, commitMutation, userEmail, notify]
  );

  const runIntegrityCheck = useCallback((): number => {
    const nowIso = new Date().toISOString();
    const findings = reconcileShopData(data, nowIso).map((f) => ({ ...f, message: f.message.slice(0, 500) }));
    setData((prev) => ({
      ...prev,
      attention: [...findings, ...prev.attention],
      lastAuditAt: nowIso,
    }));
    if (findings.length > 0 && firebaseEnabled && firebaseUser && data.shop?.id) {
      commitCloudBatch('attention', null, (batch, shopId, db) => {
        for (const f of findings) {
          batch.set(doc(db, 'shops', shopId, 'attention', f.id), stripUndefined(f));
        }
      });
    }
    if (findings.length === 0) {
      notify('All checks passed — balances, stock, bills, and rentals look accurate.', 'success');
    } else {
      notify(`Found ${findings.length} item${findings.length === 1 ? '' : 's'} that need attention.`, 'warning');
    }
    return findings.length;
  }, [data, firebaseEnabled, firebaseUser, commitCloudBatch, notify]);

  const resolveAttention = useCallback(
    (
      id: string,
      resolution: string,
      action?: 'fix_balance' | 'merge_customers' | 'cancel_conflict_rental' | 'assign_bill_number'
    ) => {
      const target = data.attention.find((a) => a.id === id);
      if (!target) return;
      const nowIso = new Date().toISOString();

      // Precompute side-effects for both local state and Firestore batch
      let fixPatch: { col: 'customers' | 'suppliers' | 'items'; docId: string; field: string; val: number } | null = null;
      if (action === 'fix_balance' && target.payload) {
        const { partyType, partyId, itemId, derived } = target.payload as {
          partyType?: string;
          partyId?: string;
          itemId?: string;
          derived?: number;
        };
        if (typeof derived === 'number') {
          if (partyType === 'customer' && partyId) fixPatch = { col: 'customers', docId: partyId, field: 'balance', val: derived };
          else if (partyType === 'supplier' && partyId) fixPatch = { col: 'suppliers', docId: partyId, field: 'balance', val: derived };
          else if (itemId) fixPatch = { col: 'items', docId: itemId, field: 'qty', val: derived };
        }
      }

      const movedEntries: LedgerEntry[] = [];
      let mergeInfo: { mainId: string; dupIds: string[]; extraBal: number } | null = null;
      if (action === 'merge_customers' && target.payload) {
        const ids = (target.payload.customerIds as string[]) || [];
        if (ids.length >= 2) {
          const mainId = ids[0];
          const dupIds = ids.slice(1);
          let extraBal = 0;
          for (const dupId of dupIds) {
            const dup = data.customers.find((c) => c.id === dupId);
            if (!dup) continue;
            extraBal += dup.balance;
            for (const entry of data.customerLedger.filter((e) => e.partyId === dupId)) {
              movedEntries.push({
                ...entry,
                id: generateUuid(),
                partyId: mainId,
                notes: `[Merged from ${dup.name}] ${entry.notes}`,
                createdAt: nowIso,
              });
            }
          }
          mergeInfo = { mainId, dupIds, extraBal: roundMoney(extraBal) };
        }
      }

      const conflictRentalId =
        action === 'cancel_conflict_rental' && target.payload ? (target.payload.conflictId as string) : null;
      const allocForBill =
        action === 'assign_bill_number' && target.payload
          ? {
              billId: target.payload.billId as string,
              alloc: allocateBillNumber({ deviceId, block: data.billBlock, tempBillSeq: data.tempBillSeq }),
            }
          : null;

      commitMutation(
        (prev) => ({
          ...prev,
          customers: mergeInfo
            ? prev.customers.map((c) => {
                if (c.id === mergeInfo!.mainId) return { ...c, balance: roundMoney(c.balance + mergeInfo!.extraBal), updatedAt: nowIso };
                if (mergeInfo!.dupIds.includes(c.id)) return { ...c, active: false, mergedInto: mergeInfo!.mainId, updatedAt: nowIso };
                return c;
              })
            : fixPatch?.col === 'customers'
              ? prev.customers.map((c) => (c.id === fixPatch!.docId ? { ...c, balance: fixPatch!.val, updatedAt: nowIso } : c))
              : prev.customers,
          suppliers:
            fixPatch?.col === 'suppliers'
              ? prev.suppliers.map((s) => (s.id === fixPatch!.docId ? { ...s, balance: fixPatch!.val, updatedAt: nowIso } : s))
              : prev.suppliers,
          items:
            fixPatch?.col === 'items'
              ? prev.items.map((i) => (i.id === fixPatch!.docId ? { ...i, qty: fixPatch!.val, stockAlert: fixPatch!.val < 0, updatedAt: nowIso } : i))
              : prev.items,
          rentals: conflictRentalId
            ? prev.rentals.map((r) => (r.id === conflictRentalId ? { ...r, status: 'conflict' } : r))
            : prev.rentals,
          bills: allocForBill
            ? prev.bills.map((b) =>
                b.id === allocForBill.billId ? { ...b, no: allocForBill.alloc.no, isTempNumber: allocForBill.alloc.isTempNumber } : b
              )
            : prev.bills,
          customerLedger: movedEntries.length > 0 ? [...movedEntries, ...prev.customerLedger] : prev.customerLedger,
          billBlock: allocForBill ? allocForBill.alloc.nextBlock : prev.billBlock,
          attention: prev.attention.map((a) =>
            a.id === id ? { ...a, status: 'resolved', resolution, resolvedAt: nowIso, resolvedBy: userEmail } : a
          ),
        }),
        { action: 'attention_resolved', recordPath: `attention/${id}`, summary: `Resolved "${target.kind}": ${resolution}` },
        (batch, shopId, db) => {
          batch.update(doc(db, 'shops', shopId, 'attention', id), {
            status: 'resolved',
            resolution,
            resolvedAt: nowIso,
            resolvedBy: userEmail,
          });
          if (fixPatch) {
            batch.update(doc(db, 'shops', shopId, fixPatch.col, fixPatch.docId), {
              [fixPatch.field]: fixPatch.val,
              ...(fixPatch.col === 'items' ? { stockAlert: fixPatch.val < 0 } : {}),
              updatedAt: nowIso,
            });
          }
          if (mergeInfo) {
            batch.update(doc(db, 'shops', shopId, 'customers', mergeInfo.mainId), {
              balance: increment(mergeInfo.extraBal),
              updatedAt: nowIso,
            });
            for (const dupId of mergeInfo.dupIds) {
              batch.update(doc(db, 'shops', shopId, 'customers', dupId), {
                active: false,
                mergedInto: mergeInfo.mainId,
                updatedAt: nowIso,
              });
            }
            for (const mv of movedEntries) {
              batch.set(doc(db, 'shops', shopId, 'customerLedger', mv.id), stripUndefined(mv));
            }
          }
          if (conflictRentalId) {
            batch.update(doc(db, 'shops', shopId, 'rentals', conflictRentalId), { status: 'conflict' });
          }
          if (allocForBill?.alloc.nextBlock) {
            batch.set(doc(db, 'shops', shopId, 'billBlocks', deviceId), stripUndefined(allocForBill.alloc.nextBlock));
          }
        }
      );
      notify('Item marked as resolved.', 'success');
    },
    [data.attention, data.customers, data.customerLedger, data.billBlock, data.tempBillSeq, commitMutation, userEmail, deviceId, notify]
  );

  const exportBackupJson = useCallback(() => {
    return JSON.stringify(
      {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        exportedBy: userEmail,
        deviceId,
        data,
      },
      null,
      2
    );
  }, [data, userEmail, deviceId]);

  const resetLocalPreview = useCallback(() => {
    localStorage.removeItem(LOCAL_STORAGE_KEY);
    setData(createEmptyData());
    notify('Local shop data cleared.', 'info');
  }, [notify]);

  const value = useMemo<ShopContextValue>(
    () => ({
      data,
      firebaseEnabled,
      authReady,
      firebaseUser,
      shopLookupPending,
      shopLookupError,
      accessDenied,
      sessionExpired: sessionCheck.expired,
      sessionExpiredReason: sessionCheck.expired ? sessionCheck.reason ?? null : null,
      currentMemberRole,
      userEmail,
      deviceId,
      syncState,
      isOnline,
      language,
      setLanguage,
      toasts,
      dismissToast,
      notify,
      signInWithGoogle,
      signOutUser,
      retryShopLookup,
      completeSetup,
      syncNow,
      updateShopProfile,
      updateStartingBillNumber,
      addMemberEmail,
      toggleMemberActive,
      pendingInvite,
      joiningInvite,
      acceptPendingInvite,
      dismissPendingInvite,
      saveItem,
      toggleItemActive,
      adjustStock,
      saveCustomer,
      toggleCustomerActive,
      saveSupplier,
      toggleSupplierActive,
      recordPayment,
      reversePayment,
      createPurchase,
      createSaleBill,
      cancelBill,
      saveMachine,
      toggleMachineRepair,
      startRental,
      endRentalAndBill,
      saveExpenseType,
      removeOrArchiveExpenseType,
      saveExpense,
      runIntegrityCheck,
      resolveAttention,
      exportBackupJson,
      resetLocalPreview,
    }),
    [
      data,
      firebaseEnabled,
      authReady,
      firebaseUser,
      shopLookupPending,
      shopLookupError,
      accessDenied,
      sessionCheck.expired,
      sessionCheck.reason,
      currentMemberRole,
      userEmail,
      deviceId,
      syncState,
      isOnline,
      language,
      setLanguage,
      toasts,
      dismissToast,
      notify,
      signInWithGoogle,
      signOutUser,
      retryShopLookup,
      completeSetup,
      syncNow,
      updateShopProfile,
      updateStartingBillNumber,
      addMemberEmail,
      toggleMemberActive,
      pendingInvite,
      joiningInvite,
      acceptPendingInvite,
      dismissPendingInvite,
      saveItem,
      toggleItemActive,
      adjustStock,
      saveCustomer,
      toggleCustomerActive,
      saveSupplier,
      toggleSupplierActive,
      recordPayment,
      reversePayment,
      createPurchase,
      createSaleBill,
      cancelBill,
      saveMachine,
      toggleMachineRepair,
      startRental,
      endRentalAndBill,
      saveExpenseType,
      removeOrArchiveExpenseType,
      saveExpense,
      runIntegrityCheck,
      resolveAttention,
      exportBackupJson,
      resetLocalPreview,
    ]
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
};

export function useShop() {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error('useShop must be used inside ShopProvider');
  return ctx;
}
