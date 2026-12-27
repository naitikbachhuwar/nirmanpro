import React, { useMemo, useState } from 'react';
import { Clock, Eye } from 'lucide-react';
import type { Bill } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { formatDate, formatDateTime, formatINR, formatNumber } from '../lib/format';
import { computeBillPaymentStatuses } from '../lib/shopLogic';
import { InvoicePreviewModal } from './InvoicePreview';
import { Card, EmptyState, inputClass, PageHeader, StatusText } from './ui';

type HistTab = 'bills' | 'rentals' | 'purchases' | 'payments' | 'stock' | 'activity' | 'attention';

export const HistoryView: React.FC = () => {
  const { data, language } = useShop();
  const dict = getDict(language);
  const [tab, setTab] = useState<HistTab>('bills');
  const [query, setQuery] = useState('');
  const [previewBill, setPreviewBill] = useState<Bill | null>(null);
  const billStatuses = useMemo(
    () => computeBillPaymentStatuses(data.bills, data.customerLedger),
    [data.bills, data.customerLedger]
  );

  const q = query.trim().toLowerCase();

  const tabs: Array<{ id: HistTab; label: string }> = [
    { id: 'bills', label: `Bills (${data.bills.length})` },
    { id: 'rentals', label: `Rentals (${data.rentals.length})` },
    { id: 'purchases', label: `Purchases (${data.purchases.length})` },
    { id: 'payments', label: `Payments (${data.customerLedger.filter((e) => e.kind === 'payment').length + data.supplierLedger.filter((e) => e.kind === 'payment').length})` },
    { id: 'stock', label: `Stock Moves (${data.stockMovements.length})` },
    { id: 'activity', label: `Activity Log (${data.activityLog.length})` },
    { id: 'attention', label: `Attention (${data.attention.length})` },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={dict.nav.history}
        subtitle="Permanent, read-only audit record. Nothing in History can be edited or deleted."
      />

      <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px] overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 h-9 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              tab === t.id ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B] hover:text-[#172033]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <input
        className={`${inputClass} max-w-md`}
        placeholder="Filter current history tab..."
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />

      <Card className="overflow-hidden">
        {tab === 'bills' && (
          data.bills.length === 0 ? (
            <EmptyState icon={<Clock className="w-6 h-6" />} title="No bills yet" description="Bills will appear here permanently." />
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {data.bills
                .filter((b) => !q || b.no.toLowerCase().includes(q) || b.customerName.toLowerCase().includes(q))
                .slice(0, 50)
                .map((b) => (
                  <div
                    key={b.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                    onClick={() => setPreviewBill(b)}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[15px] text-[#172033]">
                        #{b.no} · {b.customerName} ({b.type})
                      </p>
                      <p className="text-[13px] text-[#64748B] tabular-nums">
                        {formatDate(b.date)} · Cash {formatINR(b.cash, false)} · UPI {formatINR(b.upi, false)} · Udhar {formatINR(b.udhar, false)} · {b.createdBy}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <span className="font-mono font-bold tabular-nums">{formatINR(b.total)}</span>
                      <StatusText tone={b.status === 'cancelled' ? 'danger' : 'success'} label={b.status} />
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setPreviewBill(b); }}
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] text-[12px] font-semibold hover:bg-[#DBEAFE] cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Bill
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          )
        )}

        {tab === 'rentals' && (
          data.rentals.length === 0 ? (
            <p className="p-6 text-[#64748B]">No rentals recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {data.rentals
                .filter((r) => !q || r.machineName.toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q))
                .slice(0, 50)
                .map((r) => (
                  <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[15px] text-[#172033]">{r.machineName} → {r.customerName}</p>
                      <p className="text-[13px] text-[#64748B]">
                        {formatDateTime(r.startAt)} {r.endAt ? `to ${formatDateTime(r.endAt)}` : '(still out)'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      {typeof r.total === 'number' && <span className="font-mono font-bold tabular-nums">{formatINR(r.total)}</span>}
                      <StatusText tone={r.status === 'closed' ? 'success' : r.status === 'conflict' ? 'danger' : 'warning'} label={r.status} />
                    </div>
                  </div>
                ))}
            </div>
          )
        )}

        {tab === 'purchases' && (
          data.purchases.length === 0 ? (
            <p className="p-6 text-[#64748B]">No purchases recorded yet.</p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {data.purchases
                .filter((p) => !q || p.supplierName.toLowerCase().includes(q) || p.itemName.toLowerCase().includes(q))
                .slice(0, 50)
                .map((p) => (
                  <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-[15px] text-[#172033]">{p.itemName} · {p.supplierName}</p>
                      <p className="text-[13px] text-[#64748B]">{formatDate(p.date)} · {formatNumber(p.qty)} {p.unit}</p>
                    </div>
                    <span className="font-mono font-bold tabular-nums">{formatINR(p.total)}</span>
                  </div>
                ))}
            </div>
          )
        )}

        {tab === 'payments' && (
          <div className="divide-y divide-[#F1F5F9]">
            {[
              ...data.customerLedger.filter((e) => e.kind === 'payment').map((e) => ({
                ...e,
                isRev: e.amount > 0 || Boolean(e.reversesId),
                label: e.amount > 0 || e.reversesId ? `Customer payment reversal (${e.mode?.toUpperCase()})` : `Customer payment (${e.mode?.toUpperCase()})`,
              })),
              ...data.supplierLedger.filter((e) => e.kind === 'payment').map((e) => ({
                ...e,
                isRev: e.amount > 0 || Boolean(e.reversesId),
                label: e.amount > 0 || e.reversesId ? `Supplier payout reversal (${e.mode?.toUpperCase()})` : `Supplier payout (${e.mode?.toUpperCase()})`,
              })),
            ]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 50)
              .map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[15px] text-[#172033] break-words">{p.label} — {p.notes}</p>
                    <p className="text-[13px] text-[#64748B]">{formatDate(p.date)} · {p.createdBy}</p>
                  </div>
                  <span className={`font-mono font-bold tabular-nums shrink-0 ${p.isRev ? 'text-[#B45309]' : p.partyType === 'customer' ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                    {p.isRev ? '↺ ' : p.partyType === 'customer' ? '+' : '-'}{formatINR(Math.abs(p.amount))}
                  </span>
                </div>
              ))}
          </div>
        )}

        {tab === 'stock' && (
          data.stockMovements.length === 0 ? (
            <p className="p-6 text-[#64748B]">No stock movements yet.</p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {data.stockMovements
                .filter((m) => !q || (m.itemName || '').toLowerCase().includes(q) || m.reason.toLowerCase().includes(q))
                .slice(0, 50)
                .map((m) => (
                  <div key={m.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-[15px] text-[#172033] capitalize">
                        {m.type} · {m.itemName || m.itemId}
                      </p>
                      <p className="text-[13px] text-[#64748B]">{formatDate(m.date)} · {m.reason} · {m.createdBy}</p>
                    </div>
                    <span className={`font-mono font-bold tabular-nums ${m.change >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                      {m.change >= 0 ? '+' : ''}{formatNumber(m.change)}
                    </span>
                  </div>
                ))}
            </div>
          )
        )}

        {tab === 'activity' && (
          <div className="divide-y divide-[#F1F5F9]">
            {data.activityLog
              .filter((l) => !q || l.summary.toLowerCase().includes(q) || l.action.toLowerCase().includes(q))
              .slice(0, 50)
              .map((l) => (
                <div key={l.id} className="p-4">
                  <p className="font-semibold text-[15px] text-[#172033]">{l.summary}</p>
                  <p className="text-[13px] text-[#64748B] mt-0.5 font-mono">
                    {l.action} · {l.userEmail} · Device: {l.deviceId} · {formatDateTime(l.clientTime)}
                  </p>
                </div>
              ))}
          </div>
        )}

        {tab === 'attention' && (
          data.attention.length === 0 ? (
            <p className="p-6 text-[#64748B]">No flagged items in history.</p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {data.attention.slice(0, 50).map((a) => (
                <div key={a.id} className="p-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[15px] text-[#172033]">{a.message}</p>
                    <p className="text-[13px] text-[#64748B] mt-0.5">
                      {formatDateTime(a.createdAt)} {a.resolution ? `· Resolution: ${a.resolution}` : ''}
                    </p>
                  </div>
                  <StatusText tone={a.status === 'open' ? 'danger' : 'success'} label={a.status} />
                </div>
              ))}
            </div>
          )
        )}
      </Card>

      {data.shop && (
        <InvoicePreviewModal
          shop={data.shop}
          bill={previewBill}
          paymentStatus={previewBill ? billStatuses.get(previewBill.id) : undefined}
          onClose={() => setPreviewBill(null)}
        />
      )}
    </div>
  );
};
