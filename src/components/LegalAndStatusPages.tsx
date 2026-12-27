import React from 'react';
import { ArrowLeft, Compass, FileText, Lock, ShieldCheck } from 'lucide-react';
import { navigateAppPath } from '../lib/navigation';
import { Button, Card } from './ui';

const LAST_UPDATED = 'December 2026';

const LegalShell: React.FC<{
  badge: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  activeTab: 'privacy' | 'terms';
  children: React.ReactNode;
}> = ({ badge, title, subtitle, icon, activeTab, children }) => (
  <div className="min-h-screen bg-[#F5F7FB] text-[#172033] flex flex-col">
    {/* Branded Header */}
    <header
      className="relative overflow-hidden border-b-4 border-[#FC6C00]"
      style={{
        background: 'linear-gradient(135deg, #001840 0%, #001C48 58%, #003478 100%)',
      }}
    >
      <div
        className="absolute -top-20 -right-20 w-72 h-72 rounded-full pointer-events-none"
        style={{ background: 'radial-gradient(circle, rgba(252,108,0,0.22) 0%, rgba(252,108,0,0) 70%)' }}
        aria-hidden="true"
      />
      <div className="relative max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateAppPath('/');
            }}
            className="inline-flex items-center bg-white rounded-xl px-3.5 py-2 shadow-md shadow-black/20"
            aria-label="NirmanPro Home"
          >
            <img src="/logo.png" alt="NirmanPro" className="h-9 w-auto object-contain" />
          </a>

          <div className="flex items-center gap-2">
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigateAppPath('/privacy');
              }}
              className={`px-3 h-9 rounded-lg text-[13px] font-semibold inline-flex items-center transition-colors ${
                activeTab === 'privacy'
                  ? 'bg-white text-[#001840]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigateAppPath('/terms');
              }}
              className={`px-3 h-9 rounded-lg text-[13px] font-semibold inline-flex items-center transition-colors ${
                activeTab === 'terms'
                  ? 'bg-white text-[#001840]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Terms
            </a>
            <button
              type="button"
              onClick={() => navigateAppPath('/')}
              className="px-3.5 h-9 rounded-lg bg-[#FC6C00] hover:bg-[#EA580C] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to App
            </button>
          </div>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 text-[#FC6C00] flex items-center justify-center shrink-0">
            {icon}
          </div>
          <div>
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[#FDBA74]">{badge}</p>
            <h1 className="text-[26px] sm:text-[32px] font-bold text-white tracking-tight leading-tight mt-0.5">
              {title}
            </h1>
            <p className="text-[14px] sm:text-[15px] text-white/80 mt-1.5">{subtitle}</p>
          </div>
        </div>
      </div>
    </header>

    {/* Body */}
    <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8">
      <Card className="p-6 sm:p-8 space-y-6">{children}</Card>
      <footer className="mt-6 flex flex-wrap items-center justify-between gap-3 text-[13px] text-[#64748B] px-1">
        <span>NirmanPro · Last updated {LAST_UPDATED}</span>
        <div className="flex items-center gap-4">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateAppPath('/');
            }}
            className="hover:text-[#172033] font-medium"
          >
            Open App
          </a>
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              navigateAppPath('/privacy');
            }}
            className="hover:text-[#172033] font-medium"
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              navigateAppPath('/terms');
            }}
            className="hover:text-[#172033] font-medium"
          >
            Terms &amp; Conditions
          </a>
        </div>
      </footer>
    </main>
  </div>
);

const LegalSection: React.FC<{ num: string; heading: string; children: React.ReactNode }> = ({
  num,
  heading,
  children,
}) => (
  <section className="space-y-2 border-b border-[#F1F5F9] last:border-b-0 pb-5 last:pb-0">
    <h2 className="text-[17px] sm:text-[18px] font-bold text-[#001840]">
      {num}. {heading}
    </h2>
    <div className="text-[14px] sm:text-[15px] text-[#334155] leading-relaxed space-y-2">
      {children}
    </div>
  </section>
);

export const PrivacyPolicyPage: React.FC = () => {
  return (
    <LegalShell
      badge="NirmanPro Legal"
      title="Privacy Policy"
      subtitle="How NirmanPro handles shop accounts, customer records, offline storage, and cloud sync."
      icon={<ShieldCheck className="w-6 h-6" />}
      activeTab="privacy"
    >
      <LegalSection num="1" heading="What Information We Collect">
        <p>
          When you sign in with Google, NirmanPro uses only your verified Google email address, display name, and
          account ID to identify your shop membership and sync your shop register across devices.
        </p>
        <p>
          Business records you enter—including shop profile details, products, bills, machine rentals, expenses,
          customer/supplier names, phone numbers, and ledger balances—are stored strictly for your shop&apos;s billing
          and accounting operations.
        </p>
      </LegalSection>

      <LegalSection num="2" heading="Where Your Data Is Stored">
        <p>
          <strong>Cloud Sync Mode:</strong> When connected to Cloud Firestore, your shop data is saved under a
          shop-specific workspace ID in your configured Firebase project. Offline copies are cached locally in this
          browser so you can continue creating bills and rentals without internet.
        </p>
        <p>
          <strong>Local-Only Mode:</strong> If cloud sync is not configured, records stay inside your browser&apos;s
          local storage on this device until you export a backup or reset local setup.
        </p>
      </LegalSection>

      <LegalSection num="3" heading="Multi-Device & Staff Access Isolation">
        <p>
          Each shop&apos;s records are isolated from all other companies. Only verified Google accounts explicitly
          invited by the shop owner can access that shop. Staff accounts are restricted to billing, machine rentals,
          and receiving customer payments, while shop settings, reports, and supplier payouts remain restricted.
        </p>
      </LegalSection>

      <LegalSection num="4" heading="No Ads, Selling, or Third-Party Tracking">
        <p>
          NirmanPro does not sell, rent, or share your customer lists, phone numbers, or sales figures with
          advertisers or data brokers. We do not run third-party advertising cookies or marketing trackers.
        </p>
      </LegalSection>

      <LegalSection num="5" heading="Backups, Sign-Out & Your Controls">
        <p>
          Shop owners can export a JSON backup or PDF summary anytime. Remember that exported files contain sensitive
          customer phone numbers and balances—store them privately. Signing out from Settings clears cached shop data
          from the current device, and shop owners can revoke any staff account&apos;s access at any time.
        </p>
      </LegalSection>
    </LegalShell>
  );
};

