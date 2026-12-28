'use client';

import React from 'react';
import type { LucideIcon } from 'lucide-react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export type MetricAccent = 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose';
export type MetricSentiment = 'positive' | 'negative' | 'neutral';

const ACCENT_THEMES: Record<MetricAccent, { iconGrad: string; glow: string }> = {
  cyan: {
    iconGrad: 'linear-gradient(135deg, #0F2B7B 0%, #2563EB 55%, #00D2FF 100%)',
    glow: 'rgba(0, 210, 255, 0.22)',
  },
  violet: {
    iconGrad: 'linear-gradient(135deg, #0A2463 0%, #3730A3 55%, #818CF8 100%)',
    glow: 'rgba(99, 102, 241, 0.22)',
  },
  emerald: {
    iconGrad: 'linear-gradient(135deg, #0F766E 0%, #0D9488 55%, #2DD4BF 100%)',
    glow: 'rgba(45, 212, 191, 0.24)',
  },
  amber: {
    iconGrad: 'linear-gradient(135deg, #B45309 0%, #D97706 55%, #F59E0B 100%)',
    glow: 'rgba(245, 158, 11, 0.20)',
  },
  rose: {
    iconGrad: 'linear-gradient(135deg, #9F1239 0%, #E11D48 55%, #FB7185 100%)',
    glow: 'rgba(244, 63, 94, 0.20)',
  },
};

const SENTIMENT_STYLES: Record<MetricSentiment, { pill: string; dot: string }> = {
  positive: {
    pill: 'border-teal-400/45 bg-teal-500/12 text-teal-900',
    dot: 'bg-teal-500 shadow-[0_0_8px_rgba(20,184,166,0.75)]',
  },
  negative: {
    pill: 'border-rose-400/45 bg-rose-500/12 text-rose-900',
    dot: 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.75)]',
  },
  neutral: {
    pill: 'border-slate-300/65 bg-white/65 text-[#4B5D82]',
    dot: 'bg-slate-400',
  },
};

interface MetricCardProps {
  title: string;
  value: string | number;
  unit?: string;
  subtitle?: string;
  pillText?: string;
  sentiment?: MetricSentiment;
  icon: LucideIcon;
  accent?: MetricAccent;
  onClick?: () => void;
  className?: string;
}

export function MetricCard({
  title,
  value,
  unit,
  subtitle,
  pillText,
  sentiment = 'neutral',
  icon: Icon,
  accent = 'cyan',
  onClick,
  className,
}: MetricCardProps) {
  const theme = ACCENT_THEMES[accent];
  const sentimentStyle = SENTIMENT_STYLES[sentiment];
  const isInteractive = Boolean(onClick);

  const Tag = isInteractive ? 'button' : 'div';

  return (
    <Tag
      type={isInteractive ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'glass-panel glass-panel-hover relative overflow-hidden h-full w-full flex flex-col justify-between min-w-0 p-4 sm:p-5 text-left',
        isInteractive && 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]',
        className
      )}
    >
      {/* Duas Auroras Difusas */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full blur-[48px]"
        style={{ background: theme.glow }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-12 left-8 h-28 w-44 rounded-full opacity-55 blur-[56px]"
        style={{ background: theme.glow }}
      />

      <div className="relative z-10 flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0 flex-1 space-y-1">
          <span className="block text-[11px] uppercase tracking-[0.11em] font-extrabold text-[#4B5D82] truncate">
            {title}
          </span>
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="font-heading font-extrabold text-xl sm:text-2xl lg:text-[1.85rem] tracking-tight tabular-nums lining-nums text-[#081940] truncate">
              {value}
            </span>
            {unit && (
              <span className="text-xs font-bold text-[#52658B] whitespace-nowrap shrink-0">
                {unit}
              </span>
            )}
          </div>
        </div>

        <div
          className="w-10 h-10 rounded-2xl shrink-0 text-white shadow-[0_10px_22px_-6px_rgba(15,43,123,0.45)] ring-2 ring-white/80 flex items-center justify-center"
          style={{ background: theme.iconGrad }}
        >
          <Icon className="w-5 h-5 shrink-0" strokeWidth={2.2} />
        </div>
      </div>

      <div className="relative z-10 flex items-center justify-between gap-2 pt-2 border-t border-[#0B1B3F]/[0.06] min-w-0">
        {pillText ? (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap shrink-0',
              sentimentStyle.pill
            )}
          >
            <span className={cn('w-1.5 h-1.5 rounded-full shrink-0', sentimentStyle.dot)} />
            <span>{pillText}</span>
          </span>
        ) : (
          <span className="text-xs font-semibold text-[#52658B] truncate min-w-0">
            {subtitle}
          </span>
        )}

        {pillText && subtitle && (
          <span className="text-[11px] font-semibold text-[#52658B] truncate min-w-0 text-right">
            {subtitle}
          </span>
        )}

        {isInteractive && !subtitle && (
          <ChevronRight className="w-4 h-4 text-[#4B5D82] shrink-0" strokeWidth={2} />
        )}
      </div>
    </Tag>
  );
}
