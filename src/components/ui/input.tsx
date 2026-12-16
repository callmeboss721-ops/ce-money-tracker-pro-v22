import React from 'react';
import { cn, focusRing, disabled } from '@/lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  error?: string;
  ref?: React.Ref<HTMLInputElement>;
}

export function Input({ className, type = 'text', error, id, ref, ...props }: InputProps) {
  return (
    <div className="relative w-full">
      <input
        id={id}
        type={type}
        ref={ref}
        aria-invalid={!!error}
        aria-describedby={error && id ? `${id}-error` : undefined}
        className={cn(
          'flex h-12 w-full rounded-[var(--radius-btn)] border border-accent/35 bg-background/85 px-3.5 py-2 text-sm text-foreground placeholder:text-muted-foreground',
          focusRing,
          disabled,
          error && 'border-destructive focus-visible:ring-destructive',
          className
        )}
        {...props}
      />
      {error && (
        <p id={id ? `${id}-error` : undefined} role="alert" className="mt-1.5 text-xs font-semibold text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
