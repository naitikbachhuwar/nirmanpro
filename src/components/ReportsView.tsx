import React, { useMemo, useState } from 'react';
import { Download, FileDown, Printer } from 'lucide-react';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { computeReports, getDateRangePreset, roundMoney, toCsv } from '../lib/shopLogic';
import { downloadAllReportsPdf } from '../lib/reportsPdf';
import { downloadFile, formatDate, formatINR, formatNumber, todayYmd } from '../lib/format';
import { Button, Card, inputClass, PageHeader, useBusyAction } from './ui';

type ReportId =
  | 'r1_daybook'
  | 'r2_sales'
  | 'r3_collections'
  | 'r4_customer_dues'
  | 'r5_supplier_dues'
  | 'r6_stock'
  | 'r7_stock_movement'
  | 'r8_purchases'
  | 'r9_rental'
  | 'r10_expenses'
  | 'r11_profit';

const REPORTS_META: Array<{ id: ReportId; num: number; label: string; desc: string }> = [
  { id: 'r1_daybook', num: 1, label: 'Day Book (Roznam)', desc: 'Every bill, customer payment, purchase, supplier payout, and expense by date.' },
  { id: 'r2_sales', num: 2, label: 'Sales', desc: 'Sales totals by item and by customer (cancelled bills excluded).' },
  { id: 'r3_collections', num: 3, label: 'Collections', desc: 'Cash and UPI actually collected from bills and udhar payments.' },
  { id: 'r4_customer_dues', num: 4, label: 'Customer Dues', desc: 'Customers who owe money, highest first, with oldest unpaid bill date.' },
  { id: 'r5_supplier_dues', num: 5, label: 'Supplier Dues', desc: 'Suppliers the shop owes money to, with last payment date.' },
  { id: 'r6_stock', num: 6, label: 'Stock Value', desc: 'Current stock valued at purchase cost and selling price.' },
  { id: 'r7_stock_movement', num: 7, label: 'Stock Movement', desc: 'Opening, incoming, outgoing, and closing stock for each product.' },
  { id: 'r8_purchases', num: 8, label: 'Purchases', desc: 'Stock purchases summarized by supplier with paid and total cost.' },
  { id: 'r9_rental', num: 9, label: 'Rentals', desc: 'Machine hours, utilisation, rental income, expenses, and open udhar.' },
  { id: 'r10_expenses', num: 10, label: 'Expenses', desc: 'Operating expenses grouped by category.' },
  { id: 'r11_profit', num: 11, label: 'Profit (Estimate)', desc: 'Sales minus item cost minus expenses (non-audited estimate).' },
];

