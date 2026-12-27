import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { formatDateTime } from '../lib/format';
import { Button, Card, EmptyState, PageHeader, StatusText, useBusyAction } from './ui';

export const AttentionView: React.FC = () => {
  const { data, language, resolveAttention, runIntegrityCheck } = useShop();
  const dict = getDict(language);
  const [filter, setFilter] = useState<'open' | 'resolved'>('open');
  const { isBusy, run } = useBusyAction();

  const items = data.attention.filter((a) => a.status === filter);

  return (
    <div className="space-y-6">
      <PageHeader
        title={dict.nav.attention}
        subtitle="Conflicts, negative stock, duplicate customers, or mismatches that need your decision. Nothing is silently dropped."
        action={
          <Button
            variant="secondary"
            loading={isBusy('audit')}
            loadingText="Checking..."
            onClick={() => void run('audit', () => runIntegrityCheck())}
          >
            <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
            Run Account Check
          </Button>
        }
      />

      <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px] w-fit">
        <button
          type="button"
          onClick={() => setFilter('open')}
          className={`px-4 h-9 rounded-lg text-[13px] font-semibold cursor-pointer ${filter === 'open' ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'}`}
        >
          Open ({data.attention.filter((a) => a.status === 'open').length})
        </button>
        <button
          type="button"
          onClick={() => setFilter('resolved')}
          className={`px-4 h-9 rounded-lg text-[13px] font-semibold cursor-pointer ${filter === 'resolved' ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'}`}
        >
          Resolved ({data.attention.filter((a) => a.status === 'resolved').length})
        </button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={filter === 'open' ? <CheckCircle2 className="w-6 h-6 text-[#15803D]" /> : <AlertCircle className="w-6 h-6" />}
          title={filter === 'open' ? 'All clear — nothing needs attention' : 'No resolved items yet'}
          description={
            filter === 'open'
              ? 'All stock counts, customer balances, bill totals, and rentals look accurate.'
              : 'Items you review and resolve stay here permanently for your records.'
          }
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Card key={item.id} className="cv-auto p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-[#B91C1C] capitalize">
                    {item.kind.replace(/_/g, ' ')}
                  </p>
                  <h3 className="text-[16px] font-bold text-[#172033] mt-0.5">{item.message}</h3>
                  <p className="text-[13px] text-[#64748B] mt-1">
                    {formatDateTime(item.createdAt)} · {item.recordPath}
                  </p>
                </div>
                <StatusText tone={item.status === 'open' ? 'danger' : 'success'} label={item.status} />
              </div>

              {item.status === 'open' ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  {item.kind === 'balance_mismatch' && (
                    <Button
                      size="sm"
                      loading={isBusy(`fix-${item.id}`)}
                      loadingText="Applying..."
                      onClick={() => void run(`fix-${item.id}`, () => resolveAttention(item.id, 'Accepted recalculated value from records', 'fix_balance'))}
                    >
                      Accept Corrected Value
                    </Button>
                  )}
                  {item.kind === 'duplicate_customer' && (
                    <Button
                      size="sm"
                      loading={isBusy(`merge-${item.id}`)}
                      loadingText="Merging..."
                      onClick={() => void run(`merge-${item.id}`, () => resolveAttention(item.id, 'Merged duplicate customer accounts', 'merge_customers'))}
                    >
                      Merge Accounts
                    </Button>
                  )}
                  {item.kind === 'rental_double_booked' && (
                    <Button
                      size="sm"
                      loading={isBusy(`conflict-${item.id}`)}
                      loadingText="Updating..."
                      onClick={() => void run(`conflict-${item.id}`, () => resolveAttention(item.id, 'Marked overlapping rental as conflict', 'cancel_conflict_rental'))}
                    >
                      Keep First &amp; Cancel Overlap
                    </Button>
                  )}
                  {item.kind === 'temp_bill_number' && (
                    <Button
                      size="sm"
                      loading={isBusy(`assign-${item.id}`)}
                      loadingText="Assigning..."
                      onClick={() => void run(`assign-${item.id}`, () => resolveAttention(item.id, 'Assigned permanent bill number', 'assign_bill_number'))}
                    >
                      Assign Permanent Number
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={isBusy(`keep-${item.id}`)}
                    loadingText="Saving..."
                    onClick={() => void run(`keep-${item.id}`, () => resolveAttention(item.id, 'Reviewed and kept as-is'))}
                  >
                    Mark Checked / Keep Both
                  </Button>
                </div>
              ) : (
                <p className="text-[13px] text-[#15803D] font-medium">
                  Resolved: {item.resolution} · {formatDateTime(item.resolvedAt)}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
