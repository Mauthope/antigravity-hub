'use client';

import React from 'react';
import { Loader2, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export type CapsuleVariant =
  | 'primary'
  | 'blue'
  | 'navy'
  | 'cyan'
  | 'amber'
  | 'violet'
  | 'emerald'
  | 'danger'
  | 'red'
  | 'white'
  | 'slate'
  | 'porcelain';

interface GlassCapsuleButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: CapsuleVariant;
  isLoading?: boolean;
  isSuccess?: boolean;
  icon?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  withOuterShell?: boolean;
}

const VARIANT_TO_PILL: Record<CapsuleVariant, string> = {
  primary: 'glossy-pill-blue',
  blue: 'glossy-pill-blue',
  cyan: 'glossy-pill-blue',
  navy: 'glossy-pill-navy',
  emerald: 'glossy-pill-emerald',
  amber: 'glossy-pill-amber',
  violet: 'glossy-pill-violet',
  danger: 'glossy-pill-red',
  red: 'glossy-pill-red',
  white: 'glossy-pill-white',
  porcelain: 'glossy-pill-white',
  slate: 'glossy-pill-slate',
};

const SIZE_CLASSES = {
  sm: 'h-9 min-h-[36px] px-3.5 text-xs gap-1.5',
  md: 'h-10 min-h-[40px] px-4 text-xs gap-1.5',
  lg: 'min-h-[48px] px-6 text-sm gap-2',
};

export function GlassCapsuleButton({
  children,
  variant = 'blue',
  isLoading = false,
  isSuccess = false,
  icon,
  size = 'md',
  withOuterShell = false,
  className,
  disabled,
  ...props
}: GlassCapsuleButtonProps) {
  const effectiveVariant: CapsuleVariant = isLoading
    ? 'blue'
    : isSuccess
      ? 'emerald'
      : variant;

  const pillClass = VARIANT_TO_PILL[effectiveVariant];

  return (
    <button
      disabled={disabled || isLoading}
      className={cn(
        'glossy-pill whitespace-nowrap shrink-0 leading-none',
        SIZE_CLASSES[size],
        pillClass,
        withOuterShell && 'ring-2 ring-white/80',
        className
      )}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 relative z-10" strokeWidth={2.2} />
      ) : isSuccess ? (
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 relative z-10" strokeWidth={2.2} />
      ) : (
        icon && <span className="shrink-0 inline-flex items-center relative z-10">{icon}</span>
      )}
      <span className="relative z-10 whitespace-nowrap">{children}</span>
    </button>
  );
}
