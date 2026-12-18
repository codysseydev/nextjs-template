import type { ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

type ErrorStateProps = {
  // Defaults to a generic sentence, so a caller with nothing to add passes nothing.
  message?: string;
  // `page` fills a route that failed, `inline` sits inside a card or a tab.
  variant?: 'page' | 'inline';
  children?: ReactNode;
};

const DEFAULT_MESSAGE = 'Something went wrong. Please try again.';

// The one load-failure block (UI-026). Its root is the alert, so a caller adds no other alert around it.
export function ErrorState({
  message = DEFAULT_MESSAGE,
  variant = 'page',
  children,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={twMerge(
        'flex flex-col gap-3 rounded-surface border border-danger bg-surface',
        variant === 'page' ? 'p-6' : 'p-4',
      )}
    >
      <p className="wrap-break-word text-danger">{message}</p>
      {children}
    </div>
  );
}
