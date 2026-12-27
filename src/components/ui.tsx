import React, { useCallback, useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  CloudOff,
  HelpCircle,
  Info,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import type { SyncState } from '../types/shop';
import type { ToastMessage } from '../lib/store';

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12.04 2C6.51 2 2.02 6.49 2.02 12.02c0 1.77.46 3.5 1.34 5.02L2 22l5.09-1.33a9.98 9.98 0 0 0 4.95 1.31h.01c5.53 0 10.02-4.49 10.02-10.02C22.07 6.49 17.57 2 12.04 2Zm5.83 14.21c-.25.7-1.45 1.34-2.01 1.41-.51.07-1.16.1-1.87-.12-.43-.14-.99-.32-1.7-.63-2.99-1.29-4.94-4.31-5.09-4.51-.15-.2-1.22-1.62-1.22-3.09 0-1.47.77-2.19 1.04-2.49.27-.3.6-.37.8-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.85 2.07.92 2.22.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.17-.31.38-.45.51-.15.15-.3.31-.13.61.17.3.77 1.27 1.66 2.06 1.14 1.02 2.11 1.34 2.41 1.49.3.15.47.12.65-.07.17-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.35.07.12.07.72-.18 1.42Z" />
  </svg>
);

export function useBusyAction() {
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const busyRef = useRef<string | null>(null);

  const run = useCallback(
    async <T,>(key: string, fn: () => T | Promise<T>, minFeedbackMs = 220): Promise<T | undefined> => {
      if (busyRef.current !== null) return undefined;
      busyRef.current = key;
      setBusyKey(key);
      const start = Date.now();
      try {
        const result = await fn();
        if (minFeedbackMs > 0) {
          const elapsed = Date.now() - start;
          if (elapsed < minFeedbackMs) {
            await new Promise((r) => window.setTimeout(r, minFeedbackMs - elapsed));
          }
        }
        return result;
      } finally {
        busyRef.current = null;
        setBusyKey(null);
      }
    },
    []
  );

  const isBusy = useCallback(
    (key?: string) => (key ? busyKey === key : busyKey !== null),
    [busyKey]
  );

  return { busyKey, isBusy, run };
}

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
    size?: 'md' | 'lg' | 'sm';
    loading?: boolean;
    loadingText?: string;
  }
> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  loadingText,
  disabled,
  className = '',
  type = 'button',
  children,
  ...props
}) => {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer';
  const variants = {
    primary: 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]',
    secondary: 'bg-white text-[#172033] border border-[#E2E8F0] hover:bg-[#F8FAFC]',
    danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B]',
    ghost: 'text-[#64748B] hover:text-[#172033] hover:bg-[#EFF6FF]',
  };
  const sizes = {
    sm: 'h-10 px-3.5 text-sm',
    md: 'h-12 px-5 text-[15px]',
    lg: 'h-14 px-6 text-base',
  };
  return (
    <button
      type={type}
      disabled={Boolean(disabled || loading)}
      aria-busy={loading || undefined}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />}
      {loading && loadingText ? <span>{loadingText}</span> : children}
    </button>
  );
};

export const Card: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div className={`bg-white border border-[#E2E8F0] rounded-2xl ${className}`}>{children}</div>
);

