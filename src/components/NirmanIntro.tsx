import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { navigateAppPath } from '../lib/navigation';

const INTRO_SESSION_KEY = 'nirmanpro_intro_played';
const SPLASH_TOTAL_MS = 1080;

// Exact colors sampled from /public/logo.png
const BRAND_NAVY_DARK = '#001840';
const BRAND_NAVY = '#001C48';
const BRAND_ROYAL = '#003478';
const BRAND_ORANGE = '#FC6C00';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function markIntroPlayed(): void {
  try {
    sessionStorage.setItem(INTRO_SESSION_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function hasIntroPlayed(): boolean {
  try {
    return sessionStorage.getItem(INTRO_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export const GoogleGIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
    <path
      fill="#EA4335"
      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
    />
    <path
      fill="#4285F4"
      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
    />
    <path
      fill="#FBBC05"
      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
    />
    <path
      fill="#34A853"
      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
    />
  </svg>
);

interface NirmanIntroSignInProps {
  title?: string;
  subtitle?: string;
  description?: string;
  note?: string;
  buttonLabel?: string;
  loadingLabel?: string;
  loading?: boolean;
  error?: string;
  onSignIn: () => void;
}

/**
 * Pure GPU-composited Sign-In screen:
 * - Zero JavaScript rAF loops or CPU SVG path mutations
 * - Seamless 2x-wide static wave drifting smoothly on the GPU
 * - Shown cleanly underneath/after the root NirmanSplashOverlay wipe
 */
export const NirmanIntroSignIn: React.FC<NirmanIntroSignInProps> = ({
  title = 'Welcome Back',
  subtitle = 'Pick up right where you left off.',
  description = 'Sign in with Google to open your shop register. After signing in once online, your app continues working even without internet.',
  note,
  buttonLabel = 'Continue with Google',
  loadingLabel = 'Signing in with Google...',
  loading = false,
  error,
  onSignIn,
}) => {
  return (
    <div className="relative min-h-screen w-full bg-white overflow-x-clip flex flex-col">
      {/* 1. Deep navy-to-royal header with smooth GPU-drifting sinusoidal bottom wave */}
      <div
        className="relative w-full h-[300px] sm:h-[340px] shrink-0 overflow-hidden"
        style={{
          background: `linear-gradient(135deg, ${BRAND_NAVY_DARK} 0%, ${BRAND_NAVY} 58%, ${BRAND_ROYAL} 100%)`,
        }}
      >
        {/* Subtle decorative glow echoing the logo's orange swoosh */}
        <div
          className="absolute -top-16 -right-16 w-64 h-64 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(252,108,0,0.22) 0%, rgba(252,108,0,0) 70%)' }}
          aria-hidden="true"
        />

        {/* Header content: logo badge + Welcome Back */}
        <div className="relative z-10 max-w-md w-full mx-auto px-6 pt-10 sm:pt-12 nirman-content-rise">
          <div className="inline-flex items-center bg-white rounded-2xl px-4 py-2.5 shadow-lg shadow-black/20 mb-5">
            <img
              src="/logo.png"
              alt="NirmanPro"
              decoding="sync"
              className="h-10 sm:h-11 w-auto object-contain select-none"
            />
          </div>
          <h1 className="text-[30px] sm:text-[34px] font-bold tracking-tight text-white leading-tight">
            {title}
          </h1>
          <p className="mt-1.5 text-[15px] text-white/80">
            {subtitle}
          </p>
        </div>

        {/* Seamless 2x-wide static wave drifting on GPU (zero CPU path recalculation) */}
        <div className="absolute bottom-0 left-0 w-[200%] h-[68px] pointer-events-none nirman-wave-drift" aria-hidden="true">
          <svg
            viewBox="0 0 2400 100"
            preserveAspectRatio="none"
            className="w-full h-full block"
          >
            <path
              d="M 0 42 C 300 8 300 76 600 42 C 900 8 900 76 1200 42 C 1500 8 1500 76 1800 42 C 2100 8 2100 76 2400 42 L 2400 100 L 0 100 Z"
              fill="#FFFFFF"
            />
            <path
              d="M 0 42 C 300 8 300 76 600 42 C 900 8 900 76 1200 42 C 1500 8 1500 76 1800 42 C 2100 8 2100 76 2400 42"
              fill="none"
              stroke={BRAND_ORANGE}
              strokeWidth="4.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
      </div>

      {/* 2. Sign-in action area */}
      <div className="flex-1 flex flex-col justify-start px-6 pt-8 pb-12">
        <div className="max-w-md w-full mx-auto nirman-content-rise" style={{ animationDelay: '70ms' }}>
          <p className="text-[15px] text-[#334155] leading-relaxed mb-7">
            {description}
          </p>

          {note && (
            <p className="text-[13px] text-[#64748B] bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-4 py-3 mb-5">
              {note}
            </p>
          )}

          {error && (
            <p
              className="text-[14px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-4 py-3 mb-4 font-medium"
              role="alert"
            >
              {error}
            </p>
          )}

          <button
            type="button"
            disabled={loading}
            aria-busy={loading || undefined}
            onClick={onSignIn}
            className="w-full h-[54px] rounded-[14px] bg-white border border-[#CBD5E1] hover:border-[#003478] hover:bg-[#F8FAFC] active:scale-[0.99] shadow-sm hover:shadow-md transition-all flex items-center justify-center gap-3 text-[16px] font-semibold text-[#001840] disabled:opacity-65 disabled:cursor-not-allowed cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin text-[#003478] shrink-0" aria-hidden="true" />
                <span>{loadingLabel}</span>
              </>
            ) : (
              <>
                <GoogleGIcon className="w-5 h-5 shrink-0" />
                <span>{buttonLabel}</span>
              </>
            )}
          </button>

          <div className="mt-8 flex items-center justify-center gap-2 text-[12px] font-medium text-[#64748B]">
            <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: BRAND_ORANGE }} />
            <span>Build · Manage · Grow</span>
            <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ backgroundColor: BRAND_ORANGE }} />
          </div>

          <div className="mt-4 flex items-center justify-center gap-4 text-[12px] text-[#64748B]">
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigateAppPath('/privacy');
              }}
              className="hover:text-[#001840] underline underline-offset-2"
            >
              Privacy Policy
            </a>
            <span aria-hidden="true">·</span>
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigateAppPath('/terms');
              }}
              className="hover:text-[#001840] underline underline-offset-2"
            >
              Terms &amp; Conditions
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Root-level launch animation (once per browser session):
 * - Starts immediately when the app opens while login/data loads underneath
 * - Reveals Login page (if not signed in) OR directly opens the App (if already signed in)
 * - 100% pure GPU CSS transform + opacity (zero rAF loops, zero CPU SVG redraws)
 * - Unmounts completely in ~1.08s
 */
