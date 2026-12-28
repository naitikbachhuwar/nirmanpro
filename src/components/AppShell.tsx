import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BarChart3,
  Clock,
  CreditCard,
  FileText,
  Home,
  Loader2,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  RefreshCw,
  Settings,
  ShoppingCart,
  Tractor,
  Truck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { Language, NavSection } from '../types/shop';
import { getDict } from '../lib/i18n';
import { canRoleAccessSection, getDefaultSectionForRole } from '../lib/shopLogic';
import { useShop } from '../lib/store';
import { formatDateTime } from '../lib/format';
import { Button, Modal, SyncStatusButton, useBusyAction } from './ui';

interface NavItem {
  id: NavSection;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: number;
}

export const AppShell: React.FC<{
  active: NavSection;
  onNavigate: (sec: NavSection) => void;
  children: React.ReactNode;
}> = ({ active, onNavigate, children }) => {
  const {
    data,
    language,
    setLanguage,
    syncState,
    firebaseEnabled,
    currentMemberRole,
    signOutUser,
    userEmail,
    deviceId,
    runIntegrityCheck,
    syncNow,
    pendingInvite,
    joiningInvite,
    acceptPendingInvite,
    dismissPendingInvite,
  } = useShop();
  const dict = getDict(language);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [dismissedStockKey, setDismissedStockKey] = useState<string | null>(null);
  const { isBusy, run } = useBusyAction();

  const isStaff = currentMemberRole === 'staff';
  const defaultSection = getDefaultSectionForRole(currentMemberRole);
  const openAttentionCount = data.attention.filter((a) => a.status === 'open').length;

  const stockAlert = useMemo(() => {
    const outItems = data.items.filter((i) => i.active && i.qty <= 0);
    const lowItems = data.items.filter((i) => i.active && i.qty > 0 && i.qty <= i.lowLevel);
    const combined = [...outItems, ...lowItems];
    if (combined.length === 0) return null;
    const signature = combined
      .map((i) => `${i.id}:${i.qty <= 0 ? 'o' : 'l'}`)
      .sort()
      .join('|');
    const previewNames = combined.slice(0, 3).map((i) => i.name);
    const remainingCount = Math.max(0, combined.length - previewNames.length);
    return {
      outCount: outItems.length,
      lowCount: lowItems.length,
      hasOut: outItems.length > 0,
      signature,
      previewNames,
      remainingCount,
    };
  }, [data.items]);

  const showStockBanner = Boolean(
    !isStaff && stockAlert && dismissedStockKey !== stockAlert.signature
  );

  const allNavItems: NavItem[] = [
    { id: 'dashboard', label: dict.nav.dashboard, icon: Home },
    { id: 'sales', label: dict.nav.sales, icon: FileText },
    { id: 'products', label: dict.nav.products, icon: Package },
    { id: 'purchases', label: dict.nav.purchases, icon: ShoppingCart },
    { id: 'customers', label: dict.nav.customers, icon: Users },
    { id: 'suppliers', label: dict.nav.suppliers, icon: Truck },
    { id: 'rentals', label: dict.nav.rentals, icon: Tractor },
    { id: 'expenses', label: dict.nav.expenses, icon: Wallet },
    { id: 'payments', label: isStaff ? 'Receiving Money' : dict.nav.payments, icon: CreditCard },
    { id: 'history', label: dict.nav.history, icon: Clock },
    { id: 'reports', label: dict.nav.reports, icon: BarChart3 },
    { id: 'attention', label: dict.nav.attention, icon: AlertCircle, badge: openAttentionCount },
    { id: 'settings', label: dict.nav.settings, icon: Settings },
  ];
  const navItems = allNavItems.filter((item) => canRoleAccessSection(currentMemberRole, item.id));

  const mobileTabs: Array<{ id: NavSection | 'more'; label: string; icon: React.FC<{ className?: string }> }> = isStaff
    ? [
        { id: 'sales', label: dict.nav.sales, icon: Receipt },
        { id: 'rentals', label: dict.nav.rentalsShort, icon: Tractor },
        { id: 'payments', label: 'Receive Money', icon: CreditCard },
        { id: 'more', label: dict.nav.more, icon: Menu },
      ]
    : [
        { id: 'dashboard', label: dict.nav.dashboard, icon: Home },
        { id: 'sales', label: dict.nav.sales, icon: Receipt },
        { id: 'customers', label: dict.nav.customers, icon: Users },
        { id: 'rentals', label: dict.nav.rentalsShort, icon: Tractor },
        { id: 'more', label: dict.nav.more, icon: Menu },
      ];

  const syncLabel =
    syncState === 'local'
      ? dict.sync.savedLocal
      : syncState === 'offline'
        ? dict.sync.offline
        : syncState === 'failed'
          ? dict.sync.failed
          : syncState === 'pending'
            ? dict.sync.pending
            : dict.sync.synced;

  const handleNav = (id: NavSection) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#172033] flex">
      {/* Desktop & Tablet Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 bg-white border-r border-[#E2E8F0] sticky top-0 h-screen transform-gpu transition-[width] duration-200 no-print ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        <div className="h-16 px-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2">
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => handleNav(defaultSection)}
              className="flex items-center min-w-0 cursor-pointer text-left"
              aria-label="NirmanPro Home"
            >
              <img src="/logo.png" alt="NirmanPro" className="h-11 w-auto object-contain shrink-0" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-9 h-9 rounded-lg text-[#64748B] hover:text-[#172033] hover:bg-[#F1F5F9] flex items-center justify-center shrink-0 mx-auto cursor-pointer"
          >
            {sidebarCollapsed ? <PanelLeftOpen className="w-5 h-5" /> : <PanelLeftClose className="w-5 h-5" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-1" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full min-h-[44px] px-3 rounded-[10px] flex items-center gap-3 text-[14px] font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#EFF6FF] text-[#2563EB]'
                    : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#172033]'
                } ${sidebarCollapsed ? 'justify-center' : ''}`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                {!sidebarCollapsed && (
                  <>
                    <span className="truncate flex-1 text-left">{item.label}</span>
                    {item.badge && item.badge > 0 ? (
                      <span className="text-[12px] font-bold text-[#B91C1C] tabular-nums">{item.badge}</span>
                    ) : null}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="p-4 border-t border-[#E2E8F0] space-y-2.5">
            <div>
              <p className="text-[13px] font-semibold text-[#172033] truncate">{data.shop?.name || 'Your Shop'}</p>
              <p className="text-[12px] text-[#64748B] truncate mt-0.5">{userEmail}</p>
            </div>
            {isStaff && firebaseEnabled && (
              <button
                type="button"
                disabled={isBusy('signout')}
                aria-busy={isBusy('signout') || undefined}
                onClick={() => void run('signout', () => signOutUser())}
                className="w-full h-9 px-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[13px] font-semibold text-[#334155] inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                {isBusy('signout') ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
                {isBusy('signout') ? 'Signing out...' : 'Sign Out'}
              </button>
            )}
          </div>
        )}
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (compact <= 60px) */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-[#E2E8F0] px-4 lg:px-8 flex items-center justify-between gap-3 transform-gpu no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => handleNav(defaultSection)}
              className="md:hidden flex items-center gap-2.5 shrink-0 cursor-pointer"
              aria-label="NirmanPro Home"
            >
              <img src="/logo.png" alt="NirmanPro" className="h-8 w-auto object-contain shrink-0" />
              {data.shop?.name ? (
                <span className="text-[16px] font-bold text-[#172033] truncate max-w-[140px]">
                  {data.shop.name}
                </span>
              ) : null}
            </button>
            <span className="hidden md:block text-[14px] font-semibold text-[#172033] truncate">
              {data.shop?.name || 'NirmanPro'}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Compact Language Switcher */}
            <div className="hidden sm:flex items-center gap-0.5 bg-[#F1F5F9] p-0.5 rounded-lg" role="group" aria-label="Language">
              {(['en', 'mr', 'hi'] as Language[]).map((lng) => (
                <button
                  key={lng}
                  type="button"
                  onClick={() => setLanguage(lng)}
                  className={`px-2.5 h-8 rounded-md text-[12px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    language === lng ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B] hover:text-[#172033]'
                  }`}
                >
                  {lng === 'en' ? 'EN' : lng === 'mr' ? 'मराठी' : 'हिन्दी'}
                </button>
              ))}
            </div>

            {!isStaff && openAttentionCount > 0 && (
              <button
                type="button"
                onClick={() => handleNav('attention')}
                className="h-10 px-2.5 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                aria-label={`${openAttentionCount} items need attention`}
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">{openAttentionCount}</span>
              </button>
            )}

            <SyncStatusButton
              state={syncState}
              label={syncLabel}
              pendingCount={data.pendingCount}
              onClick={() => setSyncModalOpen(true)}
            />
          </div>
        </header>

        {/* Flashing Top Stock Alert Banner (GPU opacity pulse layer) */}
        {showStockBanner && stockAlert && (
          <div
            role="alert"
            aria-live="assertive"
            className={`sticky top-14 z-20 overflow-hidden border-b-2 px-4 lg:px-8 py-2.5 transform-gpu no-print ${
              stockAlert.hasOut
                ? 'bg-[#FEF2F2] border-[#DC2626] text-[#7F1D1D]'
                : 'bg-[#FFFBEB] border-[#D97706] text-[#78350F]'
            }`}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 ${
                stockAlert.hasOut ? 'stock-alert-pulse-danger' : 'stock-alert-pulse-warning'
              }`}
            />
            <div className="relative max-w-[1440px] mx-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                <AlertTriangle
                  className={`w-5 h-5 shrink-0 mt-0.5 sm:mt-0 animate-pulse ${
                    stockAlert.hasOut ? 'text-[#B91C1C]' : 'text-[#B45309]'
                  }`}
                />
                <div className="min-w-0 text-[13px] sm:text-[14px] leading-snug">
                  <span className="font-bold">
                    {stockAlert.outCount > 0 ? `${stockAlert.outCount} ${dict.stockAlert.outOfStock}` : ''}
                    {stockAlert.outCount > 0 && stockAlert.lowCount > 0 ? ' · ' : ''}
                    {stockAlert.lowCount > 0 ? `${stockAlert.lowCount} ${dict.stockAlert.lowStock}` : ''}
                  </span>
                  <span className="mx-1.5 opacity-60">—</span>
                  <span className="font-medium break-words">
                    {stockAlert.previewNames.join(', ')}
                    {stockAlert.remainingCount > 0 ? ` +${stockAlert.remainingCount} ${dict.stockAlert.more}` : ''}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={() => handleNav('products')}
                  className={`h-8 px-3 rounded-lg text-[12px] sm:text-[13px] font-bold text-white whitespace-nowrap transition-colors cursor-pointer ${
                    stockAlert.hasOut
                      ? 'bg-[#B91C1C] hover:bg-[#991B1B]'
                      : 'bg-[#B45309] hover:bg-[#92400E]'
                  }`}
                >
                  {dict.stockAlert.viewProducts}
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedStockKey(stockAlert.signature)}
                  aria-label={dict.stockAlert.dismiss}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                    stockAlert.hasOut
                      ? 'text-[#991B1B] hover:bg-[#FECACA]'
                      : 'text-[#92400E] hover:bg-[#FDE68A]'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pending Shop Invite Switch Banner (for accounts that accidentally created an extra setup shop earlier) */}
        {pendingInvite && (
          <div
            role="region"
            aria-label="Shop invitation"
            className="bg-[#EFF6FF] border-b border-[#BFDBFE] px-4 lg:px-8 py-3 no-print"
          >
            <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
              <div className="text-[14px] text-[#1E3A8A]">
                <span className="font-bold">Shop invitation:</span>{' '}
                You were invited to <strong>{pendingInvite.shopName}</strong> as{' '}
                <strong className="capitalize">{pendingInvite.role}</strong>.
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  loading={joiningInvite}
                  loadingText="Joining shop..."
                  onClick={() => void acceptPendingInvite()}
                >
                  Switch to {pendingInvite.shopName}
                </Button>
                <button
                  type="button"
                  onClick={() => dismissPendingInvite()}
                  className="px-2.5 h-9 rounded-lg text-[13px] font-medium text-[#475569] hover:bg-[#DBEAFE] cursor-pointer"
                >
                  Later
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Scrollable Workspace */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Nav (compact height ~60px <= 15% of viewport) */}
      <nav
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[#E2E8F0] grid ${
          isStaff ? 'grid-cols-4' : 'grid-cols-5'
        } h-[62px] pb-safe transform-gpu no-print`}
        aria-label="Mobile navigation"
      >
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id !== 'more' && active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'more') setMobileMenuOpen(true);
                else handleNav(tab.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-semibold cursor-pointer ${
                isActive ? 'text-[#2563EB]' : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[68px]">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-[#0F172A]/45 flex justify-end no-print"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-[82%] max-w-[320px] bg-white h-full flex flex-col border-l border-[#E2E8F0]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="h-14 px-4 border-b border-[#E2E8F0] flex items-center justify-between">
              <img src="/logo.png" alt="NirmanPro" className="h-9 w-auto object-contain" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="w-10 h-10 rounded-lg flex items-center justify-center text-[#64748B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="px-4 py-3 border-b border-[#E2E8F0] flex items-center gap-2">
              {(['en', 'mr', 'hi'] as Language[]).map((lng) => (
                <button
                  key={lng}
                  type="button"
                  onClick={() => setLanguage(lng)}
                  className={`flex-1 h-9 rounded-lg text-[13px] font-semibold border cursor-pointer ${
                    language === lng
                      ? 'bg-[#EFF6FF] border-[#2563EB] text-[#2563EB]'
                      : 'bg-white border-[#E2E8F0] text-[#475569]'
                  }`}
                >
                  {lng === 'en' ? 'English' : lng === 'mr' ? 'मराठी' : 'हिन्दी'}
                </button>
              ))}
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNav(item.id)}
                    className={`w-full min-h-[48px] px-3.5 rounded-[10px] flex items-center gap-3 text-[15px] font-semibold cursor-pointer ${
                      isActive ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#172033] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    <span className="flex-1 text-left truncate">{item.label}</span>
                    {item.badge && item.badge > 0 ? (
                      <span className="text-[13px] font-bold text-[#B91C1C] tabular-nums">{item.badge}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {isStaff && firebaseEnabled && (
              <div className="p-3 border-t border-[#E2E8F0]">
                <button
                  type="button"
                  disabled={isBusy('signout')}
                  aria-busy={isBusy('signout') || undefined}
                  onClick={() => {
                    void run('signout', () => signOutUser()).then(() => setMobileMenuOpen(false));
                  }}
                  className="w-full h-11 px-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[14px] font-semibold text-[#334155] inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {isBusy('signout') ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
                  {isBusy('signout') ? 'Signing out...' : 'Sign Out'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Sync Details Dialog */}
      <Modal
        open={syncModalOpen}
        title="Data & Sync Status"
        subtitle={firebaseEnabled ? 'Cloud Firestore offline-first sync' : 'Saved locally on this device'}
        onClose={() => setSyncModalOpen(false)}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-[12px] font-medium text-[#64748B]">Mode</p>
              <p className="text-[15px] font-semibold text-[#172033] mt-0.5">{syncLabel}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-[12px] font-medium text-[#64748B]">Device ID</p>
              <p className="text-[14px] font-mono font-semibold text-[#172033] mt-0.5 truncate">{deviceId}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-[12px] font-medium text-[#64748B]">Pending changes</p>
              <p className="text-[16px] font-mono font-bold text-[#172033] mt-0.5 tabular-nums">{data.pendingCount}</p>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <p className="text-[12px] font-medium text-[#64748B]">Last cloud sync</p>
              <p className="text-[14px] font-semibold text-[#172033] mt-0.5">{formatDateTime(data.lastSyncAt || undefined)}</p>
            </div>
          </div>

          {data.lastSyncError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[14px] text-[#991B1B] leading-relaxed flex items-start gap-2.5"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#B91C1C]" />
              <div>
                <p className="font-semibold">Cloud sync issue</p>
                <p className="mt-0.5">{data.lastSyncError}</p>
              </div>
            </div>
          )}

          {firebaseEnabled && syncState === 'offline' && !data.lastSyncError && (
            <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[14px] text-[#92400E] leading-relaxed">
              This device is currently offline. Your changes are saved locally and will sync automatically when you reconnect.
            </div>
          )}

          {!firebaseEnabled && (
            <div className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[14px] text-[#1E3A8A] leading-relaxed">
              <strong>Saved on this device:</strong> Your shop data is stored safely in this browser right now. Add your own Firebase project keys in your environment variables (see <code className="font-mono">FIREBASE_SETUP.md</code>) to turn on multi-device Google Sign-In and Cloud Firestore sync. Browser storage alone is not a permanent backup—export a JSON backup regularly from Settings.
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            {!isStaff && (
              <Button
                variant="secondary"
                className="flex-1"
                loading={isBusy('audit')}
                loadingText="Checking..."
                onClick={() => void run('audit', () => runIntegrityCheck())}
              >
                Run Account Check
              </Button>
            )}
            {firebaseEnabled ? (
              <>
                <Button
                  className="flex-1"
                  loading={isBusy('sync-now')}
                  loadingText="Syncing..."
                  onClick={() => void run('sync-now', () => syncNow())}
                >
                  <RefreshCw className="w-4 h-4" />
                  Sync Now
                </Button>
                <Button variant="secondary" onClick={() => setSyncModalOpen(false)}>
                  Close
                </Button>
              </>
            ) : (
              <Button className="flex-1" onClick={() => setSyncModalOpen(false)}>
                Done
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
};
