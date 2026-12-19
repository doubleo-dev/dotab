import { Component, Fragment, type ErrorInfo, type ReactNode } from 'react';

/** What a tab's error boundary takes: the words of its failed-tab panel, and who to tell. */
export interface TabErrorBoundaryProps {
  /** The failed-tab panel's message, in the interface's language: a class component has no hook to ask. */
  readonly title: string;
  readonly retryLabel: string;
  /** Told of every failure, for the program's own reporting. */
  readonly onError?: (error: Error, info: ErrorInfo) => void;
  /** Told when Retry is pressed, before the surface is mounted afresh. */
  readonly onRetry?: () => void;
  readonly children: ReactNode;
}

interface TabErrorBoundaryState {
  readonly error: Error | null;
  /** Bumped on retry to remount the whole subtree, not merely re-render it. */
  readonly attempt: number;
}

/**
 * The per-tab error boundary: one throwing surface renders as a failed-tab panel with a retry,
 * and never blanks the desk; the other windows and tabs keep working. Every tab body mounts
 * inside one, keyed per tab, so one tab's failure never bleeds into another. A class component
 * because error boundaries must be.
 */
export class TabErrorBoundary extends Component<TabErrorBoundaryProps, TabErrorBoundaryState> {
  override state: TabErrorBoundaryState = { error: null, attempt: 0 };

  static getDerivedStateFromError(error: unknown): Partial<TabErrorBoundaryState> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  override componentDidCatch(thrown: unknown, info: ErrorInfo): void {
    // Anything may be thrown; what is handed on is an Error.
    const error = thrown instanceof Error ? thrown : new Error(String(thrown));
    // Surfaced for a bug report; the boundary itself already contains the failure.
    console.error('dotab: a tab surface failed', error, info.componentStack);
    this.props.onError?.(error, info);
  }

  private readonly retry = (): void => {
    this.props.onRetry?.();
    this.setState((previous) => ({ error: null, attempt: previous.attempt + 1 }));
  };

  override render(): ReactNode {
    if (this.state.error !== null) {
      return (
        <div className="dotab-tab-failed" role="alert">
          <p className="dotab-tab-failed__title">{this.props.title}</p>
          <p className="dotab-tab-failed__detail">{this.state.error.message}</p>
          <button type="button" className="dotab-tab-failed__retry" onClick={this.retry}>
            {this.props.retryLabel}
          </button>
        </div>
      );
    }
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
