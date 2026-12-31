'use client';

import * as React from 'react';
import * as Sentry from '@sentry/nextjs';

import { ErrorScreen } from '@/games/mini-fishing/ui/ErrorScreen';
import type { MiniFishingCopy } from '@/games/mini-fishing/ui/copyTypes';

export interface MiniFishingErrorBoundaryProps {
  readonly copy: MiniFishingCopy;
  readonly backHref?: string;
  readonly onReset?: () => void;
  readonly children: React.ReactNode;
}

interface MiniFishingErrorBoundaryState {
  readonly hasError: boolean;
}

export class MiniFishingErrorBoundary extends React.Component<
  MiniFishingErrorBoundaryProps,
  MiniFishingErrorBoundaryState
> {
  public override state: MiniFishingErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): MiniFishingErrorBoundaryState {
    return { hasError: true };
  }

  public override componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    Sentry.captureException(error, {
      tags: {
        game: 'mini-fishing',
        surface: 'error-boundary',
      },
      extra: {
        componentStack: errorInfo.componentStack ?? '',
      },
    });
  }

  private readonly handleRetry = (): void => {
    this.setState({ hasError: false });
    this.props.onReset?.();
  };

  public override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <ErrorScreen
          kind="load_failed"
          copy={this.props.copy}
          backHref={this.props.backHref}
          onRetry={this.handleRetry}
        />
      );
    }
    return this.props.children;
  }
}
