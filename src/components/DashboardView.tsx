import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CreditCard,
  FileText,
  PackagePlus,
  ShieldCheck,
  ShoppingCart,
  Tractor,
  Wallet,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { NavSection } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { computeReports, getDateRangePreset, roundMoney } from '../lib/shopLogic';
import { formatDate, formatINR, formatNumber, todayYmd } from '../lib/format';
import { Button, Card, MicroGuide, StatusText, useBusyAction } from './ui';

export const DashboardView: React.FC<{
  onNavigate: (sec: NavSection) => void;
  onQuickAction: (action: 'new_sale' | 'new_rental' | 'receive_payment' | 'add_expense' | 'new_purchase' | 'add_product') => void;
}> = React.memo(({ onNavigate, onQuickAction }) => {
  const { data, language, runIntegrityCheck } = useShop();
  const dict = getDict(language);
  const [showTrendTable, setShowTrendTable] = useState(false);
  const { isBusy, run } = useBusyAction();
  const today = todayYmd();

  const todayReports = useMemo(() => computeReports(data, today, today), [data, today]);
  const monthRange = useMemo(() => getDateRangePreset('month', today), [today]);
  const monthReports = useMemo(() => computeReports(data, monthRange.from, monthRange.to), [data, monthRange]);

  const totalCustomerDue = useMemo(
    () => roundMoney(data.customers.filter((c) => c.active && !c.mergedInto).reduce((s, c) => s + Math.max(0, c.balance), 0)),
    [data.customers]
  );
  const totalSupplierPayable = useMemo(
    () => roundMoney(data.suppliers.filter((s) => s.active).reduce((sum, s) => sum + Math.max(0, s.balance), 0)),
    [data.suppliers]
  );
  const openAttention = data.attention.filter((a) => a.status === 'open');
  const lowStockItems = data.items.filter((i) => i.active && i.qty <= i.lowLevel);
  const activeRentalsCount = data.rentals.filter((r) => r.status === 'open').length;

  const salesTrend = useMemo(() => {
    const out: Array<{ date: string; label: string; sales: number; collected: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(`${today}T12:00:00`);
      d.setDate(d.getDate() - i);
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const dayBills = data.bills.filter((b) => b.status === 'active' && b.date === ymd);
      const sales = roundMoney(dayBills.reduce((s, b) => s + b.total, 0));
      const collected = roundMoney(dayBills.reduce((s, b) => s + b.cash + b.upi, 0));
      out.push({
        date: ymd,
        label: formatDate(ymd).slice(0, 6),
        sales,
        collected,
      });
    }
    return out;
  }, [data.bills, today]);

  const recentBills = data.bills.slice(0, 5);

  const summaryCards = [
    {
      label: dict.dashboard.todaySales,
      value: formatINR(todayReports.salesTotal, false),
      sub: `${todayReports.activeBills.length} bill${todayReports.activeBills.length === 1 ? '' : 's'} today`,
      target: 'sales' as NavSection,
    },
    {
      label: dict.dashboard.todayCollected,
      value: formatINR(todayReports.collectedCash + todayReports.collectedUpi, false),
      sub: `Cash ${formatINR(todayReports.collectedCash, false)} · UPI ${formatINR(todayReports.collectedUpi, false)}`,
      target: 'payments' as NavSection,
    },
    {
      label: dict.dashboard.customerDue,
      value: formatINR(totalCustomerDue, false),
      sub: `${todayReports.salesUdhar > 0 ? `${formatINR(todayReports.salesUdhar, false)} udhar today` : 'Total receivable'}`,
      target: 'customers' as NavSection,
      accent: totalCustomerDue > 0 ? 'text-[#B45309]' : 'text-[#172033]',
    },
    {
      label: dict.dashboard.supplierPayable,
      value: formatINR(totalSupplierPayable, false),
      sub: `${formatINR(todayReports.purchasesTotal, false)} bought today`,
      target: 'suppliers' as NavSection,
    },
    {
      label: dict.dashboard.todayExpenses,
      value: formatINR(todayReports.expensesTotal, false),
      sub: `${todayReports.rangeExpenses.length} expense${todayReports.rangeExpenses.length === 1 ? '' : 's'} today`,
      target: 'expenses' as NavSection,
    },
    {
      label: dict.dashboard.rentalIncome,
      value: formatINR(monthReports.rentalBillTotal, false),
      sub: `${activeRentalsCount} machine${activeRentalsCount === 1 ? '' : 's'} out now · This month`,
      target: 'rentals' as NavSection,
    },
    {
      label: dict.dashboard.todayPurchases,
      value: formatINR(todayReports.purchasesTotal, false),
      sub: `${todayReports.rangePurchases.length} purchase${todayReports.rangePurchases.length === 1 ? '' : 's'} today`,
      target: 'purchases' as NavSection,
    },
    {
      label: dict.dashboard.estProfit,
      value: formatINR(monthReports.estimatedProfit, false),
      sub: dict.dashboard.estProfitNote,
      target: 'reports' as NavSection,
      accent: monthReports.estimatedProfit < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]',
    },
  ];

  const quickActions = [
    { id: 'new_sale' as const, label: dict.dashboard.newSale, icon: FileText, primary: true },
    { id: 'new_rental' as const, label: dict.dashboard.newRental, icon: Tractor },
    { id: 'receive_payment' as const, label: dict.dashboard.receivePayment, icon: CreditCard },
    { id: 'add_expense' as const, label: dict.dashboard.addExpense, icon: Wallet },
    { id: 'new_purchase' as const, label: dict.dashboard.newPurchase, icon: ShoppingCart },
    { id: 'add_product' as const, label: dict.dashboard.addProduct, icon: PackagePlus },
  ];

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[14px] font-medium text-[#64748B]">{formatDate(today)}</p>
          <h1 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#172033] mt-0.5">
            {dict.dashboard.goodMorning}, {data.shop?.name}
          </h1>
        </div>
        <Button
          variant="secondary"
          size="sm"
          loading={isBusy('audit')}
          loadingText="Checking..."
          onClick={() => void run('audit', () => runIntegrityCheck())}
        >
          <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
          {dict.dashboard.checkAccounts}
        </Button>
      </div>

      <MicroGuide storageKey="dashboard" title="Quick start guide" steps={dict.guides.dashboard} />

      {/* Needs Attention Banner */}
      {openAttention.length > 0 && (
        <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-6 h-6 text-[#B91C1C] shrink-0 mt-0.5" />
            <div>
              <h2 className="text-[17px] font-bold text-[#7F1D1D]">
                {openAttention.length} {openAttention.length === 1 ? 'item needs' : 'items need'} your attention
              </h2>
              <p className="text-[14px] text-[#991B1B] mt-0.5">{openAttention[0].message}</p>
            </div>
          </div>
          <Button variant="danger" size="sm" onClick={() => onNavigate('attention')}>
            Review Now
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      )}

      {/* Quick Actions (Large Senior-Friendly Buttons) */}
      <section aria-label={dict.dashboard.quickActions}>
        <h2 className="text-[18px] font-bold text-[#172033] mb-3">{dict.dashboard.quickActions}</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.id}
                type="button"
                onClick={() => onQuickAction(qa.id)}
                className={`min-h-[76px] p-4 rounded-2xl border flex flex-col items-start justify-between gap-2 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                  qa.primary
                    ? 'bg-[#2563EB] border-[#2563EB] text-white hover:bg-[#1D4ED8]'
                    : 'bg-white border-[#E2E8F0] text-[#172033] hover:bg-[#EFF6FF] hover:border-[#BFDBFE]'
                }`}
              >
                <Icon className={`w-5 h-5 ${qa.primary ? 'text-white' : 'text-[#2563EB]'}`} />
                <span className="text-[15px] font-semibold leading-snug">{qa.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Summary Cards (Sales revenue separated from Cash collected) */}
      <section aria-label="Business summary">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {summaryCards.map((card) => (
            <button
              key={card.label}
              type="button"
              onClick={() => onNavigate(card.target)}
              className="bg-white border border-[#E2E8F0] hover:border-[#93C5FD] rounded-2xl p-4 sm:p-5 text-left transition-colors cursor-pointer flex flex-col justify-between min-h-[118px]"
            >
              <span className="text-[13px] font-semibold text-[#64748B]">{card.label}</span>
              <span className={`mt-2 text-[22px] sm:text-[26px] font-bold font-mono tabular-nums leading-tight ${card.accent || 'text-[#172033]'}`}>
                {card.value}
              </span>
              <span className="mt-1.5 text-[12px] text-[#64748B] leading-snug">{card.sub}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Alerts + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 cv-section">
        {/* Low Stock Alerts */}
        <Card className="p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-[17px] font-bold text-[#172033]">{dict.dashboard.lowStockAlerts}</h2>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-[13px] font-semibold text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
            >
              {dict.common.viewAll}
            </button>
          </div>
          {lowStockItems.length === 0 ? (
            <p className="text-[14px] text-[#64748B] py-4">All products are above their low-stock threshold.</p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {lowStockItems.slice(0, 6).map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-[#172033] truncate">{item.name}</p>
                    <p className="text-[13px] text-[#64748B] tabular-nums">
                      Min: {formatNumber(item.lowLevel)} {item.unit}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-[15px] font-mono font-bold tabular-nums ${item.qty <= 0 ? 'text-[#B91C1C]' : 'text-[#B45309]'}`}>
                      {formatNumber(item.qty)} {item.unit}
                    </p>
                    <StatusText
                      tone={item.qty <= 0 ? 'danger' : 'warning'}
                      label={item.qty < 0 ? 'Below zero' : item.qty === 0 ? 'Out of stock' : 'Low stock'}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Recent Transactions */}
        <Card className="p-5 lg:col-span-2 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-[17px] font-bold text-[#172033]">{dict.dashboard.recentTransactions}</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-[13px] font-semibold text-[#2563EB] hover:underline cursor-pointer whitespace-nowrap"
            >
              {dict.common.viewAll}
            </button>
          </div>
          {recentBills.length === 0 ? (
            <div className="py-6 text-center">
              <AlertTriangle className="w-6 h-6 text-[#94A3B8] mx-auto mb-2" />
              <p className="text-[15px] text-[#64748B]">No bills created yet. Tap "New Sale" to make your first bill.</p>
            </div>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {recentBills.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onNavigate('sales')}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] px-2 -mx-2 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-[#172033] truncate">
                      #{b.no} · {b.customerName}
                    </p>
                    <p className="text-[13px] text-[#64748B]">
                      {formatDate(b.date)} · {b.type === 'rent' ? 'Machine Rental' : 'Sale'} · Cash {formatINR(b.cash, false)} / UPI {formatINR(b.upi, false)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-[15px] font-mono font-bold tabular-nums ${b.status === 'cancelled' ? 'line-through text-[#94A3B8]' : 'text-[#172033]'}`}>
                      {formatINR(b.total)}
                    </p>
                    <StatusText
                      tone={b.status === 'cancelled' ? 'danger' : b.udhar > 0 ? 'warning' : 'success'}
                      label={b.status === 'cancelled' ? 'Cancelled' : b.udhar > 0 ? `Udhar ${formatINR(b.udhar, false)}` : 'Paid'}
                    />
                  </div>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Single Purposeful Sales Trend Chart with Tabular Alternative */}
      <Card className="p-5 cv-section">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[17px] font-bold text-[#172033]">{dict.dashboard.salesTrend}</h2>
            <p className="text-[13px] text-[#64748B]">Billed sales vs cash &amp; UPI collected in INR (₹) · Active bills only</p>
          </div>
          <button
            type="button"
            onClick={() => setShowTrendTable((t) => !t)}
            className="text-[13px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
          >
            {showTrendTable ? 'Show chart' : 'Show table'}
          </button>
        </div>

        {showTrendTable ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B] text-left">
                  <th className="py-2 pr-4 font-semibold">Date</th>
                  <th className="py-2 px-4 font-semibold text-right">Billed Sales</th>
                  <th className="py-2 pl-4 font-semibold text-right">Collected (Cash/UPI)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {salesTrend.map((row) => (
                  <tr key={row.date}>
                    <td className="py-2.5 pr-4">{formatDate(row.date)}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatINR(row.sales)}</td>
                    <td className="py-2.5 pl-4 text-right font-mono tabular-nums">{formatINR(row.collected)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={salesTrend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748B', fontSize: 12 }} axisLine={false} tickLine={false} width={52} />
                <Tooltip
                  formatter={(v) => formatINR(Number(v))}
                  contentStyle={{ borderRadius: 12, borderColor: '#E2E8F0', fontSize: 13 }}
                />
                <Bar dataKey="sales" name="Sales" fill="#2563EB" radius={[6, 6, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="collected" name="Collected" fill="#15803D" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Card>
    </div>
  );
});
