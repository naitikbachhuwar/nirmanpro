/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Suspense, lazy, useEffect, useState } from 'react';
import type { NavSection } from './types/shop';
import { ShopProvider, useShop } from './lib/store';
import { canRoleAccessSection, getDefaultSectionForRole, resolveAppRoute, resolveAuthScreenMode } from './lib/shopLogic';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/AppShell';
import { AuthSetup } from './components/AuthSetup';
import { DashboardView } from './components/DashboardView';
import { SalesView } from './components/SalesView';
import { NirmanSplashOverlay } from './components/NirmanIntro';
import { NotFoundPage, PrivacyPolicyPage, TermsPage } from './components/LegalAndStatusPages';
import { AppBootSkeleton, PageSkeleton } from './components/Skeletons';
import { ToastContainer } from './components/ui';

// Code-split secondary views so initial bundle loads fast while primary billing & home stay instant
const ProductsView = lazy(() => import('./components/ProductsView').then((m) => ({ default: m.ProductsView })));
const PurchasesView = lazy(() => import('./components/PurchasesView').then((m) => ({ default: m.PurchasesView })));
const PartiesView = lazy(() => import('./components/PartiesView').then((m) => ({ default: m.PartiesView })));
const RentalsView = lazy(() => import('./components/RentalsView').then((m) => ({ default: m.RentalsView })));
const ExpensesView = lazy(() => import('./components/ExpensesView').then((m) => ({ default: m.ExpensesView })));
const PaymentsView = lazy(() => import('./components/PaymentsView').then((m) => ({ default: m.PaymentsView })));
const HistoryView = lazy(() => import('./components/HistoryView').then((m) => ({ default: m.HistoryView })));
const ReportsView = lazy(() => import('./components/ReportsView').then((m) => ({ default: m.ReportsView })));
const AttentionView = lazy(() => import('./components/AttentionView').then((m) => ({ default: m.AttentionView })));
const SettingsView = lazy(() => import('./components/SettingsView').then((m) => ({ default: m.SettingsView })));

function NirmanProApp() {
  const {
    data,
    authReady,
    firebaseEnabled,
    firebaseUser,
    shopLookupPending,
    shopLookupError,
    accessDenied,
    sessionExpired,
    currentMemberRole,
    notify,
    toasts,
    dismissToast,
  } = useShop();
  const [section, setSection] = useState<NavSection>('dashboard');
  const [actionNonce, setActionNonce] = useState(0);
  const [startNewSales, setStartNewSales] = useState(false);

  const effectiveSection: NavSection = canRoleAccessSection(currentMemberRole, section)
    ? section
    : getDefaultSectionForRole(currentMemberRole);

  const handleNavigate = (sec: NavSection) => {
    if (!canRoleAccessSection(currentMemberRole, sec)) {
      notify('This section is blocked for staff accounts.', 'warning');
      setStartNewSales(false);
      setActionNonce(0);
      setSection(getDefaultSectionForRole(currentMemberRole));
      return;
    }
    setStartNewSales(false);
    setActionNonce(0);
    setSection(sec);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleQuickAction = (
    action: 'new_sale' | 'new_rental' | 'receive_payment' | 'add_expense' | 'new_purchase' | 'add_product'
  ) => {
    const map: Record<typeof action, NavSection> = {
      new_sale: 'sales',
      new_rental: 'rentals',
      receive_payment: 'payments',
      add_expense: 'expenses',
      new_purchase: 'purchases',
      add_product: 'products',
    };
    const targetSec = map[action];
    if (!canRoleAccessSection(currentMemberRole, targetSec)) {
      notify('This section is blocked for staff accounts.', 'warning');
      return;
    }
    setActionNonce((n) => n + 1);
    setStartNewSales(action === 'new_sale');
    setSection(targetSec);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const screenMode = resolveAuthScreenMode({
    authReady,
    firebaseEnabled,
    hasUser: Boolean(firebaseUser),
    hasShop: Boolean(data.shop),
    shopLookupPending,
    shopLookupError,
    accessDenied,
    sessionExpired,
  });

  let screen: React.ReactNode;
  if (screenMode === 'booting') {
    screen = <AppBootSkeleton />;
  } else if (screenMode !== 'app') {
    screen = (
      <>
        <AuthSetup />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  } else {
    screen = (
      <AppShell active={effectiveSection} onNavigate={handleNavigate}>
        <Suspense fallback={<PageSkeleton />}>
          {effectiveSection === 'dashboard' && <DashboardView onNavigate={handleNavigate} onQuickAction={handleQuickAction} />}
          {effectiveSection === 'products' && <ProductsView key={`prod-${actionNonce}`} openNewTrigger={actionNonce} />}
          {effectiveSection === 'sales' && <SalesView key={`sales-${startNewSales}-${actionNonce}`} startNew={startNewSales} />}
          {effectiveSection === 'purchases' && <PurchasesView key={`pur-${actionNonce}`} openNewTrigger={actionNonce} />}
          {effectiveSection === 'customers' && <PartiesView kind="customer" />}
          {effectiveSection === 'suppliers' && <PartiesView kind="supplier" />}
          {effectiveSection === 'rentals' && <RentalsView key={`rent-${actionNonce}`} openNewTrigger={actionNonce} />}
          {effectiveSection === 'expenses' && <ExpensesView key={`exp-${actionNonce}`} openNewTrigger={actionNonce} />}
          {effectiveSection === 'payments' && <PaymentsView key={`pay-${actionNonce}`} openNewTrigger={actionNonce} />}
          {effectiveSection === 'history' && <HistoryView />}
          {effectiveSection === 'reports' && <ReportsView />}
          {effectiveSection === 'attention' && <AttentionView />}
          {effectiveSection === 'settings' && <SettingsView />}
        </Suspense>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </AppShell>
    );
  }

  return (
    <>
      {screen}
      <NirmanSplashOverlay />
    </>
  );
}

function AppRouter() {
  const [pathname, setPathname] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const syncPath = () => setPathname(window.location.pathname || '/');
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  const route = resolveAppRoute(pathname);
  if (route === 'privacy') return <PrivacyPolicyPage />;
  if (route === 'terms') return <TermsPage />;
  if (route === 'not_found') return <NotFoundPage requestedPath={pathname} />;
  return <NirmanProApp />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ShopProvider>
        <AppRouter />
      </ShopProvider>
    </ErrorBoundary>
  );
}
