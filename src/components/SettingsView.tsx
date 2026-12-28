import React, { useState } from 'react';
import { AlertCircle, Download, LogOut, Plus, RefreshCw, ShieldCheck, Smartphone, Trash2, UserPlus } from 'lucide-react';
import { DEFAULT_UNITS, type Language, type MemberRole, type PrintFormat } from '../types/shop';
import { useShop } from '../lib/store';
import { isAppCheckEnabled } from '../lib/firebaseConfig';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { getDict } from '../lib/i18n';
import { dedupeShopMembers, isPendingMemberUid } from '../lib/shopLogic';
import { navigateAppPath } from '../lib/navigation';
import { downloadFile, formatDateTime } from '../lib/format';
import { Button, Card, ConfirmDialog, Field, inputClass, PageHeader, StatusText, useBusyAction } from './ui';

export const SettingsView: React.FC = () => {
  const {
    data,
    language,
    firebaseEnabled,
    syncState,
    currentMemberRole,
    deviceId,
    updateShopProfile,
    updateStartingBillNumber,
    addMemberEmail,
    toggleMemberActive,
    runIntegrityCheck,
    syncNow,
    exportBackupJson,
    signOutUser,
    resetLocalPreview,
    notify,
  } = useShop();
  const isOwner = currentMemberRole === 'owner';
  const appCheckOn = isAppCheckEnabled();
  const dict = getDict(language);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const shop = data.shop!;
  const units = Array.isArray(shop.units) && shop.units.length > 0 ? shop.units : DEFAULT_UNITS;
  const members = dedupeShopMembers(Array.isArray(data.members) ? data.members : []);
  const [name, setName] = useState(shop.name || '');
  const [tagline, setTagline] = useState(shop.tagline || '');
  const [address, setAddress] = useState(shop.address || '');
  const [city, setCity] = useState(shop.city || '');
  const [phone1, setPhone1] = useState(shop.phone1 || '');
  const [phone2, setPhone2] = useState(shop.phone2 || '');
  const [lowDefault, setLowDefault] = useState(String(shop.defaultLowStockLevel ?? 10));
  const [printFmt, setPrintFmt] = useState<PrintFormat>(shop.defaultPrintFormat || 'a4');
  const [startNo, setStartNo] = useState(String(data.billBlock ? data.billBlock.from : data.billCounterNext));
  const [newUnit, setNewUnit] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<MemberRole>('staff');
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showIosTip, setShowIosTip] = useState(false);
  const { isBusy, run } = useBusyAction();

  const nextBillNo = data.billBlock && data.billBlock.usedUpTo < data.billBlock.to ? data.billBlock.usedUpTo + 1 : data.billCounterNext;

  const saveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    await run('save-shop', () => {
      updateShopProfile({
        name: name.trim(),
        tagline: tagline.trim(),
        address: address.trim(),
        city: city.trim(),
        phone1: phone1.trim(),
        phone2: phone2.trim(),
        defaultPrintFormat: printFmt,
        defaultLowStockLevel: Math.max(0, Number(lowDefault || 0)),
      });
    });
  };

  const handleAddUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newUnit.trim();
    if (!clean || units.includes(clean)) return;
    await run('add-unit', () => {
      updateShopProfile({ units: [...units, clean] });
      setNewUnit('');
    });
  };

  const handleExport = async () => {
    await run('export-json', () => {
      const json = exportBackupJson();
      downloadFile(`nirmanpro-backup-${new Date().toISOString().slice(0, 10)}.json`, json, 'application/json');
      notify('Backup JSON downloaded.', 'success');
    });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader title={dict.nav.settings} subtitle="Manage shop identity, printing, units, access, backup, and sync." />

      {/* 1. Shop Profile */}
      <Card className="p-6">
        <h2 className="text-[18px] font-bold text-[#172033] mb-4">1. Shop Profile &amp; Language</h2>
        <form onSubmit={saveShop} className="space-y-4">
          <div className="flex flex-wrap gap-2 mb-2">
            {(['en', 'mr', 'hi'] as Language[]).map((lng) => (
              <button
                key={lng}
                type="button"
                onClick={() => updateShopProfile({ language: lng })}
                className={`px-4 h-10 rounded-[10px] border text-[14px] font-semibold cursor-pointer ${
                  language === lng ? 'bg-[#2563EB] border-[#2563EB] text-white' : 'bg-white border-[#E2E8F0] text-[#334155]'
                }`}
              >
                {lng === 'en' ? 'English' : lng === 'mr' ? 'मराठी' : 'हिन्दी'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Shop Name"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Tagline"><input className={inputClass} value={tagline} onChange={(e) => setTagline(e.target.value)} /></Field>
            <Field label="Address"><input className={inputClass} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
            <Field label="City / Village"><input className={inputClass} value={city} onChange={(e) => setCity(e.target.value)} /></Field>
            <Field label="Phone 1"><input className={inputClass} value={phone1} onChange={(e) => setPhone1(e.target.value)} /></Field>
            <Field label="Phone 2"><input className={inputClass} value={phone2} onChange={(e) => setPhone2(e.target.value)} /></Field>
          </div>
          <Button type="submit" loading={isBusy('save-shop')} loadingText="Saving profile...">
            Save Shop Profile
          </Button>
        </form>
      </Card>

      {/* 2. Invoice Preferences (NO GST) */}
      <Card className="p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#172033]">2. Invoice Preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Default Print Format">
            <select className={inputClass} value={printFmt} onChange={(e) => { const v = e.target.value as PrintFormat; setPrintFmt(v); updateShopProfile({ defaultPrintFormat: v }); }}>
              <option value="a4">A4 Sheet (Marathi / Standard)</option>
              <option value="thermal">80mm Thermal Receipt</option>
            </select>
          </Field>
          <Field label="Next Bill Number" hint={data.bills.length > 0 ? 'Locked after first bill is saved.' : 'Can be changed before your first bill.'}>
            <div className="flex gap-2">
              <input
                type="number"
                className={`${inputClass} font-mono tabular-nums`}
                disabled={data.bills.length > 0}
                value={data.bills.length > 0 ? String(nextBillNo) : startNo}
                onChange={(e) => setStartNo(e.target.value)}
              />
              {data.bills.length === 0 && (
                <Button
                  variant="secondary"
                  loading={isBusy('apply-billno')}
                  loadingText="Applying..."
                  onClick={() =>
                    void run('apply-billno', () => {
                      const res = updateStartingBillNumber(Number(startNo));
                      if (!res.ok) notify(res.error || 'Cannot update.', 'warning');
                    })
                  }
                >
                  Apply
                </Button>
              )}
            </div>
          </Field>
        </div>
      </Card>

      {/* 3. Measurement Units */}
      <Card className="p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#172033]">3. Measurement Units</h2>
        <div className="flex flex-wrap gap-2">
          {units.map((u) => (
            <span key={u} className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] font-medium">
              {u}
              {units.length > 1 && (
                <button
                  type="button"
                  onClick={() => updateShopProfile({ units: units.filter((x) => x !== u) })}
                  aria-label={`Remove unit ${u}`}
                  className="text-[#94A3B8] hover:text-[#B91C1C] cursor-pointer"
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
        <form onSubmit={handleAddUnit} className="flex gap-2 max-w-sm">
          <input className={inputClass} placeholder="Add custom unit (e.g. brass)" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} />
          <Button type="submit" variant="secondary" loading={isBusy('add-unit')} loadingText="Adding...">
            <Plus className="w-4 h-4" />
            Add
          </Button>
        </form>
      </Card>

      {/* 4. Inventory Preferences */}
      <Card className="p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#172033]">4. Inventory Preferences</h2>
        <div className="max-w-xs">
          <Field label="Default Low-Stock Alert Level">
            <div className="flex gap-2">
              <input type="number" min="0" className={`${inputClass} font-mono tabular-nums`} value={lowDefault} onChange={(e) => setLowDefault(e.target.value)} />
              <Button
                variant="secondary"
                loading={isBusy('save-low-stock')}
                loadingText="Saving..."
                onClick={() => void run('save-low-stock', () => updateShopProfile({ defaultLowStockLevel: Math.max(0, Number(lowDefault || 0)) }))}
              >
                Save
              </Button>
            </div>
          </Field>
        </div>
      </Card>

      {/* 5. Account & Security */}
      <Card className="p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#172033]">5. Account, Roles &amp; Security</h2>
        <p className="text-[14px] text-[#64748B]">
          Only verified Google accounts added here can open your shop data. When they sign in with that exact Gmail, they join this shop automatically. Remember to publish the latest <code className="font-mono text-[#172033]">firestore.rules</code> in your Firebase Console so invited staff can auto-join.
        </p>
        <div className="divide-y divide-[#F1F5F9]">
          {members.map((m) => (
            <div key={m.uid} className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <p className="font-semibold text-[15px] text-[#172033]">{m.email}</p>
                <p className="text-[12px] text-[#64748B] capitalize">
                  {m.role === 'accountant'
                    ? 'Accountant (read-only)'
                    : m.role === 'staff'
                      ? 'Staff (bills, rentals & receiving money)'
                      : m.role}
                  {isPendingMemberUid(m.uid) ? ' · Waiting for first sign-in' : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusText tone={m.active ? 'success' : 'muted'} label={m.active ? 'Active' : 'Blocked'} />
                {isOwner && m.role !== 'owner' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    loading={isBusy(`member-${m.uid}`)}
                    loadingText="Updating..."
                    onClick={() => void run(`member-${m.uid}`, () => toggleMemberActive(m.uid))}
                  >
                    {m.active ? 'Revoke' : 'Restore'}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
        {isOwner && (
          <div className="flex flex-col sm:flex-row gap-2 max-w-xl">
            <input className={inputClass} type="email" placeholder="person@gmail.com" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
            <select
              aria-label="Member role"
              className={`${inputClass} sm:w-52`}
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as MemberRole)}
            >
              <option value="staff">Staff (bills, rentals &amp; receiving money)</option>
              <option value="accountant">Accountant (read-only)</option>
              <option value="owner">Owner (recovery)</option>
            </select>
            <Button
              variant="secondary"
              loading={isBusy('add-member')}
              loadingText="Adding..."
              onClick={() =>
                void run('add-member', () => {
                  addMemberEmail(newEmail, newRole);
                  setNewEmail('');
                })
              }
            >
              <UserPlus className="w-4 h-4" />
              Add
            </Button>
          </div>
        )}
        <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[13px] text-[#334155]">
          <strong>Your role:</strong> <span className="capitalize">{currentMemberRole}</span>
          {' · '}
          <strong>Bot protection (App Check):</strong> {appCheckOn ? 'Enabled' : 'Not configured (optional key in .env)'}
        </div>
        {firebaseEnabled && (
          <Button variant="secondary" onClick={() => setConfirmSignOut(true)}>
            <LogOut className="w-4 h-4" />
            Sign Out &amp; Clear Device Cache
          </Button>
        )}
      </Card>

      {/* 6. Data, Backup & Sync */}
      <Card className="p-6 space-y-4">
        <h2 className="text-[18px] font-bold text-[#172033]">6. Data, Backup, Sync &amp; Install</h2>
        <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[14px] text-[#334155] space-y-1">
          <p><strong>Mode:</strong> {firebaseEnabled ? `Cloud Firestore (${syncState})` : 'Saved on this device (add your Firebase keys in .env to enable cloud sync)'}</p>
          <p><strong>Device ID:</strong> <span className="font-mono">{deviceId}</span></p>
          <p><strong>Last cloud sync:</strong> {formatDateTime(data.lastSyncAt || undefined)}</p>
          <p><strong>Last account check:</strong> {formatDateTime(data.lastAuditAt || undefined)}</p>
          <p className="text-[#92400E] pt-1 font-medium">Sensitive Backup Notice: Downloaded JSON backups contain customer phone numbers and balances. Store them privately—never share them in public chat groups.</p>
        </div>

        {data.lastSyncError && (
          <div
            role="alert"
            className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[14px] text-[#991B1B] flex items-start gap-2.5"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#B91C1C]" />
            <div>
              <p className="font-semibold">Cloud sync issue</p>
              <p className="mt-0.5">{data.lastSyncError}</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          {firebaseEnabled && (
            <Button
              loading={isBusy('sync-now')}
              loadingText="Syncing..."
              onClick={() => void run('sync-now', () => syncNow())}
            >
              <RefreshCw className="w-4 h-4" />
              Sync Now
            </Button>
          )}
          <Button
            variant={firebaseEnabled ? 'secondary' : 'primary'}
            loading={isBusy('export-json')}
            loadingText="Exporting..."
            onClick={() => void handleExport()}
          >
            <Download className="w-4 h-4" />
            Export Backup (JSON)
          </Button>
          <Button
            variant="secondary"
            loading={isBusy('audit')}
            loadingText="Checking..."
            onClick={() => void run('audit', () => runIntegrityCheck())}
          >
            <ShieldCheck className="w-4 h-4 text-[#2563EB]" />
            Run Account Check
          </Button>
          {!isInstalled && isInstallable && (
            <Button
              variant="secondary"
              loading={isBusy('pwa-install')}
              loadingText="Installing..."
              onClick={() => void run('pwa-install', () => install())}
            >
              <Smartphone className="w-4 h-4" />
              Install App
            </Button>
          )}
          {!isInstalled && isIOS && (
            <Button variant="secondary" onClick={() => setShowIosTip((s) => !s)}>
              <Smartphone className="w-4 h-4" />
              Install on iPhone
            </Button>
          )}
          <Button variant="ghost" className="text-[#B91C1C]" onClick={() => setConfirmReset(true)}>
            <Trash2 className="w-4 h-4" />
            Reset Local Setup
          </Button>
        </div>
        {showIosTip && (
          <p className="text-[14px] text-[#1E3A8A] bg-[#EFF6FF] border border-[#BFDBFE] p-3.5 rounded-xl">
            In Safari, tap the <strong>Share</strong> button and choose <strong>Add to Home Screen</strong> to install NirmanPro.
          </p>
        )}
        <div className="pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center gap-4 text-[13px] text-[#64748B]">
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              navigateAppPath('/privacy');
            }}
            className="hover:text-[#172033] font-medium underline underline-offset-2"
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              navigateAppPath('/terms');
            }}
            className="hover:text-[#172033] font-medium underline underline-offset-2"
          >
            Terms &amp; Conditions
          </a>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmSignOut}
        title="Sign out of NirmanPro?"
        description={data.pendingCount > 0 ? `You have ${data.pendingCount} unsynced changes waiting. Signing out clears local device cache and could delay or lose unsynced entries.` : 'Signing out clears cached shop data from this browser. You can sign back in with your authorized Google account anytime.'}
        confirmLabel="Sign Out"
        loadingText="Signing out..."
        danger={data.pendingCount > 0}
        onConfirm={() => signOutUser()}
        onClose={() => setConfirmSignOut(false)}
      />

      <ConfirmDialog
        open={confirmReset}
        title="Reset local shop data?"
        description="This clears local data stored on this browser and returns to the first-time setup screen. Export a JSON backup first if you want to keep these records."
        confirmLabel="Clear & Reset"
        loadingText="Resetting..."
        danger
        onConfirm={() => resetLocalPreview()}
        onClose={() => setConfirmReset(false)}
      />
    </div>
  );
};