export const TermsPage: React.FC = () => {
  return (
    <LegalShell
      badge="NirmanPro Legal"
      title="Terms & Conditions"
      subtitle="Clear guidelines for operating your shop register, staff accounts, and records in NirmanPro."
      icon={<FileText className="w-6 h-6" />}
      activeTab="terms"
    >
      <LegalSection num="1" heading="Intended Business Use">
        <p>
          NirmanPro is a shop register tool designed for construction supply, building material, hardware, and
          farm-supply businesses to record sales bills, purchases, stock movements, machine rentals, expenses, and party
          balances.
        </p>
      </LegalSection>

      <LegalSection num="2" heading="Account Security & Team Permissions">
        <p>
          Shop owners are responsible for keeping their Google account secure (including 2-Step Verification and
          device screen locks) and for managing who is invited as Staff, Accountant, or Recovery Owner in Settings.
          You agree to revoke access promptly if a team member leaves your business or a shop device is lost.
        </p>
      </LegalSection>

      <LegalSection num="3" heading="Accuracy of Bills, Stock & Accounts">
        <p>
          Your business is solely responsible for verifying product rates, quantities, discounts, taxes (if applicable),
          rental hours, and payment entries saved or printed in NirmanPro. To preserve accounting audit integrity,
          saved entries are corrected through official bill cancellations, payment reversals, or record deactivation
          rather than silent deletion.
        </p>
      </LegalSection>

      <LegalSection num="4" heading="Offline Sync & Regular Backups">
        <p>
          Offline entries queue on the device and sync automatically once internet reconnects. Before clearing browser
          data, resetting local setup, or switching devices, ensure pending changes have synced and export a JSON
          backup from Settings.
        </p>
      </LegalSection>

      <LegalSection num="5" heading="Data Ownership & Availability">
        <p>
          You retain full ownership of all shop, inventory, customer, supplier, and financial data you enter into
          NirmanPro. While we strive for reliable uptime and smooth offline recovery, the app is provided on an
          &ldquo;as-is&rdquo; basis without liability for losses caused by device failure, browser data clearing, or
          misconfigured external Firebase credentials.
        </p>
      </LegalSection>
    </LegalShell>
  );
};

export const NotFoundPage: React.FC<{ requestedPath?: string }> = ({ requestedPath }) => {
  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#172033] flex flex-col">
      <div
        className="w-full h-3 border-b border-[#FC6C00]"
        style={{ background: 'linear-gradient(90deg, #001840 0%, #003478 100%)' }}
      />

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <Card className="max-w-lg w-full p-7 sm:p-9 text-center space-y-5">
          <div className="inline-flex items-center justify-center bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl px-4 py-2 mx-auto">
            <img src="/logo.png" alt="NirmanPro" className="h-10 w-auto object-contain" />
          </div>

          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FFF7ED] border border-[#FED7AA] text-[#C2410C] text-[13px] font-bold">
              <Compass className="w-4 h-4" />
              <span>404 · Page Not Found</span>
            </div>
            <h1 className="text-[28px] sm:text-[32px] font-bold text-[#001840] tracking-tight">
              We couldn&apos;t find that page
            </h1>
            <p className="text-[15px] text-[#64748B] leading-relaxed">
              The address{' '}
              {requestedPath ? (
                <code className="px-1.5 py-0.5 rounded bg-[#F1F5F9] text-[#172033] font-mono text-[13px] break-all">
                  {requestedPath}
                </code>
              ) : (
                'you opened'
              )}{' '}
              does not exist in NirmanPro or may have moved.
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <Button
              size="lg"
              className="flex-1"
              onClick={() => navigateAppPath('/')}
            >
              <ArrowLeft className="w-4 h-4" />
              Go to NirmanPro
            </Button>
          </div>

          <div className="pt-3 border-t border-[#F1F5F9] flex items-center justify-center gap-5 text-[13px] text-[#64748B]">
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigateAppPath('/privacy');
              }}
              className="inline-flex items-center gap-1 hover:text-[#001840] font-medium"
            >
              <Lock className="w-3.5 h-3.5" />
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigateAppPath('/terms');
              }}
              className="inline-flex items-center gap-1 hover:text-[#001840] font-medium"
            >
              <FileText className="w-3.5 h-3.5" />
              Terms &amp; Conditions
            </a>
          </div>
        </Card>
      </main>
    </div>
  );
};