export const Field: React.FC<{
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
}> = ({ label, required, error, hint, htmlFor, children }) => {
  const autoId = useId();
  const isFormControl =
    React.isValidElement<{ id?: string }>(children) &&
    (children.type === 'input' || children.type === 'select' || children.type === 'textarea');
  const resolvedId = htmlFor || (isFormControl ? children.props.id || autoId : undefined);
  const content =
    isFormControl && !children.props.id && !htmlFor
      ? React.cloneElement(children, { id: resolvedId })
      : children;

  return (
    <div className="space-y-1.5">
      <label htmlFor={resolvedId} className="block text-[14px] font-semibold text-[#172033]">
        {label}
        {required && <span className="text-[#B91C1C] ml-1">*</span>}
      </label>
      {content}
      {error ? (
        <p className="text-[13px] text-[#B91C1C] font-medium" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[13px] text-[#64748B]">{hint}</p>
      ) : null}
    </div>
  );
};

export const inputClass =
  'w-full h-12 rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 text-[16px] text-[#172033] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20';

export const textareaClass =
  'w-full min-h-[88px] rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-[16px] text-[#172033] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20';

export const PageHeader: React.FC<{
  title: string;
  subtitle?: string;
  breadcrumb?: string;
  action?: React.ReactNode;
}> = ({ title, subtitle, breadcrumb, action }) => (
  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
    <div className="min-w-0">
      {breadcrumb && <p className="text-[13px] font-medium text-[#64748B] mb-1">{breadcrumb}</p>}
      <h1 className="text-[24px] sm:text-[28px] font-bold tracking-tight text-[#172033] leading-tight">{title}</h1>
      {subtitle && <p className="mt-1 text-[15px] text-[#64748B]">{subtitle}</p>}
    </div>
    {action && <div className="flex items-center gap-2 shrink-0 flex-wrap">{action}</div>}
  </div>
);

export const StatusText: React.FC<{
  tone: 'success' | 'warning' | 'danger' | 'info' | 'muted';
  label: string;
}> = ({ tone, label }) => {
  const colors = {
    success: 'text-[#15803D]',
    warning: 'text-[#B45309]',
    danger: 'text-[#B91C1C]',
    info: 'text-[#0369A1]',
    muted: 'text-[#64748B]',
  };
  return <span className={`text-[13px] font-semibold whitespace-nowrap ${colors[tone]}`}>{label}</span>;
};

export const SyncStatusButton: React.FC<{
  state: SyncState;
  label: string;
  pendingCount: number;
  onClick: () => void;
}> = ({ state, label, pendingCount, onClick }) => {
  const styles: Record<SyncState, string> = {
    local: 'text-[#0369A1] hover:bg-[#EFF6FF]',
    online: 'text-[#15803D] hover:bg-[#F0FDF4]',
    syncing: 'text-[#2563EB] hover:bg-[#EFF6FF]',
    pending: 'text-[#B45309] hover:bg-[#FFFBEB]',
    offline: 'text-[#B45309] hover:bg-[#FFFBEB]',
    failed: 'text-[#B91C1C] hover:bg-[#FEF2F2]',
  };
  const Icon =
    state === 'offline'
      ? CloudOff
      : state === 'failed'
        ? AlertTriangle
        : state === 'syncing'
          ? RefreshCw
          : state === 'online'
            ? CheckCircle2
            : Cloud;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-10 px-3 rounded-[10px] border border-[#E2E8F0] bg-white inline-flex items-center gap-2 text-[13px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${styles[state]}`}
      aria-label={`Sync status: ${label}`}
    >
      <Icon className={`w-4 h-4 shrink-0 ${state === 'syncing' ? 'animate-spin' : ''}`} />
      <span>
        {label}
        {pendingCount > 0 ? ` (${pendingCount})` : ''}
      </span>
    </button>
  );
};

export const Modal: React.FC<{
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ open, title, subtitle, onClose, wide, children }) => {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/45 flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} bg-white rounded-t-2xl sm:rounded-2xl border border-[#E2E8F0] max-h-[92vh] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#E2E8F0] shrink-0">
          <div className="min-w-0">
            <h2 className="text-[19px] font-bold text-[#172033] truncate">{title}</h2>
            {subtitle && <p className="text-[14px] text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-10 h-10 rounded-[10px] text-[#64748B] hover:text-[#172033] hover:bg-[#F1F5F9] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 pb-safe">{children}</div>
      </div>
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  loadingText?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  loadingText = 'Working...',
  danger,
  onConfirm,
  onClose,
}) => {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    const start = Date.now();
    try {
      await onConfirm();
      const elapsed = Date.now() - start;
      if (elapsed < 200) {
        await new Promise((r) => window.setTimeout(r, 200 - elapsed));
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title={title} onClose={() => { if (!busy) onClose(); }}>
      <p className="text-[16px] text-[#172033] leading-relaxed">{description}</p>
      <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
        <Button variant="secondary" disabled={busy} onClick={onClose}>
          {cancelLabel}
        </Button>
        <Button
          variant={danger ? 'danger' : 'primary'}
          loading={busy}
          loadingText={loadingText}
          onClick={() => void handleConfirm()}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="bg-white border border-[#E2E8F0] rounded-2xl py-12 px-6 text-center">
    <div className="mx-auto w-12 h-12 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mb-4">
      {icon}
    </div>
    <h3 className="text-[18px] font-semibold text-[#172033]">{title}</h3>
    <p className="mt-1.5 text-[15px] text-[#64748B] max-w-md mx-auto">{description}</p>
    {action && <div className="mt-5 flex justify-center">{action}</div>}
  </div>
);

export const MicroGuide: React.FC<{
  storageKey: string;
  title: string;
  steps: string[];
}> = ({ storageKey, title, steps }) => {
  const key = `nirmanpro_guide_dismissed_${storageKey}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(key) === '1';
    } catch {
      return false;
    }
  });
  if (dismissed) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(key, '1');
    } catch {
      // ignore
    }
    setDismissed(true);
  };
  return (
    <div className="mb-6 bg-[#EFF6FF] border border-[#BFDBFE] rounded-2xl px-5 py-4 no-print">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <HelpCircle className="w-5 h-5 text-[#2563EB] mt-0.5 shrink-0" />
          <div>
            <p className="text-[14px] font-semibold text-[#172033]">{title}</p>
            <ol className="mt-1.5 space-y-1 text-[14px] text-[#334155] list-decimal list-inside">
              {steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="text-[13px] font-semibold text-[#2563EB] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
        >
          Got it
        </button>
      </div>
    </div>
  );
};

export const ToastContainer: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 max-w-sm no-print" aria-live="polite">
      {toasts.map((t) => {
        const toneStyles = {
          success: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#14532D]',
          warning: 'border-[#FDE68A] bg-[#FFFBEB] text-[#78350F]',
          danger: 'border-[#FECACA] bg-[#FEF2F2] text-[#7F1D1D]',
          info: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1E3A8A]',
        };
        const Icon = t.tone === 'success' ? CheckCircle2 : t.tone === 'danger' || t.tone === 'warning' ? AlertTriangle : Info;
        return (
          <div
            key={t.id}
            className={`border rounded-xl px-4 py-3 flex items-center gap-3 shadow-sm ${toneStyles[t.tone]}`}
          >
            <Icon className="w-5 h-5 shrink-0" />
            <span className="text-[14px] font-medium flex-1">{t.text}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
