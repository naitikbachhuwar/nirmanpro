import React, { useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import type { Bill, PrintFormat, ShopProfile } from '../types/shop';
import { getDict } from '../lib/i18n';
import { useShop } from '../lib/store';
import { buildWhatsAppBillUrl, formatDate, formatINR, formatNumber } from '../lib/format';
import { downloadPngBlob, openExternalLink, renderBillImageBlob, sendImageToWhatsApp } from '../lib/billImage';
import { isValidIndianMobile, type BillPaymentStatus } from '../lib/shopLogic';
import { Button, Modal, WhatsAppIcon } from './ui';

export const InvoiceSheet: React.FC<{
  shop: ShopProfile;
  bill: Bill;
  format: PrintFormat;
  paymentStatus?: BillPaymentStatus;
}> = ({ shop, bill, format, paymentStatus }) => {
  const dict = getDict(shop.language);
  const isThermal = format === 'thermal';
  const minRows = isThermal ? 0 : 6;
  const blankCount = Math.max(0, minRows - bill.lines.length);

  return (
    <div
      className={`bg-white border border-[#CBD5E1] text-[#111827] mx-auto ${
        isThermal ? 'max-w-[80mm] p-3 text-[12px] print-thermal' : 'max-w-[760px] p-6 sm:p-8 text-[14px]'
      }`}
    >
      {/* Authentic Marathi/Shop Bill Header — Red bar, independent of NirmanPro brand */}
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
      </div>

      {bill.status === 'cancelled' && (
        <div className="my-2 border-2 border-[#B91C1C] text-[#B91C1C] font-bold text-center py-1.5 text-[14px]">
          CANCELLED BILL {bill.cancelReason ? `— ${bill.cancelReason}` : ''}
        </div>
      )}

      {/* Bill Meta */}
      <div className="mt-2 pt-2 border-t border-b border-[#111827]/25 py-2 flex flex-wrap items-center justify-between gap-2 text-[13px]">
        <div className="inline-flex items-center gap-1.5">
          <span className="font-semibold">{dict.bill.billNo}</span>
          <span className="font-mono font-bold tabular-nums">{bill.no}</span>
        </div>
        <div className="inline-flex items-center gap-1.5">
          <span className="font-semibold">{dict.bill.dateLabel}</span>
          <span className="font-mono tabular-nums">{formatDate(bill.date)}</span>
        </div>
      </div>

      <div className="py-2 border-b border-[#111827]/25 text-[14px]">
        <span className="font-semibold">{dict.bill.customerPrefix} </span>
        <span className="font-medium">{bill.customerName}</span>
        {bill.customerPhone && <span className="text-[#4B5563] text-[12px] ml-2 tabular-nums">({bill.customerPhone})</span>}
      </div>

      {/* Items Table */}
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse border border-[#374151]">
          <thead>
            <tr className="bg-[#FEF2F2] text-[#7F1D1D]">
              <th className="border border-[#374151] px-2 py-1.5 text-center w-10">{dict.bill.sr}</th>
              <th className="border border-[#374151] px-2 py-1.5 text-left">{dict.bill.desc}</th>
              <th className="border border-[#374151] px-2 py-1.5 text-right">{dict.bill.qty}</th>
              <th className="border border-[#374151] px-2 py-1.5 text-right">{dict.bill.rate}</th>
              <th className="border border-[#374151] px-2 py-1.5 text-right">{dict.bill.amount}</th>
            </tr>
          </thead>
          <tbody>
            {bill.lines.map((l, idx) => (
              <tr key={idx}>
                <td className="border border-[#374151] px-2 py-1.5 text-center tabular-nums">{idx + 1}</td>
                <td className="border border-[#374151] px-2 py-1.5 font-medium">{l.name}</td>
                <td className="border border-[#374151] px-2 py-1.5 text-right tabular-nums whitespace-nowrap">
                  {formatNumber(l.qty)} {!isThermal && l.unit}
                </td>
                <td className="border border-[#374151] px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatNumber(l.rate, 2)}
                </td>
                <td className="border border-[#374151] px-2 py-1.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                  {formatNumber(l.amount, 2)}
                </td>
              </tr>
            ))}
            {Array.from({ length: blankCount }).map((_, idx) => (
              <tr key={`blank-${idx}`}>
                <td className="border border-[#374151] px-2 py-2.5">&nbsp;</td>
                <td className="border border-[#374151] px-2 py-2.5">&nbsp;</td>
                <td className="border border-[#374151] px-2 py-2.5">&nbsp;</td>
                <td className="border border-[#374151] px-2 py-2.5">&nbsp;</td>
                <td className="border border-[#374151] px-2 py-2.5">&nbsp;</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Totals & Payment Split (Strictly NO GST) */}
      <div className="mt-3 flex flex-col sm:flex-row sm:justify-between gap-3">
        <div className="flex-1 text-[13px] space-y-1">
          {bill.notes && (
            <p>
              <span className="font-semibold">{dict.bill.noteLabel}: </span>
              <span>{bill.notes}</span>
            </p>
          )}
          <div className="pt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px] tabular-nums">
            <span>
              <strong>{dict.bill.cashPaid}:</strong> {formatINR(bill.cash)}
            </span>
            <span>
              <strong>{dict.bill.upiPaid}:</strong> {formatINR(bill.upi)}
            </span>
            <span className={bill.udhar > 0 ? 'text-[#B91C1C] font-semibold' : ''}>
              <strong>{dict.bill.udharBal}:</strong> {formatINR(bill.udhar)}
            </span>
          </div>
        </div>
        <div className={`${isThermal ? 'w-full' : 'w-full sm:w-auto sm:min-w-[224px] max-w-full'} space-y-1 text-[14px]`}>
          {bill.discount > 0 && (
            <>
              <div className="flex flex-wrap justify-between gap-x-4 items-baseline">
                <span>{dict.bill.subtotal}</span>
                <span className="font-mono tabular-nums break-words">{formatINR(bill.subtotal)}</span>
              </div>
              <div className="flex flex-wrap justify-between gap-x-4 items-baseline text-[#15803D]">
                <span>{dict.bill.discount}</span>
                <span className="font-mono tabular-nums break-words">-{formatINR(bill.discount)}</span>
              </div>
            </>
          )}
          <div className="flex flex-wrap justify-between gap-x-4 items-baseline font-bold text-[16px] pt-1.5 border-t-2 border-[#111827]">
            <span>{dict.bill.grandTotal}</span>
            <span className="font-mono tabular-nums break-words">{formatINR(bill.total)}</span>
          </div>
          {paymentStatus && paymentStatus.settledLater > 0.009 && bill.status === 'active' && (
            <div className="pt-1.5 border-t border-dashed border-[#94A3B8] space-y-0.5 text-[13px]">
              <div className="flex flex-wrap justify-between gap-x-4 items-baseline text-[#15803D] font-semibold">
                <span>Due Paid Later</span>
                <span className="font-mono tabular-nums">{formatINR(paymentStatus.settledLater)}</span>
              </div>
              <div className={`flex flex-wrap justify-between gap-x-4 items-baseline font-bold ${paymentStatus.remainingUdhar > 0.009 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                <span>Updated Udhar Due</span>
                <span className="font-mono tabular-nums">
                  {paymentStatus.remainingUdhar > 0.009 ? formatINR(paymentStatus.remainingUdhar) : '₹0.00 (Settled)'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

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

export const InvoicePreviewModal: React.FC<{
  shop: ShopProfile;
  bill: Bill | null;
  paymentStatus?: BillPaymentStatus;
  onClose: () => void;
}> = ({ shop, bill, paymentStatus, onClose }) => {
  const { notify } = useShop();
  const [format, setFormat] = useState<PrintFormat>(shop.defaultPrintFormat || 'a4');
  const [confirmWa, setConfirmWa] = useState(false);
  const [busyAction, setBusyAction] = useState<'wa' | 'png' | null>(null);
  if (!bill) return null;
  const sendingImg = busyAction !== null;
  const dict = getDict(shop.language);
  const waUrl = buildWhatsAppBillUrl(shop, bill);
  const hasValidPhone = isValidIndianMobile(bill.customerPhone);
  const imageFileName = `Bill-${bill.no.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;

  const handleSendWhatsAppImage = async () => {
    if (sendingImg) return;
    setBusyAction('wa');
    try {
      const blob = await renderBillImageBlob(shop, bill, paymentStatus);
      const res = await sendImageToWhatsApp({
        blob,
        filename: imageFileName,
        title: `Bill #${bill.no} - ${shop.name}`,
        text: `Bill #${bill.no} for ${bill.customerName} (${formatINR(bill.total)})`,
        phone: bill.customerPhone,
      });
      if (!res.ok) return;
      if (res.method === 'clipboard_and_chat') {
        notify(`Bill image copied & downloaded (${imageFileName}) — paste (Ctrl+V) in WhatsApp.`, 'success');
      } else if (res.method === 'download_and_chat') {
        notify(`Bill image downloaded (${imageFileName}) — attach it in WhatsApp.`, 'info');
      } else {
        notify('Bill image shared.', 'success');
      }
      setConfirmWa(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create bill image.', 'danger');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPng = async () => {
    if (sendingImg) return;
    setBusyAction('png');
    try {
      const blob = await renderBillImageBlob(shop, bill, paymentStatus);
      downloadPngBlob(imageFileName, blob);
      notify(`Saved ${imageFileName}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create bill image.', 'danger');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0F172A]/50 flex items-center justify-center p-2 sm:p-4">
      <div className="w-full max-w-4xl bg-[#F5F7FB] rounded-2xl border border-[#E2E8F0] max-h-[94vh] flex flex-col">
        <div className="bg-white rounded-t-2xl border-b border-[#E2E8F0] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2">
            <h2 className="text-[18px] font-bold text-[#172033]">Bill #{bill.no}</h2>
            <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-lg ml-2">
              <button
                type="button"
                onClick={() => setFormat('a4')}
                className={`px-3 h-8 rounded-md text-[13px] font-semibold cursor-pointer ${
                  format === 'a4' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B]'
                }`}
              >
                {dict.bill.a4}
              </button>
              <button
                type="button"
                onClick={() => setFormat('thermal')}
                className={`px-3 h-8 rounded-md text-[13px] font-semibold cursor-pointer ${
                  format === 'thermal' ? 'bg-white text-[#2563EB] shadow-sm' : 'text-[#64748B]'
                }`}
              >
                {dict.bill.thermal}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              {dict.common.print}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="!bg-[#15803D] hover:!bg-[#166534] !text-white !border-[#15803D]"
              onClick={() => setConfirmWa(true)}
            >
              <WhatsAppIcon className="w-4 h-4" />
              {dict.common.whatsapp}
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="w-10 h-10 rounded-[10px] border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#172033] flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 print-only-area">
          <InvoiceSheet shop={shop} bill={bill} format={format} paymentStatus={paymentStatus} />
        </div>
      </div>

      <Modal
        open={confirmWa}
        title={hasValidPhone ? `Send Bill #${bill.no} to ${bill.customerName}` : `Send Bill #${bill.no} on WhatsApp`}
        subtitle={
          hasValidPhone
            ? `Customer mobile: ${bill.customerPhone}`
            : `No valid 10-digit mobile number saved for ${bill.customerName}. You can choose the contact in WhatsApp.`
        }
        onClose={() => !sendingImg && setConfirmWa(false)}
      >
        <div className="space-y-3">
          <Button
            size="lg"
            loading={busyAction === 'wa'}
            loadingText="Preparing Bill Image..."
            disabled={sendingImg}
            onClick={handleSendWhatsAppImage}
            className="w-full !bg-[#15803D] hover:!bg-[#166534] !text-white"
          >
            <WhatsAppIcon className="w-5 h-5" />
            Send Bill Image on WhatsApp
          </Button>
          <p className="text-[13px] text-[#64748B] leading-relaxed">
            Sends a crisp image of Bill #{bill.no} via WhatsApp on mobile, or copies &amp; saves the image and opens the customer&apos;s WhatsApp chat on desktop so you can paste or attach it.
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
              Save Bill PNG
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
