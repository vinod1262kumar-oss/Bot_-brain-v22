import React from 'react';
import {BotBrainLogo, RetroButton, RetroCard} from '@/src/components/ui/Primitives';
import {reportClientError} from '@/src/lib/errorTracker';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  variant?: 'full' | 'inline' | 'cinematic';
  resetKey?: string | number;
  title?: string;
  description?: string;
  onRetry?: () => void;
  onBack?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, State> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {hasError: false, message: ''};
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({hasError: false, message: ''});
    }
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
    reportClientError(error, {
      source: 'ErrorBoundary',
      severity: this.props.variant === 'full' ? 'fatal' : 'error',
    });
  }

  private handleRetry = () => {
    this.setState({hasError: false, message: ''});
    this.props.onRetry?.();
  };

  render() {
    if (this.state.hasError) {
      const variant = this.props.variant ?? 'full';
      const title = this.props.title ?? 'Something tripped up Bot_ brain';
      const description =
        this.props.description ??
        'Please retry or reload the page. Your saved learning data remains safely stored.';

      if (variant === 'cinematic') {
        return (
          <div className="flex min-h-screen items-center justify-center bg-[#081124] p-6 text-amber-50">
            <div className="w-full max-w-md rounded-2xl border border-[#F5C451]/55 bg-[#0F1D3A] p-7 text-center shadow-2xl">
              <h1 className="font-display text-xl font-bold text-[#F5C451]">{title}</h1>
              <p className="mt-2 text-sm text-slate-300">{description}</p>
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={this.handleRetry}
                  className="cursor-pointer rounded-xl border border-[#F5C451] bg-[#F5C451] px-4 py-2 text-xs font-extrabold text-[#081124] hover:bg-amber-300"
                >
                  Retry Loading
                </button>
                {this.props.onBack ? (
                  <button
                    type="button"
                    onClick={() => {
                      this.setState({hasError: false, message: ''});
                      this.props.onBack?.();
                    }}
                    className="cursor-pointer rounded-xl border border-slate-600 bg-[#081124] px-4 py-2 text-xs font-bold text-slate-200 hover:border-[#F5C451]/60"
                  >
                    Back to Dashboard
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        );
      }

      if (variant === 'inline') {
        return (
          <div className="flex min-h-[280px] items-center justify-center p-4">
            <RetroCard className="w-full max-w-md p-6 text-center">
              <h2 className="font-display text-xl font-semibold text-[#1E1D1B]">{title}</h2>
              <p className="mt-2 text-sm text-[#5C5851]">{description}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <RetroButton size="sm" onClick={this.handleRetry}>
                  Retry
                </RetroButton>
                <RetroButton size="sm" variant="secondary" onClick={() => window.location.reload()}>
                  Reload page
                </RetroButton>
              </div>
            </RetroCard>
          </div>
        );
      }

      return (
        <div className="flex min-h-screen items-center justify-center bg-[#ECEAE5] p-6">
          <RetroCard className="w-full max-w-lg p-8 text-center">
            <div className="mb-4 flex justify-center">
              <BotBrainLogo />
            </div>
            <h1 className="font-display text-2xl font-semibold text-[#1E1D1B]">{title}</h1>
            <p className="mt-2 text-sm text-[#5C5851]">{description}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <RetroButton variant="secondary" onClick={this.handleRetry}>
                Retry
              </RetroButton>
              <RetroButton onClick={() => window.location.reload()}>Reload page</RetroButton>
            </div>
          </RetroCard>
        </div>
      );
    }
    return this.props.children;
  }
}
