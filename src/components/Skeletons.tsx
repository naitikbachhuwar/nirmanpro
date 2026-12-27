import React from 'react';

export const PageSkeleton: React.FC = () => (
  <div className="space-y-6" aria-busy="true" aria-label="Loading section">
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="space-y-2">
        <div className="skeleton-box h-7 w-44" />
        <div className="skeleton-box h-4 w-72 max-w-full" />
      </div>
      <div className="skeleton-box h-11 w-36 rounded-[10px]" />
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="bg-white border border-[#E2E8F0] rounded-2xl p-4 space-y-2.5">
          <div className="skeleton-box h-3.5 w-24" />
          <div className="skeleton-box h-7 w-32" />
          <div className="skeleton-box h-3 w-20" />
        </div>
      ))}
    </div>

    <div className="skeleton-box h-11 w-full max-w-md rounded-[10px]" />

    <div className="space-y-3">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="bg-white border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="space-y-2 min-w-0 flex-1">
            <div className="skeleton-box h-5 w-48 max-w-full" />
            <div className="skeleton-box h-4 w-72 max-w-full" />
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <div className="skeleton-box h-6 w-24" />
            <div className="skeleton-box h-9 w-24 rounded-[10px]" />
          </div>
        </div>
      ))}
    </div>
  </div>
);

export const AppBootSkeleton: React.FC = () => (
  <div className="min-h-screen bg-[#F5F7FB] flex" aria-busy="true" aria-label="Loading NirmanPro">
    {/* Desktop sidebar skeleton */}
    <aside className="hidden lg:flex w-64 shrink-0 bg-white border-r border-[#E2E8F0] flex-col p-4 space-y-5">
      <div className="flex items-center gap-3 pb-3 border-b border-[#F1F5F9]">
        <div className="w-9 h-9 rounded-lg bg-[#001840] flex items-center justify-center p-1">
          <img src="/logo.png" alt="NirmanPro" className="w-full h-full object-contain bg-white rounded" />
        </div>
        <div className="space-y-1.5 flex-1">
          <div className="skeleton-box h-4 w-24" />
          <div className="skeleton-box h-3 w-28" />
        </div>
      </div>
      <div className="space-y-2">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="skeleton-box h-10 w-full rounded-[10px]" />
        ))}
      </div>
    </aside>

    {/* Main workspace skeleton */}
    <div className="flex-1 min-w-0 flex flex-col">
      <header className="h-14 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/logo.png" alt="NirmanPro" className="h-7 w-auto object-contain lg:hidden" />
          <div className="skeleton-box h-4 w-32 hidden sm:block" />
        </div>
        <div className="flex items-center gap-2">
          <div className="skeleton-box h-9 w-24 rounded-[10px]" />
          <div className="skeleton-box h-9 w-20 rounded-[10px]" />
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
        <PageSkeleton />
      </main>
    </div>
  </div>
);
