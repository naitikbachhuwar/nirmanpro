import React, { useMemo, useState } from 'react';
import { Ban, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { WALK_IN_ID, type Bill, type BillLine } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { calculateBillTotals, computeBillPaymentStatuses, validatePaymentSplit } from '../lib/shopLogic';
import { formatDate, formatINR, formatNumber, todayYmd } from '../lib/format';
import { InvoicePreviewModal, InvoiceSheet } from './InvoicePreview';
import { Button, Card, EmptyState, Field, inputClass, MicroGuide, Modal, PageHeader, StatusText, textareaClass, useBusyAction } from './ui';

type DraftBillLine = BillLine & {
  qtyInput: string;
  rateInput: string;
};

export const SalesView: React.FC<{ startNew?: boolean }> = ({ startNew }) => {
  const { data, language, createSaleBill, cancelBill } = useShop();
  const dict = getDict(language);
  const [mode, setMode] = useState<'list' | 'new'>(startNew ? 'new' : 'list');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'cancelled'>('all');
  const [previewBill, setPreviewBill] = useState<Bill | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Bill | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelErr, setCancelErr] = useState('');
  const { isBusy, run } = useBusyAction();

  const billStatuses = useMemo(
    () => computeBillPaymentStatuses(data.bills, data.customerLedger),
    [data.bills, data.customerLedger]
  );

  // New Sale state
  const [customerId, setCustomerId] = useState(WALK_IN_ID);
  const [billDate, setBillDate] = useState(todayYmd());
  const [selectedItemId, setSelectedItemId] = useState('');
  const [lines, setLines] = useState<DraftBillLine[]>([]);
  const [discount, setDiscount] = useState('');
  const [cash, setCash] = useState('');
  const [upi, setUpi] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const activeItems = data.items.filter((i) => i.active);
  const activeCustomers = data.customers.filter((c) => c.active && !c.mergedInto);

  const numericLines: BillLine[] = useMemo(
    () =>
      lines.map(({ qtyInput, rateInput, ...rest }) => ({
        ...rest,
        qty: qtyInput.trim() === '' ? 0 : Number(qtyInput),
        rate: rateInput.trim() === '' ? 0 : Number(rateInput),
      })),
    [lines]
  );

  const totals = useMemo(() => calculateBillTotals(numericLines, Number(discount || 0)), [numericLines, discount]);
  const cashNum = Number(cash || 0);
  const upiNum = Number(upi || 0);
  const udharPreview = Math.max(0, totals.total - cashNum - upiNum);

  const draftBill: Bill = useMemo(
    () => ({
      id: 'preview',
      no: data.billBlock && data.billBlock.usedUpTo < data.billBlock.to ? String(data.billBlock.usedUpTo + 1) : 'NEW',
      type: 'sale',
      customerId,
      customerName: customerId === WALK_IN_ID ? 'Walk-in Customer' : activeCustomers.find((c) => c.id === customerId)?.name || 'Customer',
      customerPhone: customerId === WALK_IN_ID ? '' : activeCustomers.find((c) => c.id === customerId)?.phone || '',
      date: billDate,
      lines: totals.lines,
      subtotal: totals.subtotal,
      discount: totals.discount,
      total: totals.total,
      cash: cashNum,
      upi: upiNum,
      udhar: udharPreview,
      notes,
      status: 'active',
      createdBy: '',
      createdAt: '',
      clientTime: '',
      deviceId: '',
    }),
    [data.billBlock, customerId, activeCustomers, billDate, totals, cashNum, upiNum, udharPreview, notes]
  );

  const addItemLine = (itemId: string) => {
    const it = activeItems.find((i) => i.id === itemId);
    if (!it) return;
    setLines((prev) => [
      ...prev,
      {
        itemId: it.id,
        name: it.name,
        unit: it.unit,
        qty: 1,
        rate: it.sellPrice,
        cost: it.costPrice,
        amount: it.sellPrice,
        qtyInput: '1',
        rateInput: String(it.sellPrice),
      },
    ]);
    setSelectedItemId('');
    setFormError('');
  };

  const updateLine = (idx: number, patch: Partial<DraftBillLine>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const removeLine = (idx: number) => {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const fillFullCash = () => {
    setCash(String(totals.total));
    setUpi('0');
  };
  const fillFullUpi = () => {
    setCash('0');
    setUpi(String(totals.total));
  };

  const handleSaveBill = async (e: React.FormEvent) => {
    e.preventDefault();
    const split = validatePaymentSplit({ total: totals.total, cash: cashNum, upi: upiNum, customerId });
    if (!split.ok) {
      setFormError(split.error);
      return;
    }
    await run('save-bill', () => {
      const res = createSaleBill({
        customerId,
        date: billDate,
        lines: totals.lines,
        discount: totals.discount,
        cash: cashNum,
        upi: upiNum,
        notes,
      });
      if (!res.ok) {
        setFormError(res.error);
        return;
      }
      // Reset builder & open invoice preview
      setLines([]);
      setDiscount('');
      setCash('');
      setUpi('');
      setNotes('');
      setCustomerId(WALK_IN_ID);
      setFormError('');
      setMode('list');
      setPreviewBill(res.bill);
    });
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 2) {
      setCancelErr('Enter a short reason for cancelling.');
      return;
    }
    await run('cancel-bill', () => {
      const res = cancelBill(cancelTarget.id, cancelReason);
      if (!res.ok) {
        setCancelErr(res.error || 'Could not cancel bill.');
        return;
      }
      setCancelTarget(null);
      setCancelReason('');
      setCancelErr('');
    });
  };

  const filteredBills = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.bills.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (!q) return true;
      return b.no.toLowerCase().includes(q) || b.customerName.toLowerCase().includes(q);
    });
  }, [data.bills, search, statusFilter]);

  if (mode === 'new') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="New Sale Bill"
          subtitle="Live invoice preview updates as you add items."
          action={
            <Button variant="secondary" onClick={() => setMode('list')}>
              Back to Bills
            </Button>
          }
        />

        <MicroGuide storageKey="sales" title="How to make a bill quickly" steps={dict.guides.sales} />

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <form onSubmit={handleSaveBill} className="xl:col-span-7 space-y-5">
            <Card className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Customer" required htmlFor="bill-cust" hint={dict.common.udharHint}>
                  <select id="bill-cust" className={inputClass} value={customerId} onChange={(e) => { setCustomerId(e.target.value); setFormError(''); }}>
                    <option value={WALK_IN_ID}>{dict.common.walkIn}</option>
                    {activeCustomers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.phone ? `(${c.phone})` : ''}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Bill Date" required htmlFor="bill-date">
                  <input id="bill-date" type="date" className={inputClass} value={billDate} onChange={(e) => setBillDate(e.target.value)} />
                </Field>
              </div>
            </Card>

            <Card className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3">
                <div className="flex-1">
                  <Field label="Add Product" htmlFor="bill-item-pick">
                    <select
                      id="bill-item-pick"
                      className={inputClass}
                      value={selectedItemId}
                      onChange={(e) => addItemLine(e.target.value)}
                    >
                      <option value="">Choose an item to add...</option>
                      {activeItems.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} — {formatINR(it.sellPrice, false)}/{it.unit} ({formatNumber(it.qty)} in stock)
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Button
                  variant="secondary"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { name: '', unit: 'piece', qty: 1, rate: 0, cost: 0, amount: 0, qtyInput: '1', rateInput: '' },
                    ])
                  }
                >
                  <Plus className="w-4 h-4" />
                  Custom Line
                </Button>
              </div>

              {lines.length === 0 ? (
                <p className="text-[14px] text-[#64748B] py-4 text-center border border-dashed border-[#CBD5E1] rounded-xl">
                  Select a product above to add it to this bill.
                </p>
              ) : (
                <div className="space-y-3">
                  {lines.map((line, idx) => (
                    <div key={idx} className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          className={`${inputClass} h-10 text-[15px] font-semibold`}
                          value={line.name}
                          aria-label={`Item name for line ${idx + 1}`}
                          placeholder="Item name"
                          onChange={(e) => updateLine(idx, { name: e.target.value })}
                        />
                        <button
                          type="button"
                          onClick={() => removeLine(idx)}
                          aria-label={`Remove ${line.name || 'line'}`}
                          className="w-10 h-10 rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5">
                        <div className="min-w-0 sm:col-span-3">
                          <label htmlFor={`bill-line-qty-${idx}`} className="text-[12px] text-[#64748B] font-medium block mb-1 truncate">Qty ({line.unit})</label>
                          <input
                            id={`bill-line-qty-${idx}`}
                            type="number"
                            step="any"
                            min="0.01"
                            inputMode="decimal"
                            className={`${inputClass} h-10 font-mono tabular-nums`}
                            value={line.qtyInput}
                            placeholder="1"
                            onChange={(e) => updateLine(idx, { qtyInput: e.target.value })}
                          />
                        </div>
                        <div className="min-w-0 sm:col-span-4">
                          <label htmlFor={`bill-line-rate-${idx}`} className="text-[12px] text-[#64748B] font-medium block mb-1 truncate">Rate (₹)</label>
                          <input
                            id={`bill-line-rate-${idx}`}
                            type="number"
                            step="any"
                            min="0"
                            inputMode="decimal"
                            className={`${inputClass} h-10 font-mono tabular-nums`}
                            value={line.rateInput}
                            placeholder="0"
                            onChange={(e) => updateLine(idx, { rateInput: e.target.value })}
                          />
                        </div>
                        <div className="col-span-2 sm:col-span-5 min-w-0">
                          <label className="text-[12px] text-[#64748B] font-medium block mb-1">Amount</label>
                          <div className="min-h-10 py-1.5 rounded-[10px] bg-white border border-[#E2E8F0] px-3 flex items-center justify-end font-mono font-bold tabular-nums text-[15px] text-[#172033] leading-tight text-right break-words overflow-hidden">
                            {formatINR(numericLines[idx].qty * numericLines[idx].rate, false)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[16px] font-bold text-[#172033]">Totals &amp; Payment Split</h3>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={fillFullCash}>Full Cash</Button>
                  <Button variant="secondary" size="sm" onClick={fillFullUpi}>Full UPI</Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Field label="Discount (₹)" htmlFor="bill-disc">
                  <input id="bill-disc" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" />
                </Field>
                <Field label="Cash Received (₹)" htmlFor="bill-cash">
                  <input id="bill-cash" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0" />
                </Field>
                <Field label="UPI Received (₹)" htmlFor="bill-upi">
                  <input id="bill-upi" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="0" />
                </Field>
              </div>

              <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="min-w-0">
                  <span className="text-[13px] text-[#64748B] block">Grand Total</span>
                  <span className="block text-[18px] lg:text-[20px] font-mono font-bold text-[#172033] tabular-nums leading-tight break-words">
                    {formatINR(totals.total)}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[13px] text-[#64748B] block">Paid Now</span>
                  <span className="block text-[18px] lg:text-[19px] font-mono font-semibold text-[#15803D] tabular-nums leading-tight break-words">
                    {formatINR(cashNum + upiNum)}
                  </span>
                </div>
                <div className="min-w-0">
                  <span className="text-[13px] text-[#64748B] block">Udhar (Auto)</span>
                  <span className={`block text-[18px] lg:text-[19px] font-mono font-bold tabular-nums leading-tight break-words ${udharPreview > 0 ? 'text-[#B45309]' : 'text-[#64748B]'}`}>
                    {formatINR(udharPreview)}
                  </span>
                </div>
              </div>

              <Field label="Bill Note (optional)" htmlFor="bill-notes">
                <textarea id="bill-notes" className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Site delivery instructions, vehicle number..." />
              </Field>

              {formError && <p className="text-[14px] text-[#B91C1C] font-semibold" role="alert">{formError}</p>}

              <Button
                type="submit"
                size="lg"
                loading={isBusy('save-bill')}
                loadingText="Saving bill..."
                className="w-full h-auto min-h-14 py-3 whitespace-normal text-center leading-snug tabular-nums"
              >
                Save Bill ({formatINR(totals.total)})
              </Button>
            </Card>
          </form>

          {/* Live Bill Preview */}
          <div className="xl:col-span-5">
            <p className="text-[13px] font-semibold text-[#64748B] mb-2">Live Print Preview</p>
            {data.shop && <InvoiceSheet shop={data.shop} bill={draftBill} format="a4" />}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={dict.nav.sales}
        subtitle="Create bills, print A4 or 80mm thermal receipts, share on WhatsApp, or cancel with a reason."
        action={
          <Button onClick={() => setMode('new')}>
            <Plus className="w-5 h-5" />
            New Sale
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className={`${inputClass} pl-10`} placeholder="Search by bill number or customer..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px]">
          {(['all', 'active', 'cancelled'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 h-9 rounded-lg text-[13px] font-semibold capitalize cursor-pointer ${
                statusFilter === st ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filteredBills.length === 0 ? (
        <EmptyState
          icon={<Plus className="w-6 h-6" />}
          title="No bills found"
          description="Create your first sale bill with cash, UPI, or udhar split payment."
          action={<Button onClick={() => setMode('new')}>Create First Bill</Button>}
        />
      ) : (
        <div className="space-y-3">
          {filteredBills.map((bill) => {
            const st = billStatuses.get(bill.id) || {
              paidAtSale: bill.cash + bill.upi,
              settledLater: 0,
              totalPaid: bill.cash + bill.upi,
              remainingUdhar: bill.udhar,
            };
            const isSettledLater = bill.status === 'active' && bill.udhar > 0.009 && st.remainingUdhar <= 0.009;
            const isPartialLater = bill.status === 'active' && st.settledLater > 0.009 && st.remainingUdhar > 0.009;
            return (
            <Card key={bill.id} className="cv-auto p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-[#93C5FD] transition-colors">
              <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setPreviewBill(bill)}>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="font-mono font-bold text-[16px] text-[#172033]">#{bill.no}</span>
                  <span className="text-[16px] font-semibold text-[#172033]">{bill.customerName}</span>
                  <StatusText
                    tone={bill.status === 'cancelled' ? 'danger' : st.remainingUdhar > 0.009 ? 'warning' : 'success'}
                    label={
                      bill.status === 'cancelled'
                        ? 'Cancelled'
                        : isSettledLater
                          ? 'Paid (udhar settled later)'
                          : isPartialLater
                            ? `Due ${formatINR(st.remainingUdhar, false)}`
                            : st.remainingUdhar > 0.009
                              ? 'Udhar due'
                              : 'Paid'
                    }
                  />
                </div>
                <p className="text-[13px] text-[#64748B] mt-1 tabular-nums">
                  {formatDate(bill.date)} · {bill.type === 'rent' ? 'Machine Rental' : 'Sale'} · Cash {formatINR(bill.cash, false)} · UPI {formatINR(bill.upi, false)}
                  {st.settledLater > 0.009
                    ? ` · Paid later ${formatINR(st.settledLater, false)} · Due left ${formatINR(st.remainingUdhar, false)}`
                    : ` · Udhar ${formatINR(bill.udhar, false)}`}
                </p>
                {bill.status === 'cancelled' && bill.cancelReason && (
                  <p className="text-[13px] text-[#B91C1C] mt-1">Cancel reason: {bill.cancelReason}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
                <span className={`font-mono font-bold text-[18px] tabular-nums break-words ${bill.status === 'cancelled' ? 'line-through text-[#94A3B8]' : 'text-[#172033]'}`}>
                  {formatINR(bill.total)}
                </span>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => setPreviewBill(bill)}>
                    <Eye className="w-4 h-4" />
                    View / Print
                  </Button>
                  {bill.status === 'active' && (
                    <Button variant="ghost" size="sm" className="text-[#B91C1C] hover:bg-[#FEF2F2]" onClick={() => { setCancelTarget(bill); setCancelReason(''); setCancelErr(''); }}>
                      <Ban className="w-4 h-4" />
                      Cancel
                    </Button>
                  )}
                </div>
              </div>
            </Card>
            );
          })}
        </div>
      )}

      {data.shop && (
        <InvoicePreviewModal
          shop={data.shop}
          bill={previewBill}
          paymentStatus={previewBill ? billStatuses.get(previewBill.id) : undefined}
          onClose={() => setPreviewBill(null)}
        />
      )}

      <Modal
        open={Boolean(cancelTarget)}
        title={`Cancel Bill #${cancelTarget?.no || ''}?`}
        subtitle="Stock returns to inventory and any udhar is reversed. The bill stays in History marked cancelled."
        onClose={() => setCancelTarget(null)}
      >
        <form onSubmit={handleConfirmCancel} className="space-y-4">
          <Field label="Reason for cancelling" required htmlFor="cancel-reason">
            <input id="cancel-reason" className={inputClass} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="e.g., Wrong quantity entered" />
          </Field>
          {cancelErr && <p className="text-[14px] text-[#B91C1C] font-medium">{cancelErr}</p>}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button variant="secondary" className="flex-1" disabled={isBusy('cancel-bill')} onClick={() => setCancelTarget(null)}>Keep Bill</Button>
            <Button type="submit" variant="danger" className="flex-1" loading={isBusy('cancel-bill')} loadingText="Cancelling...">Confirm Cancel</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
