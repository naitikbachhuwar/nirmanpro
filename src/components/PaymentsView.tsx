import React, { useMemo, useState } from 'react';
import { CreditCard, Plus, Receipt, RotateCcw } from 'lucide-react';
import type { LedgerEntry, PaymentMode } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { formatDate, formatINR, todayYmd } from '../lib/format';
import { getPaymentReversalStatus, validatePartyPaymentAmount } from '../lib/shopLogic';
import { PaymentReceiptModal } from './ReceiptPreview';
import { Button, Card, EmptyState, Field, inputClass, Modal, PageHeader, StatusText, useBusyAction } from './ui';

export const PaymentsView: React.FC<{ openNewTrigger?: number }> = ({ openNewTrigger }) => {
  const { data, language, currentMemberRole, recordPayment, reversePayment } = useShop();
  const dict = getDict(language);
  const isStaff = currentMemberRole === 'staff';
  const isReadOnly = currentMemberRole === 'accountant';
  const [tab, setTab] = useState<'all' | 'received' | 'paid'>(isStaff ? 'received' : 'all');
  const effectiveTab = isStaff ? 'received' : tab;
  const [showModal, setShowModal] = useState(Boolean(openNewTrigger) && !isReadOnly);

  const [partyType, setPartyType] = useState<'customer' | 'supplier'>('customer');
  const [partyId, setPartyId] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PaymentMode>('cash');
  const [date, setDate] = useState(todayYmd());
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');

  const [revTarget, setRevTarget] = useState<LedgerEntry | null>(null);
  const [revPartyName, setRevPartyName] = useState('');
  const [revReason, setRevReason] = useState('');
  const [revErr, setRevErr] = useState('');
  const [receiptTarget, setReceiptTarget] = useState<{ entry: LedgerEntry; name: string; phone: string } | null>(null);
  const { isBusy, run } = useBusyAction();

  const partyOptions = partyType === 'customer'
    ? data.customers.filter((c) => c.active && !c.mergedInto)
    : data.suppliers.filter((s) => s.active);

  const selectedParty = partyOptions.find((p) => p.id === partyId) || null;
  const selectedBalance = selectedParty ? selectedParty.balance : 0;
  const payCheck = selectedParty && amount !== '' ? validatePartyPaymentAmount(Number(amount), selectedBalance) : null;
  const cannotPay = Boolean(selectedParty && selectedBalance <= 0.009);

  const custMap = useMemo(() => new Map(data.customers.map((c) => [c.id, c.name])), [data.customers]);
  const custPhoneMap = useMemo(() => new Map(data.customers.map((c) => [c.id, c.phone])), [data.customers]);
  const supMap = useMemo(() => new Map(data.suppliers.map((s) => [s.id, s.name])), [data.suppliers]);

  const rows = useMemo(() => {
    const received = data.customerLedger
      .filter((e) => e.kind === 'payment')
      .map((e) => ({
        entry: e,
        id: e.id,
        dir: 'received' as const,
        party: custMap.get(e.partyId) || 'Customer',
        amount: Math.abs(e.amount),
        mode: e.mode || 'cash',
        date: e.date,
        notes: e.notes,
        createdAt: e.createdAt,
        revStatus: getPaymentReversalStatus(e, data.customerLedger, currentMemberRole),
      }));
    const paid = data.supplierLedger
      .filter((e) => e.kind === 'payment')
      .map((e) => ({
        entry: e,
        id: e.id,
        dir: 'paid' as const,
        party: supMap.get(e.partyId) || 'Supplier',
        amount: Math.abs(e.amount),
        mode: e.mode || 'cash',
        date: e.date,
        notes: e.notes,
        createdAt: e.createdAt,
        revStatus: getPaymentReversalStatus(e, data.supplierLedger, currentMemberRole),
      }));
    const merged = (isStaff ? received : [...received, ...paid]).sort(
      (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)
    );
    if (effectiveTab === 'received') return merged.filter((m) => m.dir === 'received');
    if (effectiveTab === 'paid') return merged.filter((m) => m.dir === 'paid');
    return merged;
  }, [data.customerLedger, data.supplierLedger, custMap, supMap, currentMemberRole, isStaff, effectiveTab]);

  const handleOpen = () => {
    setPartyType('customer');
    const first = data.customers.find((c) => c.active && !c.mergedInto);
    setPartyId(first?.id || '');
    setAmount('');
    setMode('cash');
    setDate(todayYmd());
    setNotes('');
    setErr('');
    setShowModal(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await run('save-payment', () => {
      const effectivePartyType = isStaff ? 'customer' : partyType;
      const res = recordPayment({ partyType: effectivePartyType, partyId, amount: Number(amount), mode, date, notes });
      if (!res.ok) return setErr(res.error || 'Could not record payment.');
      setShowModal(false);
      if (effectivePartyType === 'customer' && res.entry) {
        const cust = data.customers.find((c) => c.id === partyId);
        setReceiptTarget({ entry: res.entry, name: cust?.name || 'Customer', phone: cust?.phone || '' });
      }
    });
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    await run('reverse-payment', () => {
      const res = reversePayment({
        partyType: revTarget.partyType,
        entryId: revTarget.id,
        reason: revReason,
      });
      if (!res.ok) return setRevErr(res.error || 'Could not reverse payment.');
      setRevTarget(null);
      setRevPartyName('');
      setRevReason('');
      setRevErr('');
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={isStaff ? 'Receiving Money' : dict.nav.payments}
        subtitle={
          isStaff
            ? 'Receive udhar and due money from customers.'
            : 'Money received from customers and money paid to suppliers.'
        }
        action={
          !isReadOnly ? (
            <Button onClick={handleOpen}>
              <Plus className="w-5 h-5" />
              {isStaff ? 'Receive Money' : 'Record Payment'}
            </Button>
          ) : undefined
        }
      />

      {!isStaff && (
        <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px] w-fit">
          {([
            { id: 'all', label: 'All Transactions' },
            { id: 'received', label: 'Money Received' },
            { id: 'paid', label: 'Money Paid' },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 h-9 rounded-lg text-[13px] font-semibold cursor-pointer ${
                effectiveTab === t.id ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="w-6 h-6" />}
          title={isStaff ? 'No customer payments received yet' : 'No payments recorded yet'}
          description={
            isStaff
              ? 'Record udhar payments received from customers.'
              : 'Record udhar payments received from customers or payouts made to suppliers.'
          }
          action={
            !isReadOnly ? (
              <Button onClick={handleOpen}>{isStaff ? 'Receive Money' : 'Record Payment'}</Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((r) => {
            const isRevOrig = r.revStatus.isReversed;
            const isRevEntry = r.revStatus.isReversalEntry;
            const canShowReceipt = r.dir === 'received' && !isRevOrig && !isRevEntry;
            return (
              <Card key={r.id} className="cv-auto p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className={`font-bold text-[16px] break-words ${isRevOrig ? 'line-through text-[#94A3B8]' : 'text-[#172033]'}`}>
                    {r.party}
                  </p>
                  <p className="text-[13px] text-[#64748B] break-words">
                    {formatDate(r.date)} · {r.mode.toUpperCase()} · {r.notes}
                  </p>
                  {(canShowReceipt || r.revStatus.canReverse) && (
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      {canShowReceipt && (
                        <button
                          type="button"
                          onClick={() =>
                            setReceiptTarget({
                              entry: r.entry,
                              name: r.party,
                              phone: custPhoneMap.get(r.entry.partyId) || '',
                            })
                          }
                          className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#DBEAFE] cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          Due Paid Receipt
                        </button>
                      )}
                      {r.revStatus.canReverse && (
                        <>
                          <button
                            type="button"
                            onClick={() => { setRevTarget(r.entry); setRevPartyName(r.party); setRevReason(''); setRevErr(''); }}
                            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-semibold hover:bg-[#FEE2E2] cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Reverse Payment
                          </button>
                          <span className="text-[12px] text-[#64748B]">{r.revStatus.windowLabel}</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className={`font-mono font-bold text-[18px] tabular-nums ${
                    isRevOrig ? 'line-through text-[#94A3B8]' : isRevEntry ? 'text-[#B45309]' : r.dir === 'received' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}>
                    {isRevEntry ? '↺ ' : r.dir === 'received' ? '+' : '-'}{formatINR(r.amount)}
                  </p>
                  <StatusText
                    tone={isRevOrig ? 'muted' : isRevEntry ? 'info' : r.dir === 'received' ? 'success' : 'info'}
                    label={isRevOrig ? 'Reversed' : isRevEntry ? 'Reversal entry' : r.dir === 'received' ? 'Received' : 'Paid Out'}
                  />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={showModal} title={isStaff ? 'Receive Money from Customer' : 'Record Payment'} onClose={() => { if (!isBusy('save-payment')) setShowModal(false); }}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {!isStaff && (
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-[10px]">
              <button
                type="button"
                onClick={() => {
                  setPartyType('customer');
                  setPartyId(data.customers.find((c) => c.active && !c.mergedInto)?.id || '');
                  setAmount('');
                  setErr('');
                }}
                className={`flex-1 h-10 rounded-lg text-[14px] font-semibold cursor-pointer ${partyType === 'customer' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B]'}`}
              >
                From Customer
              </button>
              <button
                type="button"
                onClick={() => {
                  setPartyType('supplier');
                  setPartyId(data.suppliers.find((s) => s.active)?.id || '');
                  setAmount('');
                  setErr('');
                }}
                className={`flex-1 h-10 rounded-lg text-[14px] font-semibold cursor-pointer ${partyType === 'supplier' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B]'}`}
              >
                To Supplier
              </button>
            </div>
          )}

          <Field label={partyType === 'customer' ? 'Customer' : 'Supplier'} required>
            <select className={inputClass} value={partyId} onChange={(e) => { setPartyId(e.target.value); setAmount(''); setErr(''); }}>
              <option value="">Select...</option>
              {partyOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Balance: {formatINR(p.balance, false)})
                </option>
              ))}
            </select>
          </Field>

          {selectedParty && (
            <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-medium text-[#64748B]">
                  {partyType === 'customer' ? 'Maximum you can collect' : 'Maximum you can pay'}
                </p>
                <p className={`text-[18px] font-mono font-bold tabular-nums ${selectedBalance > 0 ? 'text-[#B45309]' : selectedBalance < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                  {formatINR(selectedBalance)}
                </p>
              </div>
              {selectedBalance > 0.009 && (
                <Button variant="secondary" size="sm" onClick={() => { setAmount(String(selectedBalance)); setErr(''); }}>
                  Fill Full Balance
                </Button>
              )}
            </div>
          )}

          {cannotPay && (
            <p className="text-[13px] font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3">
              {selectedBalance < -0.009
                ? 'This account is overpaid. Reverse the extra payment entry first.'
                : 'No pending balance due. Extra payments cannot be recorded.'}
            </p>
          )}

          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)" required>
              <input
                type="number"
                step="any"
                min="0.01"
                max={selectedBalance > 0 ? selectedBalance : undefined}
                disabled={cannotPay}
                inputMode="decimal"
                className={`${inputClass} font-mono tabular-nums`}
                value={amount}
                onChange={(e) => { setAmount(e.target.value); setErr(''); }}
              />
            </Field>
            <Field label="Mode">
              <select className={inputClass} value={mode} onChange={(e) => setMode(e.target.value as PaymentMode)} disabled={cannotPay}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </select>
            </Field>
          </div>
          <Field label="Date" required>
            <input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} disabled={cannotPay} />
          </Field>
          <Field label="Notes">
            <input className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Receipt reference or note" disabled={cannotPay} />
          </Field>
          {(err || (payCheck && !payCheck.ok)) && (
            <p className="text-[14px] text-[#B91C1C] font-medium" role="alert">
              {err || payCheck?.error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" loading={isBusy('save-payment')} loadingText="Saving payment..." disabled={cannotPay || Boolean(payCheck && !payCheck.ok)}>
            Save Payment
          </Button>
        </form>
      </Modal>

      <Modal open={Boolean(revTarget)} title="Reverse Payment" subtitle="This restores the balance without deleting history." onClose={() => { if (!isBusy('reverse-payment')) setRevTarget(null); }}>
        {revTarget && (
          <form onSubmit={handleConfirmReverse} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[14px] text-[#7F1D1D]">
              Reversing <strong>{formatINR(Math.abs(revTarget.amount))}</strong> ({revTarget.mode?.toUpperCase() || 'PAY'}) recorded on {formatDate(revTarget.date)} will add it back to <strong>{revPartyName}</strong>&apos;s balance.
            </div>
            <Field label="Reason for reversal" required htmlFor="pay-rev-reason">
              <input
                id="pay-rev-reason"
                className={inputClass}
                value={revReason}
                onChange={(e) => { setRevReason(e.target.value); setRevErr(''); }}
                placeholder="e.g., Entered 100000 instead of 40000"
              />
            </Field>
            {revErr && <p className="text-[14px] text-[#B91C1C] font-medium" role="alert">{revErr}</p>}
            <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
              <Button variant="secondary" className="flex-1" disabled={isBusy('reverse-payment')} onClick={() => setRevTarget(null)}>Cancel</Button>
              <Button type="submit" variant="danger" size="lg" className="flex-1" loading={isBusy('reverse-payment')} loadingText="Reversing...">Confirm Reversal</Button>
            </div>
          </form>
        )}
      </Modal>

      {data.shop && receiptTarget && (
        <PaymentReceiptModal
          shop={data.shop}
          customerName={receiptTarget.name}
          customerPhone={receiptTarget.phone}
          entry={receiptTarget.entry}
          bills={data.bills}
          customerLedger={data.customerLedger}
          onClose={() => setReceiptTarget(null)}
        />
      )}
    </div>
  );
};
