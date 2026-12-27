import React, { useMemo, useState } from 'react';
import { Plus, Search, ShoppingCart } from 'lucide-react';
import type { PaymentMode } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { formatDate, formatINR, formatNumber, todayYmd } from '../lib/format';
import { computePurchasePaymentStatuses, roundMoney } from '../lib/shopLogic';
import { Button, Card, EmptyState, Field, inputClass, Modal, PageHeader, StatusText, textareaClass, useBusyAction } from './ui';

export const PurchasesView: React.FC<{ openNewTrigger?: number }> = ({ openNewTrigger }) => {
  const { data, language, createPurchase } = useShop();
  const dict = getDict(language);
  const [showForm, setShowForm] = useState(Boolean(openNewTrigger));
  const [search, setSearch] = useState('');

  const activeSuppliers = data.suppliers.filter((s) => s.active);
  const activeItems = data.items.filter((i) => i.active);

  const [supplierId, setSupplierId] = useState(activeSuppliers[0]?.id || '');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [itemId, setItemId] = useState(activeItems[0]?.id || '');
  const [qty, setQty] = useState('');
  const [costPerUnit, setCostPerUnit] = useState('');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [paidNow, setPaidNow] = useState('');
  const [paidMode, setPaidMode] = useState<PaymentMode>('cash');
  const [date, setDate] = useState(todayYmd());
  const [notes, setNotes] = useState('');
  const [formErr, setFormErr] = useState('');
  const { isBusy, run } = useBusyAction();

  const selectedItem = activeItems.find((i) => i.id === itemId);
  const computedTotal = roundMoney(Number(qty || 0) * Number(costPerUnit || 0) + Number(additionalCharges || 0));
  const balanceToSupplier = roundMoney(Math.max(0, computedTotal - Number(paidNow || 0)));

  const handleOpenNew = () => {
    setSupplierId(activeSuppliers[0]?.id || '');
    setItemId(activeItems[0]?.id || '');
    setCostPerUnit(activeItems[0] ? String(activeItems[0].costPrice) : '');
    setInvoiceRef('');
    setQty('');
    setAdditionalCharges('0');
    setPaidNow('');
    setPaidMode('cash');
    setDate(todayYmd());
    setNotes('');
    setFormErr('');
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await run('save-purchase', () => {
      const res = createPurchase({
        supplierId,
        invoiceRef,
        itemId,
        qty: Number(qty),
        costPerUnit: Number(costPerUnit),
        additionalCharges: Number(additionalCharges || 0),
        paidNow: Number(paidNow || 0),
        paidMode,
        date,
        notes,
      });
      if (!res.ok) {
        setFormErr(res.error || 'Could not save purchase.');
        return;
      }
      setShowForm(false);
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.purchases.filter((p) => {
      if (!q) return true;
      return (
        p.supplierName.toLowerCase().includes(q) ||
        p.itemName.toLowerCase().includes(q) ||
        (p.invoiceRef || '').toLowerCase().includes(q)
      );
    });
  }, [data.purchases, search]);

  const paymentStatuses = useMemo(
    () => computePurchasePaymentStatuses(data.purchases, data.supplierLedger),
    [data.purchases, data.supplierLedger]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={dict.nav.purchases}
        subtitle="Record stock bought from suppliers. Stock quantity, item cost rate, and supplier payable update together."
        action={
          <Button onClick={handleOpenNew}>
            <Plus className="w-5 h-5" />
            New Purchase
          </Button>
        }
      />

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input className={`${inputClass} pl-10`} placeholder="Search supplier, item, or ref no..." value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="w-6 h-6" />}
          title="No purchases recorded yet"
          description="Record stock you buy from suppliers to keep inventory and supplier dues accurate."
          action={<Button onClick={handleOpenNew}>Record First Purchase</Button>}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => {
            const st = paymentStatuses.get(p.id) || {
              paidAtPurchase: roundMoney(p.paidNow),
              settledLater: 0,
              totalPaid: roundMoney(p.paidNow),
              remainingDue: roundMoney(Math.max(0, p.total - p.paidNow)),
            };
            const settled = st.remainingDue <= 0.01;
            const statusLabel = settled
              ? st.settledLater > 0
                ? 'Paid in full (settled later)'
                : `Paid in full (${p.paidMode.toUpperCase()})`
              : `Paid ${formatINR(st.totalPaid, false)} · Due ${formatINR(st.remainingDue, false)}`;
            return (
              <Card key={p.id} className="cv-auto p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-[16px] font-bold text-[#172033]">{p.itemName}</h3>
                    <span className="text-[14px] text-[#64748B]">· {p.supplierName}</span>
                    {p.invoiceRef && <span className="text-[13px] font-mono text-[#64748B]">Ref: {p.invoiceRef}</span>}
                  </div>
                  <p className="text-[13px] text-[#64748B] mt-1 tabular-nums">
                    {formatDate(p.date)} · {formatNumber(p.qty)} {p.unit} × {formatINR(p.costPerUnit)}/{p.unit}
                    {p.additionalCharges > 0 ? ` + ${formatINR(p.additionalCharges)} transport/extra` : ''}
                    {st.settledLater > 0 ? ` · Paid ${formatINR(st.paidAtPurchase, false)} at purchase + ${formatINR(st.settledLater, false)} later` : ''}
                  </p>
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="text-[19px] font-mono font-bold text-[#172033] tabular-nums">{formatINR(p.total)}</p>
                  <StatusText tone={settled ? 'success' : 'warning'} label={statusLabel} />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={showForm} title="Record Purchase" subtitle="Adds stock and updates the item cost price" onClose={() => setShowForm(false)}>
        {activeSuppliers.length === 0 || activeItems.length === 0 ? (
          <p className="text-[15px] text-[#B45309] py-2">
            Please add at least one supplier and one product before recording a purchase.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Supplier" required htmlFor="pur-sup">
                <select id="pur-sup" className={inputClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
                  {activeSuppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="Supplier Bill Ref (optional)" htmlFor="pur-ref">
                <input id="pur-ref" className={inputClass} value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} placeholder="INV-442" />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Product" required htmlFor="pur-item">
                <select
                  id="pur-item"
                  className={inputClass}
                  value={itemId}
                  onChange={(e) => {
                    setItemId(e.target.value);
                    const found = activeItems.find((i) => i.id === e.target.value);
                    if (found) setCostPerUnit(String(found.costPrice));
                  }}
                >
                  {activeItems.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                </select>
              </Field>
              <Field label="Date" required htmlFor="pur-date">
                <input id="pur-date" type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <Field label={`Qty (${selectedItem?.unit || ''})`} required htmlFor="pur-qty">
                <input id="pur-qty" type="number" step="any" min="0.01" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={qty} onChange={(e) => setQty(e.target.value)} />
              </Field>
              <Field label="Cost / Unit (₹)" required htmlFor="pur-cost">
                <input id="pur-cost" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={costPerUnit} onChange={(e) => setCostPerUnit(e.target.value)} />
              </Field>
              <Field label="Extra (₹)" htmlFor="pur-extra">
                <input id="pur-extra" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={additionalCharges} onChange={(e) => setAdditionalCharges(e.target.value)} />
              </Field>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Paid Now (₹)" htmlFor="pur-paid">
                <input id="pur-paid" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={paidNow} onChange={(e) => setPaidNow(e.target.value)} placeholder="0" />
              </Field>
              <Field label="Payment Mode" htmlFor="pur-mode">
                <select id="pur-mode" className={inputClass} value={paidMode} onChange={(e) => setPaidMode(e.target.value as PaymentMode)}>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                </select>
              </Field>
            </div>

            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-between text-[14px]">
              <div>
                <span className="text-[#64748B] block">Total Purchase</span>
                <span className="text-[20px] font-mono font-bold text-[#172033] tabular-nums">{formatINR(computedTotal)}</span>
              </div>
              <div className="text-right">
                <span className="text-[#64748B] block">Still Owed</span>
                <span className="text-[18px] font-mono font-bold text-[#B45309] tabular-nums">{formatINR(balanceToSupplier)}</span>
              </div>
            </div>

            <Field label="Notes" htmlFor="pur-notes">
              <textarea id="pur-notes" className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            {formErr && <p className="text-[14px] text-[#B91C1C] font-medium">{formErr}</p>}
            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
              <Button variant="secondary" className="flex-1" disabled={isBusy('save-purchase')} onClick={() => setShowForm(false)}>Cancel</Button>
              <Button type="submit" size="lg" className="flex-1" loading={isBusy('save-purchase')} loadingText="Saving purchase...">Save Purchase</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
