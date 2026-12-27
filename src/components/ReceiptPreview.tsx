import React, { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { Bill, LedgerEntry, PrintFormat, ShopProfile } from '../types/shop';
import { getDict } from '../lib/i18n';
import { useShop } from '../lib/store';
import { buildWhatsAppReceiptUrl, formatDate, formatINR } from '../lib/format';
import { downloadPngBlob, openExternalLink, renderReceiptImageBlob, sendImageToWhatsApp } from '../lib/billImage';
import { computePaymentReceiptBreakdown, isValidIndianMobile, type PaymentReceiptBreakdown } from '../lib/shopLogic';
import { Button, Modal, WhatsAppIcon } from './ui';

export const PaymentReceiptSheet: React.FC<{
  shop: ShopProfile;
  customerName: string;
  customerPhone: string;
  entry: LedgerEntry;
  breakdown: PaymentReceiptBreakdown;
  format: PrintFormat;
}> = ({ shop, customerName, customerPhone, entry, breakdown, format }) => {
  const dict = getDict(shop.language);
  const isThermal = format === 'thermal';
  const modeLabel = (entry.mode || 'cash').toUpperCase();
  const receiptRef = entry.id.slice(0, 8).toUpperCase();

  return (
    <div
      className={`bg-white border border-[#CBD5E1] text-[#111827] mx-auto ${
        isThermal ? 'max-w-[80mm] p-3 text-[12px] print-thermal' : 'max-w-[760px] p-6 sm:p-8 text-[14px]'
      }`}
    >
      {/* Authentic Marathi/Shop Red Header */}
      <div className="text-center pb-2">
        <p className="text-[12px] font-semibold text-[#B91C1C] tracking-wide">{dict.bill.shri}</p>
        <div className="mt-1 bg-[#B91C1C] text-white px-4 py-2 rounded-sm">
          <h2 className={`${isThermal ? 'text-[18px]' : 'text-[26px]'} font-bold leading-tight`}>
            {shop.name || 'Shop Name'}
          </h2>
          {shop.tagline && <p className="text-[12px] opacity-95 mt-0.5">{shop.tagline}</p>}
        </div>
        {(shop.address || shop.city) && (
          <p className="text-[12px] text-[#374151] mt-1.5">
            {[shop.address, shop.city].filter(Boolean).join(', ')}
          </p>
        )}
        {(shop.phone1 || shop.phone2) && (
          <p className="text-[12px] font-semibold text-[#111827] tabular-nums">
            {dict.bill.mobNo} {[shop.phone1, shop.phone2].filter(Boolean).join(' / ')}
          </p>
        )}
        <div className="mt-2 inline-block border border-[#15803D] bg-[#F0FDF4] text-[#166534] font-bold text-[12px] px-3 py-1 rounded-sm tracking-wide">
          PAYMENT RECEIPT — DUE PAID
        </div>
      </div>

      {/* Receipt Meta */}
      <div className="mt-2 pt-2 border-t border-b border-[#111827]/25 py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <div className="inline-flex items-center gap-1.5">
          <span className="font-semibold">Receipt:</span>
          <span className="font-mono font-bold tabular-nums">#{receiptRef}</span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <span className="font-semibold">{dict.bill.dateLabel}</span>
          <span className="font-mono tabular-nums">{formatDate(entry.date)}</span>
        </div>
      </div>

      <div className="py-2 border-b border-[#111827]/25 text-[14px] flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-semibold">{dict.bill.customerPrefix} </span>
          <span className="font-medium break-words">{customerName}</span>
          {customerPhone && <span className="text-[#4B5563] text-[12px] ml-2 tabular-nums">({customerPhone})</span>}
        </div>
        <span className="text-[12px] font-bold px-2 py-0.5 rounded bg-[#F1F5F9] text-[#172033]">
          {modeLabel}
        </span>
      </div>

      {/* Settled Bills / Items Breakdown */}
      {breakdown.settledBills.length > 0 && (
        <div className="mt-3">
          <p className="text-[12px] font-bold text-[#374151] uppercase tracking-wide mb-1.5">
            Bills &amp; Items Settled
          </p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-[#374151] text-[13px]">
              <thead>
                <tr className="bg-[#FEF2F2] text-[#7F1D1D]">
                  <th className="border border-[#374151] px-2 py-1.5 text-left">Bill</th>
                  <th className="border border-[#374151] px-2 py-1.5 text-left">Items</th>
                  <th className="border border-[#374151] px-2 py-1.5 text-right">Paid</th>
                  <th className="border border-[#374151] px-2 py-1.5 text-right">Due Left</th>
                </tr>
              </thead>
              <tbody>
                {breakdown.settledBills.map((sb) => (
                  <tr key={sb.billId}>
                    <td className="border border-[#374151] px-2 py-1.5 font-mono font-semibold whitespace-nowrap">
                      #{sb.billNo}
                      <span className="block text-[11px] font-sans font-normal text-[#4B5563]">{formatDate(sb.billDate)}</span>
                    </td>
                    <td className="border border-[#374151] px-2 py-1.5 break-words">{sb.itemsSummary}</td>
                    <td className="border border-[#374151] px-2 py-1.5 text-right font-mono font-semibold text-[#15803D] tabular-nums whitespace-nowrap">
                      {formatINR(sb.amountApplied)}
                    </td>
                    <td className="border border-[#374151] px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                      {sb.remainingAfter > 0.009 ? formatINR(sb.remainingAfter) : 'Settled'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Balance Summary */}
      <div className="mt-4 p-3.5 rounded-sm bg-[#F8FAFC] border border-[#CBD5E1] space-y-1.5 text-[14px]">
        <div className="flex flex-wrap justify-between gap-x-4 items-baseline">
          <span className="text-[#4B5563]">Previous Due Balance</span>
          <span className="font-mono tabular-nums break-words">{formatINR(breakdown.previousBalance)}</span>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4 items-baseline text-[#15803D] font-bold text-[16px]">
          <span>Amount Paid Now ({modeLabel})</span>
          <span className="font-mono tabular-nums break-words">{formatINR(breakdown.paidNow)}</span>
        </div>
        <div className="flex flex-wrap justify-between gap-x-4 items-baseline font-bold text-[15px] pt-1.5 border-t border-[#94A3B8]">
          <span>Remaining Due Balance</span>
          <span className={`font-mono tabular-nums break-words ${breakdown.remainingBalance > 0.009 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
            {breakdown.remainingBalance > 0.009 ? formatINR(breakdown.remainingBalance) : '₹0.00 (Settled)'}
          </span>
        </div>
      </div>

      {entry.notes && (
        <p className="mt-3 text-[13px] break-words">
          <span className="font-semibold">{dict.bill.noteLabel}: </span>
          <span>{entry.notes}</span>
        </p>
      )}

      {/* Footer */}
      <div className="mt-5 pt-3 border-t border-[#CBD5E1] flex items-end justify-between text-[13px]">
        <p className="font-semibold text-[#B91C1C]">{dict.bill.thanks}</p>
        <div className="text-right">
          <p className="text-[#4B5563] text-[12px]">{dict.bill.forShop}</p>
          <p className="font-bold text-[#111827]">
            {shop.name}{shop.city ? `, ${shop.city}` : ''}
          </p>
        </div>
      </div>
    </div>
  );
};

export const PaymentReceiptModal: React.FC<{
  shop: ShopProfile;
  customerName: string;
  customerPhone: string;
  entry: LedgerEntry | null;
  bills: Bill[];
  customerLedger: LedgerEntry[];
  onClose: () => void;
}> = ({ shop, customerName, customerPhone, entry, bills, customerLedger, onClose }) => {
  const { notify } = useShop();
  const [format, setFormat] = useState<PrintFormat>(shop.defaultPrintFormat || 'a4');
  const [confirmWa, setConfirmWa] = useState(false);
  const [busyAction, setBusyAction] = useState<'wa' | 'png' | null>(null);
  if (!entry) return null;
  const sendingImg = busyAction !== null;

  const breakdown = computePaymentReceiptBreakdown(entry, bills, customerLedger);
  const receiptRef = entry.id.slice(0, 8).toUpperCase();
  const imageFileName = `Receipt-${receiptRef}.png`;
  const hasValidPhone = isValidIndianMobile(customerPhone);
  const waUrl = buildWhatsAppReceiptUrl(
    shop,
    customerName,
    customerPhone,
    entry.date,
    entry.mode || 'cash',
    breakdown.paidNow,
    breakdown.previousBalance,
    breakdown.remainingBalance,
    breakdown.settledBills,
    entry.notes
  );

  const handleSendWhatsAppImage = async () => {
    if (sendingImg) return;
    setBusyAction('wa');
    try {
      const blob = await renderReceiptImageBlob(shop, customerName, customerPhone, entry, breakdown);
      const res = await sendImageToWhatsApp({
        blob,
        filename: imageFileName,
        title: `Payment Receipt #${receiptRef} - ${shop.name}`,
        text: `Due Paid Receipt for ${customerName}: ${formatINR(breakdown.paidNow)} paid`,
        phone: customerPhone,
      });
      if (!res.ok) return;
      if (res.method === 'clipboard_and_chat') {
        notify(`Receipt image copied & downloaded (${imageFileName}) — paste (Ctrl+V) in WhatsApp.`, 'success');
      } else if (res.method === 'download_and_chat') {
        notify(`Receipt image downloaded (${imageFileName}) — attach it in WhatsApp.`, 'info');
      } else {
        notify('Receipt image shared.', 'success');
      }
      setConfirmWa(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create receipt image.', 'danger');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPng = async () => {
    if (sendingImg) return;
    setBusyAction('png');
    try {
      const blob = await renderReceiptImageBlob(shop, customerName, customerPhone, entry, breakdown);
      downloadPngBlob(imageFileName, blob);
      notify(`Saved ${imageFileName}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create receipt image.', 'danger');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/50 flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl w-full max-w-3xl max-h-[94vh] flex flex-col overflow-hidden border border-[#E2E8F0]">
        <div className="px-4 py-3 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setFormat('a4')}
              className={`px-3 h-8 rounded-md text-[13px] font-semibold cursor-pointer ${
                format === 'a4' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              A4 Sheet
            </button>
            <button
              type="button"
              onClick={() => setFormat('thermal')}
              className={`px-3 h-8 rounded-md text-[13px] font-semibold cursor-pointer ${
                format === 'thermal' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B]'
              }`}
            >
              80mm Thermal
            </button>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              Print Receipt
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="!bg-[#15803D] hover:!bg-[#166534] !text-white !border-[#15803D]"
              onClick={() => setConfirmWa(true)}
            >
              <WhatsAppIcon className="w-4 h-4" />
              WhatsApp
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close receipt preview"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-4 sm:p-6 overflow-y-auto flex-1 print-only-area">
          <PaymentReceiptSheet
            shop={shop}
            customerName={customerName}
            customerPhone={customerPhone}
            entry={entry}
            breakdown={breakdown}
            format={format}
          />
        </div>
      </div>

      <Modal
        open={confirmWa}
        title={hasValidPhone ? `Send Receipt #${receiptRef} to ${customerName}` : `Send Receipt #${receiptRef} on WhatsApp`}
        subtitle={
          hasValidPhone
            ? `Customer mobile: ${customerPhone}`
            : `No valid 10-digit mobile number saved for ${customerName}. You can choose the contact in WhatsApp.`
        }
        onClose={() => !sendingImg && setConfirmWa(false)}
      >
        <div className="space-y-3">
          <Button
            size="lg"
            loading={busyAction === 'wa'}
            loadingText="Preparing Receipt Image..."
            disabled={sendingImg}
            onClick={handleSendWhatsAppImage}
            className="w-full !bg-[#15803D] hover:!bg-[#166534] !text-white"
          >
            <WhatsAppIcon className="w-5 h-5" />
            Send Receipt Image on WhatsApp
          </Button>
          <p className="text-[13px] text-[#64748B] leading-relaxed">
            Sends a crisp image of Due Paid Receipt #{receiptRef} via WhatsApp on mobile, or copies &amp; saves the image and opens the customer&apos;s WhatsApp chat on desktop so you can paste or attach it.
          </p>
          <div className="pt-2 border-t border-[#F1F5F9] flex flex-col sm:flex-row gap-2">
            <Button
              variant="secondary"
              disabled={sendingImg}
              onClick={() => {
                openExternalLink(waUrl);
                setConfirmWa(false);
              }}
              className="flex-1"
            >
              <WhatsAppIcon className="w-4 h-4 text-[#15803D]" />
              Send Text Instead
            </Button>
            <Button
              variant="secondary"
              loading={busyAction === 'png'}
              loadingText="Saving PNG..."
              disabled={sendingImg}
              onClick={handleDownloadPng}
              className="flex-1"
            >
              <Download className="w-4 h-4" />
              Save Receipt PNG
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
