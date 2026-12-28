import React, { useRef, useState } from 'react';
import { ShieldAlert, Store, Check, AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import type { Language } from '../types/shop';
import { useShop } from '../lib/store';
import { formatFirebaseActionError, isValidIndianMobile, resolveAuthScreenMode } from '../lib/shopLogic';
import { NirmanIntroSignIn } from './NirmanIntro';
import { Button, Card, Field, inputClass } from './ui';

export const AuthSetup: React.FC = () => {
  const {
    data,
    authReady,
    firebaseEnabled,
    firebaseUser,
    shopLookupPending,
    shopLookupError,
    accessDenied,
    sessionExpired,
    sessionExpiredReason,
    signInWithGoogle,
    signOutUser,
    retryShopLookup,
    completeSetup,
    language,
    setLanguage,
  } = useShop();

  const [name, setName] = useState('');
  const [tagline, setTagline] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [phone1, setPhone1] = useState('');
  const [phone2, setPhone2] = useState('');
  const [startingBillNo, setStartingBillNo] = useState('1201');
  const [loadStarterCatalog, setLoadStarterCatalog] = useState(true);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState<'name' | 'phone1' | 'phone2' | 'billno' | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [signInBusy, setSignInBusy] = useState(false);
  const [signInError, setSignInError] = useState('');
  const [signOutBusy, setSignOutBusy] = useState(false);
  const alertRef = useRef<HTMLDivElement | null>(null);

  const showFormError = (msg: string, field: 'name' | 'phone1' | 'phone2' | 'billno' | '' = '') => {
    setError(msg);
    setErrorField(field);
    window.requestAnimationFrame(() => {
      alertRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  const handleGoogleSignIn = async () => {
    if (signInBusy) return;
    setSignInError('');
    setSignInBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setSignInError(formatFirebaseActionError(err, 'Could not sign in with Google. Please try again.'));
    } finally {
      setSignInBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (signOutBusy) return;
    setSignOutBusy(true);
    try {
      await signOutUser();
    } finally {
      setSignOutBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!name.trim()) {
      showFormError('Please enter your shop name.', 'name');
      return;
    }
    if (phone1.trim() && !isValidIndianMobile(phone1)) {
      showFormError('Phone 1 must be a valid 10-digit Indian mobile number starting with 6–9.', 'phone1');
      return;
    }
    if (phone2.trim() && !isValidIndianMobile(phone2)) {
      showFormError('Phone 2 must be a valid 10-digit Indian mobile number starting with 6–9.', 'phone2');
      return;
    }
    const startNum = Number(startingBillNo);
    if (!Number.isFinite(startNum) || startNum < 1) {
      showFormError('Starting bill number must be at least 1.', 'billno');
      return;
    }
    setError('');
    setErrorField('');
    setSubmitting(true);
    try {
      await completeSetup({
        name,
        tagline,
        address,
        city,
        phone1,
        phone2,
        language,
        startingBillNo: Math.round(startNum),
        loadStarterCatalog,
      });
    } catch (err) {
      showFormError(
        formatFirebaseActionError(err, 'Could not save your shop setup. Please check your connection and try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  const screenMode = resolveAuthScreenMode({
    authReady,
    firebaseEnabled,
    hasUser: Boolean(firebaseUser),
    hasShop: Boolean(data.shop),
    shopLookupPending,
    shopLookupError,
    accessDenied,
    sessionExpired,
  });

  if (screenMode === 'access_denied') {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-5">
        <Card className="max-w-md w-full p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-[22px] font-bold text-[#172033]">Access Not Authorized</h1>
          <p className="mt-2 text-[15px] text-[#64748B]">
            Your Google account ({firebaseUser?.email || 'unverified email'}) has not been added to this shop or does not have a verified email. Ask the shop owner to authorize your email in Settings.
          </p>
          <Button
            variant="secondary"
            className="w-full mt-6"
            loading={signOutBusy}
            loadingText="Signing out..."
            onClick={() => void handleSignOut()}
          >
            Sign out
          </Button>
        </Card>
      </div>
    );
  }

  if (screenMode === 'session_expired') {
    return (
      <NirmanIntroSignIn
        title="Please Sign In Again"
        subtitle="Verify your Google account to keep your shop data safe."
        description={
          sessionExpiredReason === 'offline_7d'
            ? 'This device has been offline for more than 7 days. Reconnect and verify your Google account to continue.'
            : 'It has been more than 30 days since your last sign-in. Please verify your Google account again to continue.'
        }
        note="Any unsynced entries on this device stay safe."
        loading={signInBusy}
        error={signInError}
        onSignIn={() => void handleGoogleSignIn()}
      />
    );
  }

  if (screenMode === 'auth_signin') {
    return (
      <NirmanIntroSignIn
        loading={signInBusy}
        error={signInError}
        onSignIn={() => void handleGoogleSignIn()}
      />
    );
  }

  if (screenMode === 'checking_shop') {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-5">
        <Card className="max-w-md w-full p-8 text-center">
          <div className="bg-white border border-[#E2E8F0] rounded-xl px-3 py-2 inline-block mb-5">
            <img src="/logo.png" alt="NirmanPro" className="h-10 w-auto object-contain" />
          </div>
          <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center mx-auto mb-4">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
          <h1 className="text-[20px] font-bold text-[#172033]">Opening your shop...</h1>
          <p className="mt-2 text-[14px] text-[#64748B]">
            Checking {firebaseUser?.email || 'your Google account'} for your saved shop register.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-6"
            loading={signOutBusy}
            loadingText="Signing out..."
            onClick={() => void handleSignOut()}
          >
            Switch Google account
          </Button>
        </Card>
      </div>
    );
  }

  if (screenMode === 'lookup_error') {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-5">
        <Card className="max-w-md w-full p-8 text-center">
          <div className="w-12 h-12 rounded-xl bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center mx-auto mb-4">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h1 className="text-[20px] font-bold text-[#172033]">Could Not Load Your Shop</h1>
          <p className="mt-2 text-[14px] text-[#64748B] leading-relaxed">
            {shopLookupError}
          </p>
          <div className="flex flex-col gap-2.5 mt-6">
            <Button
              className="w-full"
              loading={shopLookupPending}
              loadingText="Checking..."
              onClick={() => void retryShopLookup()}
            >
              <RefreshCw className="w-4 h-4" />
              Try Again
            </Button>
            <Button
              variant="secondary"
              className="w-full"
              loading={signOutBusy}
              loadingText="Signing out..."
              onClick={() => void handleSignOut()}
            >
              Sign out
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-2xl">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3.5">
            <div className="bg-white border border-[#E2E8F0] rounded-xl px-2.5 py-1.5 shadow-xs shrink-0">
              <img src="/logo.png" alt="NirmanPro" className="h-10 w-auto object-contain" />
            </div>
            <div>
              <h1 className="sr-only">NirmanPro</h1>
              <p className="text-[15px] font-semibold text-[#172033]">First-time shop setup</p>
            </div>
          </div>

          <div className="flex items-center gap-1 bg-white border border-[#E2E8F0] p-1 rounded-xl" role="group" aria-label="Choose language">
            {(['en', 'mr', 'hi'] as Language[]).map((lng) => (
              <button
                key={lng}
                type="button"
                onClick={() => setLanguage(lng)}
                className={`px-3 h-9 rounded-lg text-[13px] font-semibold cursor-pointer transition-colors ${
                  language === lng ? 'bg-[#2563EB] text-white' : 'text-[#475569] hover:bg-[#F1F5F9]'
                }`}
              >
                {lng === 'en' ? 'English' : lng === 'mr' ? 'मराठी' : 'हिन्दी'}
              </button>
            ))}
          </div>
        </div>

        <Card className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#EFF6FF] text-[#2563EB] flex items-center justify-center shrink-0">
                <Store className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-[20px] font-bold text-[#172033]">Set up your shop details</h2>
                <p className="text-[14px] text-[#64748B]">
                  These details print on every bill. You can change them anytime in Settings.
                </p>
              </div>
            </div>
            {firebaseEnabled && firebaseUser && (
              <div className="flex items-center gap-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-3 py-1.5 text-[12px] text-[#475569]">
                <span className="truncate max-w-[180px]" title={firebaseUser.email || ''}>
                  {firebaseUser.email}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-[12px]"
                  loading={signOutBusy}
                  loadingText="Switching..."
                  onClick={() => void handleSignOut()}
                >
                  Switch
                </Button>
              </div>
            )}
          </div>

          {!firebaseEnabled && (
            <div className="mb-5 p-3.5 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] text-[14px] text-[#1E3A8A]">
              Running in <strong>offline-local mode</strong> on this device. When you add your own Firebase project keys later, cloud sync and Google Sign-In turn on automatically.
            </div>
          )}

          {error && (
            <div
              ref={alertRef}
              role="alert"
              className="mb-5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[14px] text-[#991B1B] font-medium flex items-start gap-2.5"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#B91C1C]" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Shop Name" required htmlFor="setup-name" error={errorField === 'name' ? error : undefined}>
                <input
                  id="setup-name"
                  className={inputClass}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (errorField === 'name') {
                      setError('');
                      setErrorField('');
                    }
                  }}
                  placeholder="e.g., Shree Ganesh Building Materials"
                />
              </Field>
              <Field label="Tagline (optional)" htmlFor="setup-tagline">
                <input
                  id="setup-tagline"
                  className={inputClass}
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="e.g., Sand, Gravel, Bricks & JCB Rental"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Address" htmlFor="setup-addr">
                <input
                  id="setup-addr"
                  className={inputClass}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Main Road, Near Bus Stand"
                />
              </Field>
              <Field label="City / Village" htmlFor="setup-city">
                <input
                  id="setup-city"
                  className={inputClass}
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g., Nashik"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label="Phone 1" htmlFor="setup-p1" error={errorField === 'phone1' ? error : undefined}>
                <input
                  id="setup-p1"
                  type="tel"
                  inputMode="numeric"
                  className={inputClass}
                  value={phone1}
                  onChange={(e) => {
                    setPhone1(e.target.value);
                    if (errorField === 'phone1') {
                      setError('');
                      setErrorField('');
                    }
                  }}
                  placeholder="9823011223"
                />
              </Field>
              <Field label="Phone 2 (optional)" htmlFor="setup-p2" error={errorField === 'phone2' ? error : undefined}>
                <input
                  id="setup-p2"
                  type="tel"
                  inputMode="numeric"
                  className={inputClass}
                  value={phone2}
                  onChange={(e) => {
                    setPhone2(e.target.value);
                    if (errorField === 'phone2') {
                      setError('');
                      setErrorField('');
                    }
                  }}
                  placeholder="9822011223"
                />
              </Field>
              <Field
                label="Starting Bill No."
                required
                htmlFor="setup-billno"
                hint="Default 1201"
                error={errorField === 'billno' ? error : undefined}
              >
                <input
                  id="setup-billno"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  className={`${inputClass} font-mono tabular-nums`}
                  value={startingBillNo}
                  onChange={(e) => {
                    setStartingBillNo(e.target.value);
                    if (errorField === 'billno') {
                      setError('');
                      setErrorField('');
                    }
                  }}
                />
              </Field>
            </div>

            <label className="flex items-start gap-3 p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] cursor-pointer mt-2">
              <input
                type="checkbox"
                checked={loadStarterCatalog}
                onChange={(e) => setLoadStarterCatalog(e.target.checked)}
                className="w-5 h-5 mt-0.5 accent-[#2563EB] rounded shrink-0"
              />
              <div>
                <span className="text-[15px] font-semibold text-[#172033] block">
                  Add starter items &amp; machines to try right away
                </span>
                <span className="text-[13px] text-[#64748B]">
                  Adds sand, gravel, bricks, cement, roof sheet, fertilizer, JCB, and tractor. Uncheck to start completely blank.
                </span>
              </div>
            </label>

            {error && <p className="text-[14px] text-[#B91C1C] font-medium" role="alert">{error}</p>}

            <Button
              type="submit"
              size="lg"
              className="w-full mt-2"
              loading={submitting}
              loadingText="Setting up shop..."
            >
              <Check className="w-5 h-5" />
              Finish Setup &amp; Open Dashboard
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
};
