"use client";

import { Component, type ReactNode, type ErrorInfo } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Root-level React Error Boundary
 *
 * Catches render errors in child tree and displays a fallback UI.
 * Logs errors to console with stack traces.
 * Styled to match dashboard copper aesthetic.
 */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Log error with stack trace
    console.error("[ErrorBoundary] Caught error:", {
      message: error.message,
      stack: error.stack,
      componentStack: errorInfo.componentStack,
    });
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--bg-primary)] text-[var(--text-primary)] flex items-center justify-center p-8">
          <div className="max-w-md w-full relative bg-[var(--bg-panel)] border border-[var(--copper-border)] rounded-lg p-6">
            {/* Header */}
            <div className="flex items-center gap-3 mb-4">
              <span className="text-[var(--copper)] text-2xl">!</span>
              <h1 className="text-lg font-medium">Something went wrong</h1>
            </div>

            {/* Error message */}
            <div className="mb-6">
              <p className="text-[var(--text-muted)] text-sm mb-3">
                An unexpected error occurred. The application needs to reload.
              </p>
              {this.state.error && (
                <div className="bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded p-3">
                  <code className="text-xs text-[var(--copper)] font-mono break-all">
                    {this.state.error.message}
                  </code>
                </div>
              )}
            </div>

            {/* Reload button */}
            <button
              onClick={this.handleReload}
              className="w-full px-4 py-2 text-sm uppercase tracking-wider bg-[var(--bg-elevated)] border border-[var(--copper-border)] rounded text-[var(--copper)] hover:text-[var(--copper-light)] hover:border-[var(--copper)] transition-all duration-200"
            >
              Reload Application
            </button>

            {/* Decorative corners */}
            <div className="absolute top-0 left-0 w-8 h-8 pointer-events-none">
              <svg viewBox="0 0 32 32" className="w-full h-full opacity-40">
                <path d="M0 12 L0 0 L12 0" stroke="var(--copper)" strokeWidth="1" fill="none" />
              </svg>
            </div>
            <div className="absolute top-0 right-0 w-8 h-8 pointer-events-none">
              <svg viewBox="0 0 32 32" className="w-full h-full opacity-40">
                <path d="M32 12 L32 0 L20 0" stroke="var(--copper)" strokeWidth="1" fill="none" />
              </svg>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
