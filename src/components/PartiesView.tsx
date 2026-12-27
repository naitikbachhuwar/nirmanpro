import React, { useMemo, useState } from 'react';
import { ArrowLeft, CreditCard, Eye, MessageCircle, Plus, Printer, Receipt, RotateCcw, Search, Truck, Users } from 'lucide-react';
import type { Bill, Customer, LedgerEntry, PaymentMode, Supplier } from '../types/shop';
import { useShop } from '../lib/store';
import { buildWhatsAppStatementUrl, formatDate, formatINR, todayYmd } from '../lib/format';
import { computeBillPaymentStatuses, detectDuplicateCustomers, getPaymentReversalStatus, isValidIndianMobile, validatePartyPaymentAmount } from '../lib/shopLogic';
import { InvoicePreviewModal } from './InvoicePreview';
import { PaymentReceiptModal } from './ReceiptPreview';
import { Button, Card, ConfirmDialog, EmptyState, Field, inputClass, Modal, PageHeader, StatusText, textareaClass, useBusyAction } from './ui';

export const PartiesView: React.FC<{ kind: 'customer' | 'supplier' }> = ({ kind }) => {
  const { data, currentMemberRole, saveCustomer, saveSupplier, recordPayment, reversePayment } = useShop();
  const isCust = kind === 'customer';
  const parties = isCust
    ? data.customers.filter((c) => !c.mergedInto)
    : data.suppliers;

  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [statementFilter, setStatementFilter] = useState<'all' | 'unpaid' | 'bills'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Customer | Supplier | null>(null);
  const [showPay, setShowPay] = useState(false);
  const [confirmWa, setConfirmWa] = useState(false);

  // Party form
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [formErr, setFormErr] = useState('');

  // Payment form
  const [payAmt, setPayAmt] = useState('');
  const [payMode, setPayMode] = useState<PaymentMode>('cash');
  const [payDate, setPayDate] = useState(todayYmd());
  const [payNotes, setPayNotes] = useState('');
  const [payErr, setPayErr] = useState('');

  // Reversal form
  const [revTarget, setRevTarget] = useState<LedgerEntry | null>(null);
  const [revReason, setRevReason] = useState('');
  const [revErr, setRevErr] = useState('');
  const [receiptEntry, setReceiptEntry] = useState<LedgerEntry | null>(null);
  const [previewBill, setPreviewBill] = useState<Bill | null>(null);
  const { isBusy, run } = useBusyAction();

  const billStatuses = useMemo(
    () => (isCust ? computeBillPaymentStatuses(data.bills, data.customerLedger) : null),
    [isCust, data.bills, data.customerLedger]
  );

  const duplicatePhones = useMemo(
    () => (isCust ? new Set(detectDuplicateCustomers(data.customers).map((d) => d.phone)) : new Set<string>()),
    [isCust, data.customers]
  );

  const selected = parties.find((p) => p.id === selectedId) || null;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parties
      .filter((p) => !q || p.name.toLowerCase().includes(q) || p.phone.includes(q))
      .sort((a, b) => b.balance - a.balance);
  }, [parties, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setFormErr('');
    setShowForm(true);
  };

  const openEdit = (p: Customer | Supplier) => {
    setEditing(p);
    setName(p.name);
    setPhone(p.phone);
    setAddress(p.address);
    setNotes(p.notes);
    setFormErr('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFormErr('Name is required.');
    if (phone.trim() && !isValidIndianMobile(phone)) {
      return setFormErr('Enter a valid 10-digit Indian mobile number starting with 6–9.');
    }
    await run('save-party', () => {
      if (isCust) saveCustomer({ id: editing?.id, name, phone, address, notes });
      else saveSupplier({ id: editing?.id, name, phone, address, notes });
      setShowForm(false);
    });
  };

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    await run('save-pay', () => {
      const res = recordPayment({
        partyType: kind,
        partyId: selected.id,
        amount: Number(payAmt),
        mode: payMode,
        date: payDate,
        notes: payNotes,
      });
      if (!res.ok) return setPayErr(res.error || 'Could not save payment.');
      setShowPay(false);
      setPayAmt('');
      setPayNotes('');
      setPayErr('');
      if (isCust && res.entry) {
        setReceiptEntry(res.entry);
      }
    });
  };

  const handleConfirmReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revTarget) return;
    await run('reverse-pay', () => {
      const res = reversePayment({
        partyType: kind,
        entryId: revTarget.id,
        reason: revReason,
      });
      if (!res.ok) return setRevErr(res.error || 'Could not reverse payment.');
      setRevTarget(null);
      setRevReason('');
      setRevErr('');
    });
  };

  if (selected) {
    const allLedger = (isCust ? data.customerLedger : data.supplierLedger).filter((e) => e.partyId === selected.id);
    const customerBills = isCust
      ? data.bills.filter((b) => b.customerId === selected.id)
      : [];
    const unpaidBills = isCust
      ? customerBills.filter((b) => {
          if (b.status !== 'active' || b.udhar <= 0) return false;
          const st = billStatuses?.get(b.id);
          return (st ? st.remainingUdhar : b.udhar) > 0.009;
        })
      : [];
    const billById = new Map<string, Bill>(customerBills.map((b) => [b.id, b]));
    const findBillForLedger = (entry: LedgerEntry): Bill | null => {
      if (!isCust || entry.kind !== 'bill') return null;
      if (entry.billId && billById.has(entry.billId)) return billById.get(entry.billId)!;
      const m = entry.notes?.match(/Bill #([^\s]+)/i);
      if (m) {
        const byNo = customerBills.find((b) => b.no.toLowerCase() === m[1].toLowerCase());
        if (byNo) return byNo;
      }
      return null;
    };
    const summaryText = allLedger
      .slice(0, 8)
      .map((l) => `${formatDate(l.date)}: ${l.notes} (${l.amount >= 0 ? '+' : '-'}${formatINR(Math.abs(l.amount), false)})`)
      .join('\n');
    const waUrl = data.shop
      ? buildWhatsAppStatementUrl(data.shop, selected.name, selected.phone, selected.balance, summaryText || 'No entries yet')
      : '#';

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <Button variant="secondary" size="sm" onClick={() => setSelectedId(null)}>
            <ArrowLeft className="w-4 h-4" />
            All {isCust ? 'Customers' : 'Suppliers'}
          </Button>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="secondary" size="sm" onClick={() => openEdit(selected)}>Edit Profile</Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print Statement
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="!bg-[#15803D] hover:!bg-[#166534] !text-white !border-[#15803D]"
              onClick={() => setConfirmWa(true)}
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </Button>
          </div>
        </div>

        <Card className="p-6 flex flex-col gap-4 print-only-area">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[#64748B]">{isCust ? 'Customer Account' : 'Supplier Account'}</p>
            <h1 className="text-[24px] sm:text-[26px] font-bold text-[#172033] mt-0.5 leading-snug break-words">{selected.name}</h1>
            <p className="text-[14px] text-[#64748B] mt-1 tabular-nums break-words">
              {[selected.phone, selected.address].filter(Boolean).join(' · ') || 'No contact details added'}
            </p>
          </div>
          <div className="pt-4 border-t border-[#F1F5F9] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[#64748B]">
                {isCust ? 'Outstanding Udhar Due' : 'Balance Payable'}
              </p>
              <p className={`text-[26px] sm:text-[30px] font-mono font-bold tabular-nums leading-tight break-words ${selected.balance > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                {formatINR(selected.balance)}
              </p>
            </div>
            <Button className="no-print shrink-0" onClick={() => { setPayAmt(selected.balance > 0 ? String(selected.balance) : ''); setPayErr(''); setShowPay(true); }}>
              <CreditCard className="w-4 h-4" />
              {isCust ? 'Record Payment Received' : 'Pay Supplier'}
            </Button>
          </div>
        </Card>

        {isCust && (
          <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px] w-fit max-w-full overflow-x-auto no-print">
            <button
              type="button"
              onClick={() => setStatementFilter('all')}
              className={`px-4 h-9 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${statementFilter === 'all' ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'}`}
            >
              Full History ({allLedger.length})
            </button>
            <button
              type="button"
              onClick={() => setStatementFilter('bills')}
              className={`px-4 h-9 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${statementFilter === 'bills' ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'}`}
            >
              All Bills ({customerBills.length})
            </button>
            <button
              type="button"
              onClick={() => setStatementFilter('unpaid')}
              className={`px-4 h-9 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${statementFilter === 'unpaid' ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'}`}
            >
              Unpaid Bills ({unpaidBills.length})
            </button>
          </div>
        )}

        <Card className="overflow-hidden print-only-area">
          {statementFilter === 'bills' && isCust ? (
            customerBills.length === 0 ? (
              <p className="p-6 text-[15px] text-[#64748B]">No bills for this customer yet.</p>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {customerBills.map((b) => {
                  const st = billStatuses?.get(b.id);
                  const dueLeft = st ? st.remainingUdhar : b.udhar;
                  const settledLater = st ? st.settledLater : 0;
                  const isSettledLater = b.status === 'active' && b.udhar > 0.009 && dueLeft <= 0.009;
                  return (
                    <div
                      key={b.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                      onClick={() => setPreviewBill(b)}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className={`font-semibold text-[15px] ${b.status === 'cancelled' ? 'line-through text-[#94A3B8]' : 'text-[#172033]'}`}>
                            Bill #{b.no}
                          </p>
                          <StatusText
                            tone={b.status === 'cancelled' ? 'danger' : dueLeft > 0.009 ? 'warning' : 'success'}
                            label={
                              b.status === 'cancelled'
                                ? 'Cancelled'
                                : isSettledLater
                                  ? 'Paid (udhar settled)'
                                  : dueLeft > 0.009
                                    ? `Due ${formatINR(dueLeft, false)}`
                                    : 'Paid'
                            }
                          />
                        </div>
                        <p className="text-[13px] text-[#64748B] mt-0.5 tabular-nums">
                          {formatDate(b.date)} · {b.type === 'rent' ? 'Machine Rental' : 'Sale'} · Cash {formatINR(b.cash, false)} · UPI {formatINR(b.upi, false)}
                          {settledLater > 0.009 ? ` · Paid later ${formatINR(settledLater, false)}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0">
                        <span className={`font-mono font-bold text-[16px] tabular-nums ${b.status === 'cancelled' ? 'line-through text-[#94A3B8]' : 'text-[#172033]'}`}>
                          {formatINR(b.total)}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setPreviewBill(b); }}
                          className="no-print inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#DBEAFE] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Bill
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : statementFilter === 'unpaid' && isCust ? (
            unpaidBills.length === 0 ? (
              <p className="p-6 text-[15px] text-[#64748B]">No bills with pending udhar.</p>
            ) : (
              <div className="divide-y divide-[#F1F5F9]">
                {unpaidBills.map((b) => {
                  const st = billStatuses?.get(b.id);
                  const dueLeft = st ? st.remainingUdhar : b.udhar;
                  const paidLater = st ? st.settledLater : 0;
                  return (
                    <div
                      key={b.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                      onClick={() => setPreviewBill(b)}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[15px] text-[#172033]">Bill #{b.no}</p>
                        <p className="text-[13px] text-[#64748B]">
                          {formatDate(b.date)} · Total {formatINR(b.total)}
                          {paidLater > 0.009 ? ` · Paid later ${formatINR(paidLater)}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <span className="font-mono font-bold text-[#B45309] tabular-nums">{formatINR(dueLeft)} udhar</span>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setPreviewBill(b); }}
                          className="no-print inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#DBEAFE] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View Bill
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : allLedger.length === 0 ? (
            <p className="p-6 text-[15px] text-[#64748B]">No account entries yet.</p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {allLedger.map((entry) => {
                const revStatus = entry.kind === 'payment'
                  ? getPaymentReversalStatus(entry, allLedger, currentMemberRole)
                  : null;
                const isReversedOrig = Boolean(revStatus?.isReversed);
                const isReversalRow = Boolean(revStatus?.isReversalEntry);
                const canShowReceipt = isCust && entry.kind === 'payment' && !isReversalRow && !isReversedOrig;
                const linkedBill = findBillForLedger(entry);
                return (
                  <div
                    key={entry.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${linkedBill ? 'hover:bg-[#F8FAFC] transition-colors cursor-pointer' : ''}`}
                    onClick={linkedBill ? () => setPreviewBill(linkedBill) : undefined}
                  >
                    <div className="min-w-0">
                      <p className={`font-semibold text-[15px] capitalize break-words ${isReversedOrig ? 'line-through text-[#94A3B8]' : 'text-[#172033]'}`}>
                        {isReversalRow ? 'Payment reversal' : entry.kind} · {entry.notes}
                      </p>
                      <p className="text-[13px] text-[#64748B] mt-0.5">
                        {formatDate(entry.date)} {entry.mode ? `· ${entry.mode.toUpperCase()}` : ''} · {entry.createdBy}
                      </p>
                      {isReversedOrig && <StatusText tone="muted" label="Reversed" />}
                      {isReversalRow && <StatusText tone="info" label="Reversal entry" />}
                      {(linkedBill || canShowReceipt || revStatus?.canReverse) && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 no-print">
                          {linkedBill && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setPreviewBill(linkedBill); }}
                              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#DBEAFE] cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View Bill
                            </button>
                          )}
                          {canShowReceipt && (
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setReceiptEntry(entry); }}
                              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#DBEAFE] cursor-pointer"
                            >
                              <Receipt className="w-3.5 h-3.5" />
                              Due Paid Receipt
                            </button>
                          )}
                          {revStatus?.canReverse && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setRevTarget(entry); setRevReason(''); setRevErr(''); }}
                                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-[12px] font-semibold hover:bg-[#FEE2E2] cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Reverse Payment
                              </button>
                              <span className="text-[12px] text-[#64748B]">{revStatus.windowLabel}</span>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                    <span className={`font-mono font-bold text-[16px] tabular-nums whitespace-nowrap shrink-0 ${
                      isReversedOrig ? 'line-through text-[#94A3B8]' : entry.amount >= 0 ? 'text-[#B45309]' : 'text-[#15803D]'
                    }`}>
                      {entry.amount >= 0 ? '+' : '-'}{formatINR(Math.abs(entry.amount))}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Modal open={showPay} title={isCust ? `Receive Payment from ${selected.name}` : `Pay ${selected.name}`} onClose={() => setShowPay(false)}>
          {(() => {
            const payCheck = payAmt !== '' ? validatePartyPaymentAmount(Number(payAmt), selected.balance) : null;
            const cannotPay = selected.balance <= 0.009;
            return (
              <form onSubmit={handlePay} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[12px] font-medium text-[#64748B]">
                      {isCust ? 'Maximum you can collect' : 'Maximum you can pay'}
                    </p>
                    <p className={`text-[18px] font-mono font-bold tabular-nums ${selected.balance > 0 ? 'text-[#B45309]' : selected.balance < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}`}>
                      {formatINR(selected.balance)}
                    </p>
                  </div>
                  {selected.balance > 0.009 && (
                    <Button variant="secondary" size="sm" onClick={() => { setPayAmt(String(selected.balance)); setPayErr(''); }}>
                      Fill Full Balance
                    </Button>
                  )}
                </div>

                {cannotPay && (
                  <p className="text-[13px] font-medium text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3">
                    {selected.balance < -0.009
                      ? 'This account is overpaid. Use the Reverse Payment button on the extra payment entry below to fix it first.'
                      : 'No pending balance due. Extra payments cannot be recorded.'}
                  </p>
                )}

                <Field label="Amount (₹)" required htmlFor="party-pay-amt">
                  <input
                    id="party-pay-amt"
                    type="number"
                    step="any"
                    min="0.01"
                    max={selected.balance > 0 ? selected.balance : undefined}
                    disabled={cannotPay}
                    inputMode="decimal"
                    className={`${inputClass} font-mono tabular-nums`}
                    value={payAmt}
                    onChange={(e) => { setPayAmt(e.target.value); setPayErr(''); }}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Mode" htmlFor="party-pay-mode">
                    <select id="party-pay-mode" className={inputClass} value={payMode} onChange={(e) => setPayMode(e.target.value as PaymentMode)} disabled={cannotPay}>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                    </select>
                  </Field>
                  <Field label="Date" htmlFor="party-pay-date">
                    <input id="party-pay-date" type="date" className={inputClass} value={payDate} onChange={(e) => setPayDate(e.target.value)} disabled={cannotPay} />
                  </Field>
                </div>
                <Field label="Notes" htmlFor="party-pay-notes">
                  <input id="party-pay-notes" className={inputClass} value={payNotes} onChange={(e) => setPayNotes(e.target.value)} placeholder="Receipt or reference note" disabled={cannotPay} />
                </Field>
                {(payErr || (payCheck && !payCheck.ok)) && (
                  <p className="text-[14px] text-[#B91C1C] font-medium" role="alert">
                    {payErr || payCheck?.error}
                  </p>
                )}
                <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                  <Button variant="secondary" className="flex-1" disabled={isBusy('save-pay')} onClick={() => setShowPay(false)}>Cancel</Button>
                  <Button type="submit" size="lg" className="flex-1" loading={isBusy('save-pay')} loadingText="Saving payment..." disabled={cannotPay || Boolean(payCheck && !payCheck.ok)}>
                    Save Payment
                  </Button>
                </div>
              </form>
            );
          })()}
        </Modal>

        <Modal open={Boolean(revTarget)} title="Reverse Payment" subtitle="This restores the balance without deleting history." onClose={() => { if (!isBusy('reverse-pay')) setRevTarget(null); }}>
          {revTarget && (
            <form onSubmit={handleConfirmReverse} className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[14px] text-[#7F1D1D]">
                Reversing <strong>{formatINR(Math.abs(revTarget.amount))}</strong> ({revTarget.mode?.toUpperCase() || 'PAY'}) recorded on {formatDate(revTarget.date)} will add it back to <strong>{selected.name}</strong>&apos;s balance.
              </div>
              <Field label="Reason for reversal" required htmlFor="party-rev-reason">
                <input
                  id="party-rev-reason"
                  className={inputClass}
                  value={revReason}
                  onChange={(e) => { setRevReason(e.target.value); setRevErr(''); }}
                  placeholder="e.g., Entered 100000 instead of 40000"
                />
              </Field>
              {revErr && <p className="text-[14px] text-[#B91C1C] font-medium" role="alert">{revErr}</p>}
              <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                <Button variant="secondary" className="flex-1" disabled={isBusy('reverse-pay')} onClick={() => setRevTarget(null)}>Cancel</Button>
                <Button type="submit" variant="danger" size="lg" className="flex-1" loading={isBusy('reverse-pay')} loadingText="Reversing...">Confirm Reversal</Button>
              </div>
            </form>
          )}
        </Modal>

        <Modal open={showForm} title={`Edit ${isCust ? 'Customer' : 'Supplier'}`} onClose={() => { if (!isBusy('save-party')) setShowForm(false); }}>
          <form onSubmit={handleSave} className="space-y-4">
            <Field label="Name" required><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Phone (10 digits)"><input type="tel" inputMode="numeric" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
            <Field label="Address"><input className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
            <Field label="Notes"><textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            {formErr && <p className="text-[14px] text-[#B91C1C] font-medium">{formErr}</p>}
            <Button type="submit" size="lg" className="w-full" loading={isBusy('save-party')} loadingText="Saving...">Save Changes</Button>
          </form>
        </Modal>

        <ConfirmDialog
          open={confirmWa}
          title={isValidIndianMobile(selected.phone) ? `Send statement to ${selected.name}?` : 'Send statement on WhatsApp?'}
          description={
            isValidIndianMobile(selected.phone)
              ? `Double-check before sending: account statement will open in WhatsApp for ${selected.name} (${selected.phone}).`
              : `No valid 10-digit mobile number is saved for ${selected.name}. WhatsApp will ask you to choose a contact manually.`
          }
          confirmLabel="Open WhatsApp"
          onConfirm={() => {
            const a = document.createElement('a');
            a.href = waUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            document.body.appendChild(a);
            a.click();
            a.remove();
          }}
          onClose={() => setConfirmWa(false)}
        />

        {data.shop && isCust && (
          <PaymentReceiptModal
            shop={data.shop}
            customerName={selected.name}
            customerPhone={selected.phone}
            entry={receiptEntry}
            bills={data.bills}
            customerLedger={data.customerLedger}
            onClose={() => setReceiptEntry(null)}
          />
        )}

        {data.shop && isCust && (
          <InvoicePreviewModal
            shop={data.shop}
            bill={previewBill}
            paymentStatus={previewBill && billStatuses ? billStatuses.get(previewBill.id) : undefined}
            onClose={() => setPreviewBill(null)}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isCust ? 'Customers' : 'Suppliers'}
        subtitle={
          isCust
            ? 'Track customer udhar balances, full history, payments, and WhatsApp statements.'
            : 'Track suppliers, purchase history, and what the shop owes them.'
        }
        action={
          <Button onClick={openAdd}>
            <Plus className="w-5 h-5" />
            Add {isCust ? 'Customer' : 'Supplier'}
          </Button>
        }
      />

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input className={`${inputClass} pl-10`} placeholder={`Search ${isCust ? 'customers' : 'suppliers'} by name or phone...`} value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={isCust ? <Users className="w-6 h-6" /> : <Truck className="w-6 h-6" />}
          title={`No ${isCust ? 'customers' : 'suppliers'} yet`}
          description={isCust ? 'Add named customers to track udhar and send statements.' : 'Add your material suppliers to record purchases and payables.'}
          action={<Button onClick={openAdd}>Add First {isCust ? 'Customer' : 'Supplier'}</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filtered.map((p) => {
            const isDupe = isCust && p.phone.length === 10 && duplicatePhones.has(p.phone);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => { setSelectedId(p.id); setStatementFilter('all'); }}
                className="cv-auto bg-white border border-[#E2E8F0] hover:border-[#93C5FD] rounded-2xl p-5 flex flex-col gap-3 text-left transition-colors cursor-pointer"
              >
                <div className="min-w-0 w-full">
                  <h3 className="text-[17px] font-bold text-[#172033] leading-snug break-words">{p.name}</h3>
                  <p className="text-[14px] text-[#64748B] mt-0.5 tabular-nums break-words">
                    {[p.phone, p.address].filter(Boolean).join(' · ') || 'No phone saved'}
                  </p>
                  {isDupe && <StatusText tone="warning" label="Possible duplicate phone" />}
                </div>
                <div className="w-full pt-3 border-t border-[#F1F5F9] flex flex-wrap items-baseline justify-between gap-2">
                  <StatusText tone={p.balance > 0 ? 'warning' : 'success'} label={p.balance > 0 ? (isCust ? 'Due' : 'Payable') : 'Settled'} />
                  <p className={`text-[20px] font-mono font-bold tabular-nums leading-tight break-words ${p.balance > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                    {formatINR(p.balance)}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Modal open={showForm} title={editing ? `Edit ${isCust ? 'Customer' : 'Supplier'}` : `Add ${isCust ? 'Customer' : 'Supplier'}`} onClose={() => setShowForm(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Name" required htmlFor="party-name">
            <input id="party-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
          </Field>
          <Field label="Phone Number (10 digits)" htmlFor="party-phone">
            <input id="party-phone" type="tel" inputMode="numeric" className={inputClass} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9823011223" />
          </Field>
          <Field label="Address" htmlFor="party-addr">
            <input id="party-addr" className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} />
          </Field>
          <Field label="Notes" htmlFor="party-notes">
            <textarea id="party-notes" className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {formErr && <p className="text-[14px] text-[#B91C1C] font-medium">{formErr}</p>}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button variant="secondary" className="flex-1" disabled={isBusy('save-party')} onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="submit" size="lg" className="flex-1" loading={isBusy('save-party')} loadingText="Saving...">Save</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