export const ReportsView: React.FC = () => {
  const { data, language, notify } = useShop();
  const dict = getDict(language);
  const [selected, setSelected] = useState<ReportId>('r1_daybook');
  const [preset, setPreset] = useState<'today' | 'week' | 'month' | 'year' | 'custom'>('month');
  const defaultRange = getDateRangePreset('month', todayYmd());
  const [from, setFrom] = useState(defaultRange.from);
  const [to, setTo] = useState(defaultRange.to);
  const [includePhonesInCsv, setIncludePhonesInCsv] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const { isBusy, run } = useBusyAction();

  const applyPreset = (p: 'today' | 'week' | 'month' | 'year') => {
    setPreset(p);
    const r = getDateRangePreset(p, todayYmd());
    setFrom(r.from);
    setTo(r.to);
  };

  const rep = useMemo(() => computeReports(data, from, to), [data, from, to]);
  const meta = REPORTS_META.find((m) => m.id === selected)!;

  const totalCollected = roundMoney(rep.collectedCash + rep.collectedUpi);
  const totalCustomerDue = useMemo(
    () => roundMoney(rep.customerDues.reduce((s, d) => s + d.balance, 0)),
    [rep.customerDues]
  );
  const totalSupplierDue = useMemo(
    () => roundMoney(rep.supplierDues.reduce((s, d) => s + d.balance, 0)),
    [rep.supplierDues]
  );

  const handleDownloadAllPdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      const { pageCount } = await downloadAllReportsPdf({ data, from, to });
      notify(`Downloaded all 11 reports in 1 PDF (${pageCount} page${pageCount === 1 ? '' : 's'}).`, 'success');
    } catch {
      notify('Could not generate the PDF report. Please try again.', 'danger');
    } finally {
      setPdfBusy(false);
    }
  };

  const exportCurrentCsv = () => {
    let csv = '';
    if (selected === 'r1_daybook') {
      csv = toCsv(['Date', 'Particulars', 'Type', 'Cash Delta', 'UPI Delta', 'Amount'], rep.dayBook.map((d) => [d.date, d.label, d.kind, d.cashDelta, d.upiDelta, d.amount]));
    } else if (selected === 'r2_sales') {
      csv = toCsv(['Item', 'Unit', 'Qty', 'Revenue', 'Cost'], rep.byItem.map((i) => [i.name, i.unit, i.qty, i.revenue, i.cost]));
    } else if (selected === 'r3_collections') {
      csv = toCsv(['Metric', 'Amount'], [['Cash Collected', rep.collectedCash], ['UPI Collected', rep.collectedUpi], ['Sales on Udhar', rep.salesUdhar]]);
    } else if (selected === 'r4_customer_dues') {
      csv = includePhonesInCsv
        ? toCsv(['Customer', 'Phone', 'Balance Due', 'Oldest Unpaid Date'], rep.customerDues.map((d) => [d.customer.name, d.customer.phone, d.balance, d.oldestUnpaidDate || '']))
        : toCsv(['Customer', 'Balance Due', 'Oldest Unpaid Date'], rep.customerDues.map((d) => [d.customer.name, d.balance, d.oldestUnpaidDate || '']));
    } else if (selected === 'r5_supplier_dues') {
      csv = includePhonesInCsv
        ? toCsv(['Supplier', 'Phone', 'Balance Payable', 'Last Payment Date'], rep.supplierDues.map((d) => [d.supplier.name, d.supplier.phone, d.balance, d.lastPaymentDate || '']))
        : toCsv(['Supplier', 'Balance Payable', 'Last Payment Date'], rep.supplierDues.map((d) => [d.supplier.name, d.balance, d.lastPaymentDate || '']));
    } else if (selected === 'r6_stock') {
      csv = toCsv(['Product', 'Unit', 'Qty', 'Cost Rate', 'Sell Rate', 'Value at Cost', 'Value at Sell'], data.items.filter((i) => i.active).map((i) => [i.name, i.unit, i.qty, i.costPrice, i.sellPrice, i.qty * i.costPrice, i.qty * i.sellPrice]));
    } else if (selected === 'r7_stock_movement') {
      csv = toCsv(['Product', 'Unit', 'Opening', 'In', 'Out', 'Closing'], rep.stockMovementSummary.map((r) => [r.item.name, r.item.unit, r.opening, r.inQty, r.outQty, r.closing]));
    } else if (selected === 'r8_purchases') {
      csv = toCsv(['Supplier', 'Count', 'Total', 'Paid'], rep.bySupplier.map((s) => [s.name, s.count, s.total, s.paid]));
    } else if (selected === 'r9_rental') {
      csv = toCsv(['Machine', 'Rentals', 'Hours', 'Income', 'Expenses', 'Utilisation %', 'Open Udhar'], rep.byMachine.map((m) => [m.name, m.rentalCount, m.hours, m.income, m.expenses, m.utilisationPct, m.openUdhar]));
    } else if (selected === 'r10_expenses') {
      csv = toCsv(['Category', 'Count', 'Amount'], rep.byExpenseType.map((e) => [e.name, e.count, e.amount]));
    } else {
      csv = toCsv(['Month', 'Sales', 'Item Cost', 'Expenses', 'Est. Profit'], rep.monthlyProfit.map((m) => [m.month, m.sales, m.cost, m.expenses, m.profit]));
    }
    downloadFile(`nirmanpro-${selected}-${from}-to-${to}.csv`, csv, 'text/csv;charset=utf-8;');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title={dict.nav.reports}
        subtitle="Clear summary of your whole shop. Download all 11 topics in one PDF or browse any topic below."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              loading={pdfBusy}
              loadingText="Preparing PDF..."
              onClick={() => void handleDownloadAllPdf()}
            >
              <FileDown className="w-4 h-4" />
              Download All Reports (PDF)
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={isBusy('csv')}
              loadingText="Exporting CSV..."
              onClick={() => void run('csv', exportCurrentCsv)}
            >
              <Download className="w-4 h-4" />
              {dict.common.exportCsv}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print Topic
            </Button>
          </div>
        }
      />

      {data.pendingCount > 0 && (
        <div className="p-3.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[14px] text-[#78350F]">
          Figures may still change until all changes saved on this device are synced online.
        </div>
      )}

      {/* Date Range Filters */}
      <Card className="p-4 flex flex-wrap items-center gap-3 no-print">
        <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-lg">
          {(['today', 'week', 'month', 'year'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => applyPreset(p)}
              className={`px-3 h-8 rounded-md text-[13px] font-semibold capitalize cursor-pointer ${
                preset === p ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <input type="date" aria-label="From date" className={`${inputClass} h-9 w-auto text-[14px]`} value={from} onChange={(e) => { setPreset('custom'); setFrom(e.target.value); }} />
          <span className="text-[#64748B]">to</span>
          <input type="date" aria-label="To date" className={`${inputClass} h-9 w-auto text-[14px]`} value={to} onChange={(e) => { setPreset('custom'); setTo(e.target.value); }} />
        </div>
        {(selected === 'r4_customer_dues' || selected === 'r5_supplier_dues') && (
          <label className="inline-flex items-center gap-2 text-[13px] text-[#334155] ml-auto cursor-pointer">
            <input
              type="checkbox"
              className="w-4 h-4 accent-[#2563EB]"
              checked={includePhonesInCsv}
              onChange={(e) => setIncludePhonesInCsv(e.target.checked)}
            />
            Include phone numbers in CSV
          </label>
        )}
      </Card>

      {/* Shop Overview at a Glance */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 no-print">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
          <p className="text-[12px] font-medium text-[#64748B]">Total Sales</p>
          <p className="text-[19px] font-mono font-bold text-[#172033] tabular-nums mt-0.5">{formatINR(rep.salesTotal)}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
          <p className="text-[12px] font-medium text-[#64748B]">Cash + UPI Collected</p>
          <p className="text-[19px] font-mono font-bold text-[#15803D] tabular-nums mt-0.5">{formatINR(totalCollected)}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
          <p className="text-[12px] font-medium text-[#64748B]">Customer Dues</p>
          <p className="text-[19px] font-mono font-bold text-[#B45309] tabular-nums mt-0.5">{formatINR(totalCustomerDue)}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
          <p className="text-[12px] font-medium text-[#64748B]">Supplier Dues</p>
          <p className="text-[19px] font-mono font-bold text-[#B91C1C] tabular-nums mt-0.5">{formatINR(totalSupplierDue)}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
          <p className="text-[12px] font-medium text-[#64748B]">Stock Value (Sell)</p>
          <p className="text-[19px] font-mono font-bold text-[#172033] tabular-nums mt-0.5">{formatINR(rep.stockValueSell)}</p>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-3.5">
          <p className="text-[12px] font-medium text-[#64748B]">Est. Profit</p>
          <p className={`text-[19px] font-mono font-bold tabular-nums mt-0.5 ${rep.estimatedProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
            {formatINR(rep.estimatedProfit)}
          </p>
        </div>
      </div>

      {/* Clear Topic Selector */}
      <div className="flex flex-wrap items-center gap-2 no-print" role="tablist" aria-label="Report topics">
        {REPORTS_META.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={selected === m.id}
            onClick={() => setSelected(m.id)}
            className={`px-3.5 h-10 rounded-[10px] border text-[13px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              selected === m.id
                ? 'bg-[#001840] border-[#001840] text-white'
                : 'bg-white border-[#E2E8F0] text-[#334155] hover:bg-[#EFF6FF]'
            }`}
          >
            {m.num}. {m.label}
          </button>
        ))}
      </div>

      {/* Report Sheet */}
      <Card className="p-5 sm:p-6 space-y-5 print-only-area">
        <div className="border-b border-[#E2E8F0] pb-4 flex flex-wrap justify-between gap-2">
          <div>
            <p className="text-[13px] font-semibold text-[#2563EB]">{data.shop?.name} · Topic {meta.num} of 11</p>
            <h2 className="text-[22px] font-bold text-[#172033]">{meta.label}</h2>
            <p className="text-[14px] text-[#64748B] mt-0.5">{meta.desc}</p>
          </div>
          <p className="text-[13px] text-[#64748B] tabular-nums">
            {formatDate(from)} – {formatDate(to)}
          </p>
        </div>

        {/* 1. Day Book */}
        {selected === 'r1_daybook' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[#64748B]">
                  <th className="py-2 text-left">Date</th>
                  <th className="py-2 text-left">Entry</th>
                  <th className="py-2 text-right">Cash +/-</th>
                  <th className="py-2 text-right">UPI +/-</th>
                  <th className="py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rep.dayBook.length === 0 ? (
                  <tr><td colSpan={5} className="py-6 text-center text-[#64748B]">No entries in this date range.</td></tr>
                ) : rep.dayBook.map((row, i) => (
                  <tr key={i}>
                    <td className="py-2.5 pr-3 whitespace-nowrap">{formatDate(row.date)}</td>
                    <td className="py-2.5 pr-3">{row.label}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.cashDelta !== 0 ? formatINR(row.cashDelta) : '—'}</td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">{row.upiDelta !== 0 ? formatINR(row.upiDelta) : '—'}</td>
                    <td className="py-2.5 pl-2 text-right font-mono font-semibold tabular-nums">{formatINR(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 2. Sales */}
        {selected === 'r2_sales' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">Total Sales</span><strong className="text-[20px] font-mono tabular-nums">{formatINR(rep.salesTotal)}</strong></div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">Cash on Bills</span><strong className="text-[18px] font-mono tabular-nums">{formatINR(rep.salesCash)}</strong></div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">UPI on Bills</span><strong className="text-[18px] font-mono tabular-nums">{formatINR(rep.salesUpi)}</strong></div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">Udhar Given</span><strong className="text-[18px] font-mono tabular-nums text-[#B45309]">{formatINR(rep.salesUdhar)}</strong></div>
            </div>
            <div>
              <h3 className="font-bold text-[16px] mb-2">By Item</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-[14px]">
                  <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Revenue</th></tr></thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {rep.byItem.length === 0 ? (
                      <tr><td colSpan={3} className="py-5 text-center text-[#64748B]">No items sold in this period.</td></tr>
                    ) : rep.byItem.map((it) => (
                      <tr key={`${it.name}-${it.unit}`}>
                        <td className="py-2.5">{it.name}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{formatNumber(it.qty)} {it.unit}</td>
                        <td className="py-2.5 text-right font-mono font-semibold tabular-nums">{formatINR(it.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div>
              <h3 className="font-bold text-[16px] mb-2">By Customer</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-[14px]">
                  <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Customer</th><th className="py-2 text-right">Bills</th><th className="py-2 text-right">Total Billed</th></tr></thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {rep.byCustomer.length === 0 ? (
                      <tr><td colSpan={3} className="py-5 text-center text-[#64748B]">No bills in this period.</td></tr>
                    ) : rep.byCustomer.map((c) => (
                      <tr key={c.customerId}>
                        <td className="py-2.5 font-semibold">{c.name}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums">{c.billCount}</td>
                        <td className="py-2.5 text-right font-mono font-semibold tabular-nums">{formatINR(c.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {rep.cancelledBills.length > 0 && (
              <p className="text-[13px] text-[#B91C1C]">
                {rep.cancelledBills.length} cancelled bill(s) excluded from totals above.
              </p>
            )}
          </div>
        )}

        {/* 3. Collections */}
        {selected === 'r3_collections' && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0]">
              <p className="text-[13px] text-[#166534]">Cash Collected</p>
              <p className="text-[24px] font-mono font-bold tabular-nums text-[#14532D] mt-1">{formatINR(rep.collectedCash)}</p>
            </div>
            <div className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE]">
              <p className="text-[13px] text-[#1E40AF]">UPI Collected</p>
              <p className="text-[24px] font-mono font-bold tabular-nums text-[#1E3A8A] mt-1">{formatINR(rep.collectedUpi)}</p>
            </div>
            <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A]">
              <p className="text-[13px] text-[#92400E]">Udhar Given (Not Yet Collected)</p>
              <p className="text-[24px] font-mono font-bold tabular-nums text-[#78350F] mt-1">{formatINR(rep.salesUdhar)}</p>
            </div>
          </div>
        )}

        {/* 4. Customer Dues */}
        {selected === 'r4_customer_dues' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Customer</th><th className="py-2 text-left">Oldest Unpaid Bill</th><th className="py-2 text-right">Amount Due</th></tr></thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rep.customerDues.length === 0 ? <tr><td colSpan={3} className="py-6 text-center text-[#64748B]">All customers are settled.</td></tr> : rep.customerDues.map((d) => (
                  <tr key={d.customer.id}>
                    <td className="py-2.5 font-semibold">{d.customer.name} {d.customer.phone && <span className="text-[#64748B] font-normal">({d.customer.phone})</span>}</td>
                    <td className="py-2.5 text-[#64748B]">{d.oldestUnpaidDate ? formatDate(d.oldestUnpaidDate) : '—'}</td>
                    <td className="py-2.5 text-right font-mono font-bold text-[#B45309] tabular-nums">{formatINR(d.balance)}</td>
                  </tr>
                ))}
              </tbody>
              {rep.customerDues.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-[#E2E8F0] bg-[#F8FAFC] font-bold">
                    <td className="py-2.5 px-2" colSpan={2}>Total Receivable ({rep.customerDues.length} customers)</td>
                    <td className="py-2.5 text-right font-mono text-[#B45309] tabular-nums">{formatINR(totalCustomerDue)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* 5. Supplier Dues */}
        {selected === 'r5_supplier_dues' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Supplier</th><th className="py-2 text-left">Last Payment</th><th className="py-2 text-right">Amount Payable</th></tr></thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rep.supplierDues.length === 0 ? <tr><td colSpan={3} className="py-6 text-center text-[#64748B]">No supplier dues pending.</td></tr> : rep.supplierDues.map((d) => (
                  <tr key={d.supplier.id}>
                    <td className="py-2.5 font-semibold">{d.supplier.name}</td>
                    <td className="py-2.5 text-[#64748B]">{d.lastPaymentDate ? formatDate(d.lastPaymentDate) : '—'}</td>
                    <td className="py-2.5 text-right font-mono font-bold text-[#B91C1C] tabular-nums">{formatINR(d.balance)}</td>
                  </tr>
                ))}
              </tbody>
              {rep.supplierDues.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-[#E2E8F0] bg-[#F8FAFC] font-bold">
                    <td className="py-2.5 px-2" colSpan={2}>Total Payable ({rep.supplierDues.length} suppliers)</td>
                    <td className="py-2.5 text-right font-mono text-[#B91C1C] tabular-nums">{formatINR(totalSupplierDue)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        )}

        {/* 6. Stock Valuation */}
        {selected === 'r6_stock' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">Total Value at Cost</span><strong className="text-[20px] font-mono tabular-nums">{formatINR(rep.stockValueCost)}</strong></div>
              <div className="p-3.5 rounded-xl bg-[#F0FDF4]"><span className="text-[12px] text-[#166534] block">Total Value at Selling Price</span><strong className="text-[20px] font-mono tabular-nums text-[#15803D]">{formatINR(rep.stockValueSell)}</strong></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Product</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Cost Value</th><th className="py-2 text-right">Sell Value</th></tr></thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {data.items.filter((i) => i.active).map((i) => (
                    <tr key={i.id}>
                      <td className="py-2.5 font-semibold">{i.name}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{formatNumber(i.qty)} {i.unit}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{formatINR(Math.max(0, i.qty) * i.costPrice)}</td>
                      <td className="py-2.5 text-right font-mono font-semibold tabular-nums">{formatINR(Math.max(0, i.qty) * i.sellPrice)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 7. Stock Movement */}
        {selected === 'r7_stock_movement' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Product</th><th className="py-2 text-right">Opening</th><th className="py-2 text-right">In (+)</th><th className="py-2 text-right">Out (-)</th><th className="py-2 text-right">Closing</th></tr></thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rep.stockMovementSummary.map((r) => (
                  <tr key={r.item.id}>
                    <td className="py-2.5 font-semibold">{r.item.name} ({r.item.unit})</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{formatNumber(r.opening)}</td>
                    <td className="py-2.5 text-right font-mono text-[#15803D] tabular-nums">+{formatNumber(r.inQty)}</td>
                    <td className="py-2.5 text-right font-mono text-[#B91C1C] tabular-nums">-{formatNumber(r.outQty)}</td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums">{formatNumber(r.closing)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 8. Purchases */}
        {selected === 'r8_purchases' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Supplier</th><th className="py-2 text-right">Purchases</th><th className="py-2 text-right">Total</th><th className="py-2 text-right">Paid</th></tr></thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rep.bySupplier.length === 0 ? <tr><td colSpan={4} className="py-6 text-center text-[#64748B]">No purchases in this period.</td></tr> : rep.bySupplier.map((s) => (
                  <tr key={s.supplierId}>
                    <td className="py-2.5 font-semibold">{s.name}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{s.count}</td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums">{formatINR(s.total)}</td>
                    <td className="py-2.5 text-right font-mono text-[#15803D] tabular-nums">{formatINR(s.paid)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 9. Rental Income */}
        {selected === 'r9_rental' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Machine</th><th className="py-2 text-right">Hours</th><th className="py-2 text-right">Utilisation</th><th className="py-2 text-right">Income</th><th className="py-2 text-right">Expenses</th></tr></thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rep.byMachine.map((m) => (
                  <tr key={m.machineId}>
                    <td className="py-2.5 font-semibold">{m.name}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{formatNumber(m.hours, 2)}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{m.utilisationPct}%</td>
                    <td className="py-2.5 text-right font-mono font-bold text-[#15803D] tabular-nums">{formatINR(m.income)}</td>
                    <td className="py-2.5 text-right font-mono text-[#B91C1C] tabular-nums">{formatINR(m.expenses)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 10. Expenses */}
        {selected === 'r10_expenses' && (
          <div className="overflow-x-auto">
            <table className="w-full text-[14px]">
              <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Category</th><th className="py-2 text-right">Entries</th><th className="py-2 text-right">Amount</th></tr></thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {rep.byExpenseType.length === 0 ? <tr><td colSpan={3} className="py-6 text-center text-[#64748B]">No expenses in this period.</td></tr> : rep.byExpenseType.map((e) => (
                  <tr key={e.typeId}>
                    <td className="py-2.5 font-semibold">{e.name}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{e.count}</td>
                    <td className="py-2.5 text-right font-mono font-bold tabular-nums">{formatINR(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 11. Profit */}
        {selected === 'r11_profit' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">Sales</span><strong className="text-[19px] font-mono tabular-nums">{formatINR(rep.salesTotal)}</strong></div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">Item Cost</span><strong className="text-[19px] font-mono tabular-nums">{formatINR(rep.cogsTotal)}</strong></div>
              <div className="p-3.5 rounded-xl bg-[#F8FAFC]"><span className="text-[12px] text-[#64748B] block">Expenses</span><strong className="text-[19px] font-mono tabular-nums">{formatINR(rep.expensesTotal)}</strong></div>
              <div className="p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0]"><span className="text-[12px] text-[#166534] block">Est. Profit</span><strong className="text-[20px] font-mono tabular-nums text-[#15803D]">{formatINR(rep.estimatedProfit)}</strong></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[14px]">
                <thead><tr className="border-b border-[#E2E8F0] text-[#64748B]"><th className="py-2 text-left">Month</th><th className="py-2 text-right">Sales</th><th className="py-2 text-right">Cost</th><th className="py-2 text-right">Expenses</th><th className="py-2 text-right">Est. Profit</th></tr></thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {rep.monthlyProfit.map((m) => (
                    <tr key={m.month}>
                      <td className="py-2.5 font-semibold">{m.month}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{formatINR(m.sales)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{formatINR(m.cost)}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{formatINR(m.expenses)}</td>
                      <td className="py-2.5 text-right font-mono font-bold tabular-nums">{formatINR(m.profit)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};
