import React, { useMemo, useState } from 'react';
import { CheckCircle2, MessageCircle, Plus, Tractor, Wrench } from 'lucide-react';
import type { Bill, Rental } from '../types/shop';
import { useShop } from '../lib/store';
import { getDict } from '../lib/i18n';
import { buildWhatsAppBillUrl, formatDateTime, formatINR, formatNumber, toLocalDateTimeInput } from '../lib/format';
import { calculateRentalHours, isMachineBusy, roundMoney } from '../lib/shopLogic';
import { InvoicePreviewModal } from './InvoicePreview';
import { Button, Card, EmptyState, Field, inputClass, MicroGuide, Modal, PageHeader, StatusText, textareaClass, useBusyAction } from './ui';

export const RentalsView: React.FC<{ openNewTrigger?: number }> = ({ openNewTrigger }) => {
  const { data, language, saveMachine, toggleMachineRepair, startRental, endRentalAndBill, notify } = useShop();
  const dict = getDict(language);

  const [tab, setTab] = useState<'active' | 'machines' | 'history'>('active');
  const [showAddMachine, setShowAddMachine] = useState(false);
  const [showStart, setShowStart] = useState(Boolean(openNewTrigger));
  const [endingRental, setEndingRental] = useState<Rental | null>(null);
  const [previewBill, setPreviewBill] = useState<Bill | null>(null);

  // Add machine form
  const [mName, setMName] = useState('');
  const [mType, setMType] = useState('JCB');
  const [mRate, setMRate] = useState('');
  const [mNotes, setMNotes] = useState('');

  // Start rental form
  const freeMachines = data.machines.filter((m) => m.active && m.maintenance === 'ok' && !isMachineBusy(m.id, data.rentals));
  const activeCustomers = data.customers.filter((c) => c.active && !c.mergedInto);
  const [machineId, setMachineId] = useState(freeMachines[0]?.id || '');
  const [customerId, setCustomerId] = useState(activeCustomers[0]?.id || '');
  const [rate, setRate] = useState(freeMachines[0] ? String(freeMachines[0].ratePerHour) : '');
  const [workLocation, setWorkLocation] = useState('');
  const [startAt, setStartAt] = useState(toLocalDateTimeInput());
  const [meterStart, setMeterStart] = useState('');
  const [notes, setNotes] = useState('');
  const [startErr, setStartErr] = useState('');

  // End rental form
  const [endAt, setEndAt] = useState(toLocalDateTimeInput());
  const [meterEnd, setMeterEnd] = useState('');
  const [extraCharges, setExtraCharges] = useState('0');
  const [cash, setCash] = useState('');
  const [upi, setUpi] = useState('');
  const [endNotes, setEndNotes] = useState('');
  const [endErr, setEndErr] = useState('');
  const { isBusy, run } = useBusyAction();

  const openRentals = data.rentals.filter((r) => r.status === 'open');
  const closedRentals = data.rentals.filter((r) => r.status !== 'open');

  const endPreview = useMemo(() => {
    if (!endingRental) return { hours: 0, total: 0, basis: 'time' as const };
    const calc = calculateRentalHours({
      startAt: endingRental.startAt,
      endAt,
      meterStart: endingRental.meterStart,
      meterEnd: meterEnd !== '' ? Number(meterEnd) : undefined,
    });
    const total = roundMoney(calc.hours * endingRental.rate + Number(extraCharges || 0));
    return { ...calc, total };
  }, [endingRental, endAt, meterEnd, extraCharges]);

  const handleOpenStart = () => {
    const f = data.machines.filter((m) => m.active && m.maintenance === 'ok' && !isMachineBusy(m.id, data.rentals));
    setMachineId(f[0]?.id || '');
    setRate(f[0] ? String(f[0].ratePerHour) : '');
    setCustomerId(activeCustomers[0]?.id || '');
    setStartAt(toLocalDateTimeInput());
    setWorkLocation('');
    setMeterStart('');
    setNotes('');
    setStartErr('');
    setShowStart(true);
  };

  const handleSaveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mName.trim() || !Number(mRate)) return;
    await run('save-machine', () => {
      saveMachine({ name: mName, machineType: mType, ratePerHour: Number(mRate), notes: mNotes });
      setMName('');
      setMRate('');
      setMNotes('');
      setShowAddMachine(false);
    });
  };

  const handleStartRental = async (e: React.FormEvent) => {
    e.preventDefault();
    await run('start-rental', () => {
      const res = startRental({
        machineId,
        customerId,
        rate: Number(rate),
        workLocation,
        startAt: new Date(startAt).toISOString(),
        meterStart: meterStart !== '' ? Number(meterStart) : undefined,
        notes,
      });
      if (!res.ok) return setStartErr(res.error);
      setShowStart(false);
      setTab('active');
    });
  };

  const handleEndRental = async (alsoWhatsApp: boolean) => {
    if (!endingRental) return;
    const key = alsoWhatsApp ? 'end-rental-wa' : 'end-rental';
    await run(key, () => {
      const res = endRentalAndBill({
        rentalId: endingRental.id,
        endAt: new Date(endAt).toISOString(),
        meterEnd: meterEnd !== '' ? Number(meterEnd) : undefined,
        extraCharges: Number(extraCharges || 0),
        cash: Number(cash || 0),
        upi: Number(upi || 0),
        notes: endNotes,
      });
      if (!res.ok) {
        setEndErr(res.error);
        return;
      }
      const createdBill = res.bill;
      setEndingRental(null);
      setPreviewBill(createdBill);
      if (alsoWhatsApp && data.shop) {
        notify('Bill created. Tap "Send on WhatsApp" in the bill preview to share it.', 'success');
        void buildWhatsAppBillUrl(data.shop, createdBill);
      }
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={dict.nav.rentals}
        subtitle="Rent out JCB, tractors, and machines. Ending a rental makes exactly one bill (even across two phones)."
        action={
          <>
            <Button variant="secondary" onClick={() => setShowAddMachine(true)}>
              <Plus className="w-4 h-4" />
              Add Machine
            </Button>
            <Button onClick={handleOpenStart}>
              <Tractor className="w-5 h-5" />
              Start Rental
            </Button>
          </>
        }
      />

      <MicroGuide storageKey="rentals" title="How rentals stay accurate" steps={dict.guides.rentals} />

      <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-[10px] w-fit">
        {([
          { id: 'active', label: `Out Now (${openRentals.length})` },
          { id: 'machines', label: `Machines (${data.machines.length})` },
          { id: 'history', label: `Past Rentals (${closedRentals.length})` },
        ] as const).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 h-9 rounded-lg text-[13px] font-semibold cursor-pointer ${
              tab === t.id ? 'bg-[#EFF6FF] text-[#2563EB]' : 'text-[#64748B]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'active' && (
        openRentals.length === 0 ? (
          <EmptyState
            icon={<Tractor className="w-6 h-6" />}
            title="No machines out right now"
            description="All ready machines are available. Start a new booking when a customer rents a JCB or tractor."
            action={<Button onClick={handleOpenStart}>Start a Rental</Button>}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {openRentals.map((r) => (
              <Card key={r.id} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[19px] font-bold text-[#172033]">{r.machineName}</h3>
                      <p className="text-[15px] font-semibold text-[#2563EB] mt-0.5">{r.customerName}</p>
                    </div>
                    <StatusText tone="warning" label="Out on rent" />
                  </div>
                  <div className="mt-3 text-[14px] text-[#475569] space-y-1 tabular-nums">
                    <p><strong>Started:</strong> {formatDateTime(r.startAt)}</p>
                    <p><strong>Rate:</strong> {formatINR(r.rate)}/hour {r.workLocation ? `· Site: ${r.workLocation}` : ''}</p>
                    {typeof r.meterStart === 'number' && <p><strong>Start meter:</strong> {formatNumber(r.meterStart)}</p>}
                  </div>
                </div>
                <Button
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    setEndingRental(r);
                    setEndAt(toLocalDateTimeInput());
                    setMeterEnd('');
                    setExtraCharges('0');
                    setCash('');
                    setUpi('');
                    setEndNotes(r.notes || '');
                    setEndErr('');
                  }}
                >
                  <CheckCircle2 className="w-5 h-5" />
                  END THIS RENTAL AND MAKE BILL
                </Button>
              </Card>
            ))}
          </div>
        )
      )}

      {tab === 'machines' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.machines.map((m) => {
            const busy = isMachineBusy(m.id, data.rentals);
            const machineExpenses = roundMoney(
              data.expenses.filter((e) => e.active && e.machineId === m.id).reduce((s, e) => s + e.amount, 0)
            );
            return (
              <Card key={m.id} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[18px] font-bold text-[#172033]">{m.name}</h3>
                    <StatusText
                      tone={m.maintenance === 'in_repair' ? 'danger' : busy ? 'warning' : 'success'}
                      label={m.maintenance === 'in_repair' ? 'In Repair' : busy ? 'On Rent' : 'Available'}
                    />
                  </div>
                  <p className="text-[14px] text-[#64748B] mt-1">{m.machineType} · {formatINR(m.ratePerHour)}/hour</p>
                  {machineExpenses > 0 && (
                    <p className="text-[13px] text-[#64748B] mt-2 tabular-nums">
                      Operating expenses logged: {formatINR(machineExpenses)}
                    </p>
                  )}
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={isBusy(`repair-${m.id}`)}
                  loadingText="Updating..."
                  onClick={() =>
                    void run(`repair-${m.id}`, () => {
                      const res = toggleMachineRepair(m.id);
                      if (!res.ok) notify(res.error || 'Cannot update machine.', 'warning');
                    })
                  }
                >
                  <Wrench className="w-4 h-4" />
                  {m.maintenance === 'ok' ? 'Mark In Repair' : 'Mark Ready to Rent'}
                </Button>
              </Card>
            );
          })}
        </div>
      )}

      {tab === 'history' && (
        closedRentals.length === 0 ? (
          <EmptyState icon={<Tractor className="w-6 h-6" />} title="No past rentals yet" description="Completed rentals appear here with hours, meter readings, and linked bill." />
        ) : (
          <div className="space-y-3">
            {closedRentals.map((r) => (
              <Card key={r.id} className="cv-auto p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[16px] text-[#172033]">{r.machineName} · {r.customerName}</p>
                  <p className="text-[13px] text-[#64748B] tabular-nums">
                    {formatDateTime(r.startAt)} → {formatDateTime(r.endAt)} ({formatNumber(r.hours || 0)} hrs)
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-[17px] tabular-nums">{formatINR(r.total || 0)}</span>
                  <StatusText tone={r.status === 'conflict' ? 'danger' : 'success'} label={r.status === 'conflict' ? 'Conflict' : 'Billed'} />
                </div>
              </Card>
            ))}
          </div>
        )
      )}

      {/* Add Machine Modal */}
      <Modal open={showAddMachine} title="Add Machine" onClose={() => { if (!isBusy('save-machine')) setShowAddMachine(false); }}>
        <form onSubmit={handleSaveMachine} className="space-y-4">
          <Field label="Machine Name" required><input className={inputClass} value={mName} onChange={(e) => setMName(e.target.value)} placeholder="e.g., JCB 3DX Excavator" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type"><input className={inputClass} value={mType} onChange={(e) => setMType(e.target.value)} placeholder="JCB / Tractor" /></Field>
            <Field label="Rate (₹/hour)" required><input type="number" min="0" step="any" className={`${inputClass} font-mono tabular-nums`} value={mRate} onChange={(e) => setMRate(e.target.value)} /></Field>
          </div>
          <Field label="Notes"><textarea className={textareaClass} value={mNotes} onChange={(e) => setMNotes(e.target.value)} /></Field>
          <Button type="submit" size="lg" className="w-full" loading={isBusy('save-machine')} loadingText="Saving machine...">Save Machine</Button>
        </form>
      </Modal>

      {/* Start Rental Modal */}
      <Modal open={showStart} title="Start Machine Rental" onClose={() => { if (!isBusy('start-rental')) setShowStart(false); }}>
        {freeMachines.length === 0 || activeCustomers.length === 0 ? (
          <p className="text-[15px] text-[#B45309] py-2">
            You need at least one available machine (not on rent or in repair) and one customer to start a rental.
          </p>
        ) : (
          <form onSubmit={handleStartRental} className="space-y-4">
            <Field label="Available Machine" required>
              <select
                className={inputClass}
                value={machineId}
                onChange={(e) => {
                  setMachineId(e.target.value);
                  const found = freeMachines.find((m) => m.id === e.target.value);
                  if (found) setRate(String(found.ratePerHour));
                }}
              >
                {freeMachines.map((m) => <option key={m.id} value={m.id}>{m.name} ({formatINR(m.ratePerHour, false)}/hr)</option>)}
              </select>
            </Field>
            <Field label="Customer" required>
              <select className={inputClass} value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                {activeCustomers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Rate (₹/hour)" required><input type="number" step="any" min="0" className={`${inputClass} font-mono tabular-nums`} value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
              <Field label="Start Meter (optional)"><input type="number" step="any" className={`${inputClass} font-mono tabular-nums`} value={meterStart} onChange={(e) => setMeterStart(e.target.value)} /></Field>
            </div>
            <Field label="Start Date & Time" required><input type="datetime-local" className={inputClass} value={startAt} onChange={(e) => setStartAt(e.target.value)} /></Field>
            <Field label="Work Location"><input className={inputClass} value={workLocation} onChange={(e) => setWorkLocation(e.target.value)} placeholder="Site / village name" /></Field>
            <Field label="Notes"><textarea className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            {startErr && <p className="text-[14px] text-[#B91C1C] font-medium">{startErr}</p>}
            <Button type="submit" size="lg" className="w-full" loading={isBusy('start-rental')} loadingText="Starting rental...">Start Rental</Button>
          </form>
        )}
      </Modal>

      {/* End Rental Modal */}
      <Modal
        open={Boolean(endingRental)}
        title={`End Rental: ${endingRental?.machineName || ''}`}
        subtitle={endingRental ? `Customer: ${endingRental.customerName} · Rate: ${formatINR(endingRental.rate)}/hr` : ''}
        onClose={() => { if (!isBusy()) setEndingRental(null); }}
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="End Date & Time" required><input type="datetime-local" className={inputClass} value={endAt} onChange={(e) => setEndAt(e.target.value)} /></Field>
            <Field label="End Meter (optional)"><input type="number" step="any" className={`${inputClass} font-mono tabular-nums`} value={meterEnd} onChange={(e) => setMeterEnd(e.target.value)} /></Field>
          </div>
          <div className="p-4 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-between">
            <div>
              <p className="text-[13px] text-[#1E3A8A] font-medium">Calculated ({endPreview.basis})</p>
              <p className="text-[20px] font-mono font-bold text-[#172033] tabular-nums">{formatNumber(endPreview.hours, 2)} hrs</p>
            </div>
            <div className="text-right">
              <p className="text-[13px] text-[#1E3A8A] font-medium">Total Bill</p>
              <p className="text-[22px] font-mono font-bold text-[#172033] tabular-nums">{formatINR(endPreview.total)}</p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <Field label="Extra (₹)"><input type="number" step="any" min="0" className={`${inputClass} font-mono tabular-nums`} value={extraCharges} onChange={(e) => setExtraCharges(e.target.value)} /></Field>
            <Field label="Cash (₹)"><input type="number" step="any" min="0" className={`${inputClass} font-mono tabular-nums`} value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0" /></Field>
            <Field label="UPI (₹)"><input type="number" step="any" min="0" className={`${inputClass} font-mono tabular-nums`} value={upi} onChange={(e) => setUpi(e.target.value)} placeholder="0" /></Field>
          </div>
          <p className="text-[13px] text-[#64748B] tabular-nums">
            Auto udhar: <strong>{formatINR(Math.max(0, endPreview.total - Number(cash || 0) - Number(upi || 0)))}</strong>
          </p>
          <Field label="Notes"><input className={inputClass} value={endNotes} onChange={(e) => setEndNotes(e.target.value)} /></Field>
          {endErr && <p className="text-[14px] text-[#B91C1C] font-medium">{endErr}</p>}
          <div className="flex flex-col gap-2.5 pt-2">
            <Button
              size="lg"
              className="w-full"
              loading={isBusy('end-rental')}
              loadingText="Creating bill..."
              disabled={isBusy('end-rental-wa')}
              onClick={() => void handleEndRental(false)}
            >
              End and Make Bill
            </Button>
            <Button
              size="lg"
              variant="secondary"
              className="w-full"
              loading={isBusy('end-rental-wa')}
              loadingText="Creating bill..."
              disabled={isBusy('end-rental')}
              onClick={() => void handleEndRental(true)}
            >
              <MessageCircle className="w-5 h-5 text-[#15803D]" />
              End, Make Bill &amp; Send on WhatsApp
            </Button>
          </div>
        </div>
      </Modal>

      {data.shop && <InvoicePreviewModal shop={data.shop} bill={previewBill} onClose={() => setPreviewBill(null)} />}
    </div>
  );
};
