'use client';

import React from 'react';
import { cn } from '@/lib/utils';

export interface TactileTabItem {
  id: string;
  label: string;
  badge?: string | number;
  accent: 'cyan' | 'violet' | 'amber' | 'rose' | 'emerald' | 'slate' | 'indigo' | 'navy';
  icon?: React.ReactNode;
}

interface TactilePillTabsProps {
  tabs: TactileTabItem[];
  activeId: string;
  onChange: (id: string) => void;
  layout?: 'scroll' | 'wrap';
  className?: string;
}

const ACTIVE_PILL_BY_ACCENT: Record<TactileTabItem['accent'], string> = {
  cyan: 'glossy-pill-blue',
  navy: 'glossy-pill-navy',
  indigo: 'glossy-pill-navy',
  violet: 'glossy-pill-violet',
  emerald: 'glossy-pill-emerald',
  amber: 'glossy-pill-amber',
  rose: 'glossy-pill-red',
  slate: 'glossy-pill-navy',
};

export function TactilePillTabs({
  tabs,
  activeId,
  onChange,
  layout = 'scroll',
  className,
}: TactilePillTabsProps) {
  return (
    <div
      role="tablist"
      className={cn(
        layout === 'scroll'
          ? 'flex flex-nowrap items-center gap-2 overflow-x-auto custom-scrollbar max-w-full pb-1'
          : 'flex flex-wrap items-center gap-2',
        className
      )}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'glossy-pill h-10 min-h-[40px] px-3.5 text-xs gap-1.5 whitespace-nowrap shrink-0 leading-none',
              isActive ? ACTIVE_PILL_BY_ACCENT[tab.accent] : 'glossy-pill-white'
            )}
          >
            {tab.icon && (
              <span className="shrink-0 inline-flex items-center relative z-10">{tab.icon}</span>
            )}
            <span className="relative z-10 whitespace-nowrap">{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={cn(
                  'relative z-10 px-2 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums lining-nums leading-none whitespace-nowrap shrink-0',
                  isActive
                    ? 'bg-white/22 text-white border border-white/25'
                    : 'bg-[#0B1B3F]/[0.07] text-[#081940]'
                )}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
