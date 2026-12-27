import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Something unexpected happened.' };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-2xl p-8 text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-semibold text-[#172033]">Something went wrong</h1>
            <p className="mt-2 text-[15px] text-[#64748B]">
              Your saved records on this device are safe. Please reload the app to continue.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 w-full h-12 rounded-[10px] bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reload NirmanPro
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
