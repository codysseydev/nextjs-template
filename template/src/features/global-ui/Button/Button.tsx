import type { ComponentProps } from 'react';
import { twMerge } from 'tailwind-merge';

type ButtonVariant = 'primary' | 'secondary';

type ButtonProps = ComponentProps<'button'> & { variant?: ButtonVariant };

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent enabled:hover:bg-accent-strong',
  secondary: 'border border-subtle bg-surface text-foreground enabled:hover:bg-background',
};

// The shared button. `type` defaults to "button", so a button inside a form never submits by accident (UI-031).
// `className` is merged, so a later utility wins over an earlier one (UI-006).
export function Button({ variant = 'primary', className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={twMerge(
        'inline-flex min-h-10 items-center justify-center rounded-control px-4 font-medium transition-colors disabled:opacity-60',
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    />
  );
}
