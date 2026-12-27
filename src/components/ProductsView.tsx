import React, { useMemo, useState } from 'react';
import { History, Package, Plus, Search, SlidersHorizontal } from 'lucide-react';
import type { Item } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { formatDate, formatINR, formatNumber } from '../lib/format';
import { roundMoney } from '../lib/shopLogic';
import { Button, Card, ConfirmDialog, EmptyState, Field, inputClass, Modal, PageHeader, StatusText, textareaClass, useBusyAction } from './ui';

export const ProductsView: React.FC<{ openNewTrigger?: number }> = ({ openNewTrigger }) => {
  const { data, language, saveItem, toggleItemActive, adjustStock } = useShop();
  const dict = getDict(language);
  const units = data.shop?.units || ['cft', 'ton', 'bag', 'piece', 'kg'];

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'low' | 'inactive' | 'all'>('active');
  const [editItem, setEditItem] = useState<Item | null>(null);
  const [showForm, setShowForm] = useState(Boolean(openNewTrigger));
  const [adjustItem, setAdjustItem] = useState<Item | null>(null);
  const [historyItem, setHistoryItem] = useState<Item | null>(null);
  const [confirmToggle, setConfirmToggle] = useState<Item | null>(null);

  // Form states
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('Aggregates');
  const [unit, setUnit] = useState(units[0] || 'cft');
  const [sellPrice, setSellPrice] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [openingQty, setOpeningQty] = useState('');
  const [lowLevel, setLowLevel] = useState('10');
  const [notes, setNotes] = useState('');
  const [formErr, setFormErr] = useState('');

  // Adjust states
  const [adjChange, setAdjChange] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjErr, setAdjErr] = useState('');
  const { isBusy, run } = useBusyAction();

  const openAdd = () => {
    setEditItem(null);
    setName('');
    setSku('');
    setCategory('General');
    setUnit(units[0] || 'cft');
    setSellPrice('');
    setCostPrice('');
    setOpeningQty('0');
    setLowLevel(String(data.shop?.defaultLowStockLevel ?? 10));
    setNotes('');
    setFormErr('');
    setShowForm(true);
  };

  const openEdit = (item: Item) => {
    setEditItem(item);
    setName(item.name);
    setSku(item.sku || '');
    setCategory(item.category || 'General');
    setUnit(item.unit);
    setSellPrice(String(item.sellPrice));
    setCostPrice(String(item.costPrice));
    setOpeningQty(String(item.qty));
    setLowLevel(String(item.lowLevel));
    setNotes(item.notes);
    setFormErr('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFormErr('Product name is required.');
    const sell = Number(sellPrice);
    const cost = Number(costPrice || 0);
    if (!Number.isFinite(sell) || sell < 0) return setFormErr('Enter a valid selling rate.');
    if (!Number.isFinite(cost) || cost < 0) return setFormErr('Enter a valid purchase rate.');
    await run('save-product', () => {
      saveItem({
        id: editItem?.id,
        name,
        sku,
        category,
        unit,
        sellPrice: sell,
        costPrice: cost,
        openingQty: editItem ? undefined : Number(openingQty || 0),
        lowLevel: Number(lowLevel || 0),
        notes,
      });
      setShowForm(false);
    });
  };

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustItem) return;
    if (!Number.isFinite(Number(adjChange)) || Number(adjChange) === 0) {
      setAdjErr('Enter a non-zero quantity change.');
      return;
    }
    if (!adjReason.trim()) {
      setAdjErr('Enter a reason for this stock adjustment.');
      return;
    }
    await run('adjust-stock', () => {
      const res = adjustStock(adjustItem.id, Number(adjChange), adjReason);
      if (!res.ok) {
        setAdjErr(res.error || 'Could not adjust stock.');
        return;
      }
      setAdjustItem(null);
      setAdjChange('');
      setAdjReason('');
      setAdjErr('');
    });
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((i) => {
      if (statusFilter === 'active' && !i.active) return false;
      if (statusFilter === 'inactive' && i.active) return false;
      if (statusFilter === 'low' && (!i.active || i.qty > i.lowLevel)) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        (i.sku || '').toLowerCase().includes(q) ||
        (i.category || '').toLowerCase().includes(q)
      );
    });
  }, [data.items, search, statusFilter]);

  const totals = useMemo(() => {
    const active = data.items.filter((i) => i.active);
    return {
      count: active.length,
      costVal: roundMoney(active.reduce((s, i) => s + Math.max(0, i.qty) * i.costPrice, 0)),
      sellVal: roundMoney(active.reduce((s, i) => s + Math.max(0, i.qty) * i.sellPrice, 0)),
    };
  }, [data.items]);

  const movementsForSelected = historyItem
    ? data.stockMovements.filter((m) => m.itemId === historyItem.id)
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={dict.nav.products}
        subtitle="Manage stock, rates, low-stock alerts, and every quantity change with a reason."
        action={
          <Button onClick={openAdd}>
            <Plus className="w-5 h-5" />
            Add Product
          </Button>
        }
      />

      {/* Valuation Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        <Card className="p-4">
          <p className="text-[13px] font-medium text-[#64748B]">Active products</p>
          <p className="text-[24px] font-mono font-bold tabular-nums text-[#172033] mt-1">{totals.count}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] font-medium text-[#64748B]">Stock value at cost</p>
          <p className="text-[24px] font-mono font-bold tabular-nums text-[#172033] mt-1">{formatINR(totals.costVal)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[13px] font-medium text-[#64748B]">Stock value at selling price</p>
          <p className="text-[24px] font-mono font-bold tabular-nums text-[#15803D] mt-1">{formatINR(totals.sellVal)}</p>
        </Card>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            className={`${inputClass} pl-10`}
            placeholder="Search products, SKU, or category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px] shrink-0 overflow-x-auto">
          {([
            { id: 'active', label: 'Active' },
            { id: 'low', label: 'Low Stock' },
            { id: 'inactive', label: 'Inactive' },
            { id: 'all', label: 'All' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 h-9 rounded-lg text-[13px] font-semibold whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B] hover:text-[#172033]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Package className="w-6 h-6" />}
          title="No products match your view"
          description="Add your shop items (sand, gravel, bricks, cement, seeds, etc.) to track stock and make fast bills."
          action={<Button onClick={openAdd}>Add First Product</Button>}
        />
      ) : (
        <>
          {/* Desktop Table */}
          <Card className="hidden lg:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-[15px]">
                <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] text-[13px]">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">Product</th>
                    <th className="py-3 px-4 text-right font-semibold">Available Qty</th>
                    <th className="py-3 px-4 text-right font-semibold">Cost Rate</th>
                    <th className="py-3 px-4 text-right font-semibold">Sell Rate</th>
                    <th className="py-3 px-4 text-left font-semibold">Status</th>
                    <th className="py-3 px-4 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filtered.map((item) => {
                    const tone = !item.active
                      ? 'muted'
                      : item.qty < 0
                        ? 'danger'
                        : item.qty === 0
                          ? 'danger'
                          : item.qty <= item.lowLevel
                            ? 'warning'
                            : 'success';
                    const statusLabel = !item.active
                      ? 'Inactive'
                      : item.qty < 0
                        ? 'Below zero'
                        : item.qty === 0
                          ? 'Out of stock'
                          : item.qty <= item.lowLevel
                            ? 'Low stock'
                            : 'In stock';
                    return (
                      <tr key={item.id} className="hover:bg-[#F8FAFC]">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-[#172033]">{item.name}</p>
                          <p className="text-[13px] text-[#64748B]">
                            {[item.category, item.sku].filter(Boolean).join(' · ')}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatNumber(item.qty)} {item.unit}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums whitespace-nowrap text-[#64748B]">
                          {formatINR(item.costPrice)}/{item.unit}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                          {formatINR(item.sellPrice)}/{item.unit}
                        </td>
                        <td className="py-3.5 px-4">
                          <StatusText tone={tone} label={statusLabel} />
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-2">
                            <Button variant="secondary" size="sm" onClick={() => { setAdjustItem(item); setAdjErr(''); setAdjChange(''); setAdjReason(''); }}>
                              <SlidersHorizontal className="w-4 h-4" />
                              Adjust
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setHistoryItem(item)} aria-label={`Movement history for ${item.name}`}>
                              <History className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => openEdit(item)}>
                              Edit
                            </Button>
                            <Button variant="ghost" size="sm" onClick={() => setConfirmToggle(item)}>
                              {item.active ? 'Hide' : 'Restore'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile & Tablet Cards */}
          <div className="lg:hidden space-y-3">
            {filtered.map((item) => {
              const isLow = item.active && item.qty <= item.lowLevel;
              return (
                <Card key={item.id} className="cv-auto p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-bold text-[#172033]">{item.name}</h3>
                      <p className="text-[13px] text-[#64748B]">
                        {[item.category, item.sku].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <StatusText
                      tone={!item.active ? 'muted' : item.qty <= 0 ? 'danger' : isLow ? 'warning' : 'success'}
                      label={!item.active ? 'Inactive' : item.qty < 0 ? 'Below zero' : item.qty === 0 ? 'Out of stock' : isLow ? 'Low stock' : 'In stock'}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#F1F5F9] text-[13px]">
                    <div>
                      <span className="text-[#64748B] block">In Stock</span>
                      <span className="font-mono font-bold text-[#172033] tabular-nums">{formatNumber(item.qty)} {item.unit}</span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Cost</span>
                      <span className="font-mono font-medium text-[#475569] tabular-nums">{formatINR(item.costPrice, false)}/{item.unit}</span>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Sell</span>
                      <span className="font-mono font-bold text-[#172033] tabular-nums">{formatINR(item.sellPrice, false)}/{item.unit}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Button variant="secondary" size="sm" className="flex-1" onClick={() => { setAdjustItem(item); setAdjErr(''); setAdjChange(''); setAdjReason(''); }}>
                      Adjust Stock
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setHistoryItem(item)}>
                      History
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => openEdit(item)}>
                      Edit
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Add/Edit Modal */}
      <Modal open={showForm} title={editItem ? 'Edit Product' : 'Add Product'} onClose={() => setShowForm(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <Field label="Product Name" required htmlFor="prod-name">
            <input id="prod-name" className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g., River Sand" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category" htmlFor="prod-cat">
              <input id="prod-cat" className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Aggregates" />
            </Field>
            <Field label="SKU (optional)" htmlFor="prod-sku">
              <input id="prod-sku" className={inputClass} value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SND-01" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Unit" required htmlFor="prod-unit">
              <select id="prod-unit" className={inputClass} value={unit} onChange={(e) => setUnit(e.target.value)}>
                {units.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </Field>
            <Field label="Low-Stock Alert At" htmlFor="prod-low">
              <input id="prod-low" type="number" step="any" className={`${inputClass} font-mono tabular-nums`} value={lowLevel} onChange={(e) => setLowLevel(e.target.value)} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={`Sell Rate (₹/${unit})`} required htmlFor="prod-sell">
              <input id="prod-sell" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={sellPrice} onChange={(e) => setSellPrice(e.target.value)} />
            </Field>
            <Field label={`Cost Rate (₹/${unit})`} htmlFor="prod-cost">
              <input id="prod-cost" type="number" step="any" min="0" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
            </Field>
          </div>
          {!editItem && (
            <Field label={`Opening Quantity (${unit})`} htmlFor="prod-open" hint="To change stock later, use Adjust Stock with a reason.">
              <input id="prod-open" type="number" step="any" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={openingQty} onChange={(e) => setOpeningQty(e.target.value)} />
            </Field>
          )}
          <Field label="Notes" htmlFor="prod-notes">
            <textarea id="prod-notes" className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {formErr && <p className="text-[14px] text-[#B91C1C] font-medium">{formErr}</p>}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button variant="secondary" className="flex-1" disabled={isBusy('save-product')} onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="submit" size="lg" className="flex-1" loading={isBusy('save-product')} loadingText="Saving...">Save Product</Button>
          </div>
        </form>
      </Modal>

      {/* Adjust Stock Modal */}
      <Modal
        open={Boolean(adjustItem)}
        title={`Adjust Stock: ${adjustItem?.name || ''}`}
        subtitle={`Current stock: ${formatNumber(adjustItem?.qty || 0)} ${adjustItem?.unit || ''}`}
        onClose={() => { if (!isBusy('adjust-stock')) setAdjustItem(null); }}
      >
        <form onSubmit={handleAdjust} className="space-y-4">
          <Field
            label={`Change Quantity (${adjustItem?.unit || ''})`}
            required
            htmlFor="adj-qty"
            hint="Use positive number to add (e.g. +5) or negative to subtract (e.g. -2)."
          >
            <input id="adj-qty" type="number" step="any" inputMode="decimal" className={`${inputClass} font-mono tabular-nums`} value={adjChange} onChange={(e) => setAdjChange(e.target.value)} placeholder="e.g. 5 or -2" />
          </Field>
          <Field label="Reason (required)" required htmlFor="adj-reason">
            <input id="adj-reason" className={inputClass} value={adjReason} onChange={(e) => setAdjReason(e.target.value)} placeholder="e.g., Counted stock, found 3 extra bags" />
          </Field>
          {adjErr && <p className="text-[14px] text-[#B91C1C] font-medium">{adjErr}</p>}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button variant="secondary" className="flex-1" disabled={isBusy('adjust-stock')} onClick={() => setAdjustItem(null)}>Cancel</Button>
            <Button type="submit" size="lg" className="flex-1" loading={isBusy('adjust-stock')} loadingText="Saving...">Save Adjustment</Button>
          </div>
        </form>
      </Modal>

      {/* Movement History Modal */}
      <Modal
        open={Boolean(historyItem)}
        title={`Stock History: ${historyItem?.name || ''}`}
        subtitle={`Every movement for this item (${movementsForSelected.length})`}
        onClose={() => setHistoryItem(null)}
        wide
      >
        {movementsForSelected.length === 0 ? (
          <p className="text-[15px] text-[#64748B] py-4">No movements recorded yet.</p>
        ) : (
          <div className="divide-y divide-[#F1F5F9]">
            {movementsForSelected.map((m) => (
              <div key={m.id} className="py-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-[15px] font-semibold text-[#172033] capitalize">{m.type} · {m.reason}</p>
                  <p className="text-[13px] text-[#64748B]">{formatDate(m.date)} · {m.createdBy}</p>
                </div>
                <span className={`text-[15px] font-mono font-bold tabular-nums whitespace-nowrap ${m.change >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'}`}>
                  {m.change >= 0 ? '+' : ''}{formatNumber(m.change)} {historyItem?.unit}
                </span>
              </div>
            ))}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmToggle)}
        title={confirmToggle?.active ? 'Deactivate Product?' : 'Restore Product?'}
        description={
          confirmToggle?.active
            ? `"${confirmToggle.name}" will be hidden from new bills, but all past bills and stock history remain untouched.`
            : `"${confirmToggle?.name}" will become available again for new sales and purchases.`
        }
        confirmLabel={confirmToggle?.active ? 'Deactivate' : 'Restore'}
        danger={confirmToggle?.active}
        onConfirm={() => { if (confirmToggle) toggleItemActive(confirmToggle.id); }}
        onClose={() => setConfirmToggle(null)}
      />
    </div>
  );
};