export const NirmanSplashOverlay: React.FC = () => {
  const [visible, setVisible] = useState(() => !prefersReducedMotion() && !hasIntroPlayed());

  useEffect(() => {
    if (!visible) return;
    markIntroPlayed();
    const timer = window.setTimeout(() => {
      setVisible(false);
    }, SPLASH_TOTAL_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-[100] pointer-events-none overflow-hidden" aria-hidden="true">
      {/* GPU-translated full-screen navy panel with static orange-crested top wave edge */}
      <div
        className="absolute inset-x-0 top-0 h-[114vh] nirman-splash-wipe"
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget) setVisible(false);
        }}
      >
        {/* Top wave crest (sits above viewport while logo zooms, then glides smoothly downward) */}
        <div className="w-[200%] h-[9vh] -mb-px nirman-wave-drift">
          <svg viewBox="0 0 2400 100" preserveAspectRatio="none" className="w-full h-full block">
            <path
              d="M 0 52 C 300 12 300 92 600 52 C 900 12 900 92 1200 52 C 1500 12 1500 92 1800 52 C 2100 12 2100 92 2400 52 L 2400 100 L 0 100 Z"
              fill={BRAND_NAVY_DARK}
            />
            <path
              d="M 0 52 C 300 12 300 92 600 52 C 900 12 900 92 1200 52 C 1500 12 1500 92 1800 52 C 2100 12 2100 92 2400 52"
              fill="none"
              stroke={BRAND_ORANGE}
              strokeWidth="5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
        {/* Solid navy-to-royal body */}
        <div
          className="w-full h-[106vh]"
          style={{
            background: `linear-gradient(150deg, ${BRAND_NAVY_DARK} 0%, ${BRAND_NAVY} 55%, ${BRAND_ROYAL} 100%)`,
          }}
        />
      </div>

      {/* Centered crisp logo card */}
      <div className="absolute inset-0 flex items-center justify-center px-6">
        <div className="bg-white rounded-3xl px-7 py-5 sm:px-9 sm:py-6 shadow-2xl shadow-black/35 nirman-splash-logo">
          <img
            src="/logo.png"
            alt="NirmanPro"
            decoding="sync"
            className="w-[210px] sm:w-[270px] h-auto object-contain select-none"
          />
        </div>
      </div>
    </div>
  );
};
