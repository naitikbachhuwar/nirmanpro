import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Tag, Trash2, Wallet } from 'lucide-react';
import type { Expense, ExpenseType, PaymentMode } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { formatDate, formatINR, todayYmd } from '../lib/format';
import { Button, Card, EmptyState, Field, inputClass, Modal, PageHeader, useBusyAction } from './ui';

export const ExpensesView: React.FC<{ openNewTrigger?: number }> = ({ openNewTrigger }) => {
  const { data, language, saveExpense, saveExpenseType, removeOrArchiveExpenseType, notify } = useShop();
  const dict = getDict(language);

  const [tab, setTab] = useState<'list' | 'types'>('list');
  const [showForm, setShowForm] = useState(Boolean(openNewTrigger));
  const [editing, setEditing] = useState<Expense | null>(null);
  const [date, setDate] = useState(todayYmd());
  const [typeId, setTypeId] = useState(data.expenseTypes.find((t) => t.active)?.id || '');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [machineId, setMachineId] = useState('');
  const [notes, setNotes] = useState('');
  const [err, setErr] = useState('');

  // Expense type editor
  const [newTypeName, setNewTypeName] = useState('');
  const [editingType, setEditingType] = useState<ExpenseType | null>(null);
  const { isBusy, run } = useBusyAction();

  const typeMap = useMemo(() => new Map(data.expenseTypes.map((t) => [t.id, t.name])), [data.expenseTypes]);
  const machineMap = useMemo(() => new Map(data.machines.map((m) => [m.id, m.name])), [data.machines]);

  const openAdd = () => {
    setEditing(null);
    setDate(todayYmd());
    setTypeId(data.expenseTypes.find((t) => t.active)?.id || '');
    setAmount('');
    setPaymentMode('cash');
    setMachineId('');
    setNotes('');
    setErr('');
    setShowForm(true);
  };

  const openEdit = (e: Expense) => {
    setEditing(e);
    setDate(e.date);
    setTypeId(e.typeId);
    setAmount(String(e.amount));
    setPaymentMode(e.paymentMode);
    setMachineId(e.machineId || '');
    setNotes(e.notes);
    setErr('');
    setShowForm(true);
  };

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    await run('save-expense', () => {
      const res = saveExpense({ id: editing?.id, date, typeId, amount: Number(amount), paymentMode, machineId: machineId || undefined, notes });
      if (!res.ok) return setErr(res.error || 'Could not save expense.');
      setShowForm(false);
    });
  };

  const handleSaveType = async (ev: React.FormEvent) => {
    ev.preventDefault();
    await run('save-type', () => {
      const res = saveExpenseType(newTypeName, editingType?.id);
      if (!res.ok) return notify(res.error || 'Enter a name.', 'warning');
      setNewTypeName('');
      setEditingType(null);
    });
  };

  const activeExpenses = data.expenses.filter((e) => e.active);
  const totalAmount = activeExpenses.reduce((s, e) => s + e.amount, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={dict.nav.expenses}
        subtitle="Track fuel, labour, repairs, and shop costs. Renaming a category updates all past expenses automatically."
        action={
          <Button onClick={openAdd}>
            <Plus className="w-5 h-5" />
            Add Expense
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px]">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`px-4 h-9 rounded-lg text-[13px] font-semibold cursor-pointer ${tab === 'list' ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'}`}
          >
            All Expenses ({activeExpenses.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('types')}
            className={`px-4 h-9 rounded-lg text-[13px] font-semibold cursor-pointer ${tab === 'types' ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'}`}
          >
            Categories
          </button>
        </div>
        <p className="text-[15px] font-semibold text-[#172033] tabular-nums">
          Total logged: <span className="font-mono">{formatINR(totalAmount)}</span>
        </p>
      </div>

      {tab === 'list' ? (
        activeExpenses.length === 0 ? (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No expenses recorded"
            description="Log diesel, labour, electricity, or machinery repair costs to see accurate profit."
            action={<Button onClick={openAdd}>Add First Expense</Button>}
          />
        ) : (
          <div className="space-y-3">
            {activeExpenses.map((e) => (
              <Card key={e.id} className="cv-auto p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[16px] text-[#172033]">
                    {typeMap.get(e.typeId) || 'Other'}
                    {e.machineId ? ` · ${machineMap.get(e.machineId) || 'Machine'}` : ''}
                  </p>
                  <p className="text-[13px] text-[#64748B]">
                    {formatDate(e.date)} · {e.paymentMode.toUpperCase()} {e.notes ? `· ${e.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-[18px] tabular-nums text-[#172033]">{formatINR(e.amount)}</span>
                  <Button variant="ghost" size="sm" onClick={() => openEdit(e)}>
                    <Pencil className="w-4 h-4" />
                    Edit
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : (
        <Card className="p-5 space-y-5 max-w-2xl">
          <form onSubmit={handleSaveType} className="flex flex-col sm:flex-row gap-3">
            <input
              className={`${inputClass} flex-1`}
              placeholder={editingType ? `Rename "${editingType.name}"...` : 'New category name (e.g. Diesel)'}
              value={newTypeName}
              onChange={(e) => setNewTypeName(e.target.value)}
            />
            <div className="flex gap-2">
              {editingType && (
                <Button variant="secondary" disabled={isBusy('save-type')} onClick={() => { setEditingType(null); setNewTypeName(''); }}>Cancel</Button>
              )}
              <Button type="submit" loading={isBusy('save-type')} loadingText="Saving...">
                {editingType ? 'Rename' : 'Add Category'}
              </Button>
            </div>
          </form>

          <div className="divide-y divide-[#F1F5F9]">
            {data.expenseTypes.filter((t) => t.active).map((t) => {
              const count = activeExpenses.filter((e) => e.typeId === t.id).length;
              return (
                <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Tag className="w-4 h-4 text-[#2563EB]" />
                    <span className="font-semibold text-[15px] text-[#172033]">{t.name}</span>
                    <span className="text-[13px] text-[#64748B] tabular-nums">({count} used)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => { setEditingType(t); setNewTypeName(t.name); }}>
                      Rename
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-[#B91C1C]"
                      loading={isBusy(`del-type-${t.id}`)}
                      onClick={() =>
                        void run(`del-type-${t.id}`, () => {
                          const res = removeOrArchiveExpenseType(t.id);
                          if (!res.ok) notify(res.error || 'Category is in use.', 'warning');
                        })
                      }
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      <Modal open={showForm} title={editing ? 'Edit Expense' : 'Add Expense'} onClose={() => { if (!isBusy('save-expense')) setShowForm(false); }}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" required><input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Category" required>
              <select className={inputClass} value={typeId} onChange={(e) => setTypeId(e.target.value)}>
                {data.expenseTypes.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (₹)" required><input type="number" step="any" min="0.01" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
            <Field label="Paid By">
              <select className={inputClass} value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}>
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
              </select>
            </Field>
          </div>
          <Field label="Link to Machine (optional)" hint="Select if this fuel/repair cost is for a JCB or tractor.">
            <select className={inputClass} value={machineId} onChange={(e) => setMachineId(e.target.value)}>
              <option value="">General shop expense</option>
              {data.machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </Field>
          <Field label="Notes"><input className={inputClass} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Details of expense..." /></Field>
          {err && <p className="text-[14px] text-[#B91C1C] font-medium">{err}</p>}
          <Button type="submit" size="lg" className="w-full" loading={isBusy('save-expense')} loadingText="Saving expense...">Save Expense</Button>
        </form>
      </Modal>
    </div>
  );
};
