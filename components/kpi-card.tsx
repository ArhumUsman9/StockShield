'use client';

import type { LucideIcon } from 'lucide-react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { cn } from '@/lib/utils';

interface KpiCardProps {
  label: string;
  value: string;
  deltaPct: number;
  deltaLabel?: string;
  positiveIsGood?: boolean;
  icon: LucideIcon;
  iconTone?: 'blue' | 'amber' | 'red' | 'green' | 'slate';
  subtext?: string;
  onClick?: () => void;
}

const ICON_TONE_CLASSES: Record<NonNullable<KpiCardProps['iconTone']>, string> = {
  blue: 'bg-[#EFF6FF] text-[#2563EB] border-[#DBEAFE]',
  amber: 'bg-[#FEF3C7] text-[#D97706] border-[#FDE68A]',
  red: 'bg-[#FEE2E2] text-[#DC2626] border-[#FECACA]',
  green: 'bg-[#DCFCE7] text-[#16A34A] border-[#BBF7D0]',
  slate: 'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0]',
};

export function KpiCard({
  label,
  value,
  deltaPct,
  deltaLabel = 'vs. last week',
  positiveIsGood = true,
  icon: Icon,
  iconTone = 'slate',
  subtext,
  onClick,
}: KpiCardProps) {
  const isPositive = deltaPct >= 0;
  const isGood = positiveIsGood ? isPositive : !isPositive;
  const formattedDelta = `${isPositive ? '+' : ''}${deltaPct.toFixed(1)}%`;

  const cardClasses = cn(
    'w-full text-left bg-white border border-[#E2E8F0] rounded-lg p-5 shadow-[0_1px_2px_0_rgba(16,24,40,0.04)] transition-all duration-150',
    onClick &&
      'hover:border-[#CBD5E1] hover:shadow-[0_4px_6px_-1px_rgba(16,24,40,0.08),0_2px_4px_-2px_rgba(16,24,40,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 cursor-pointer'
  );

  const inner = (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-medium leading-[18px] text-[#64748B] truncate">
          {label}
        </span>
        <span
          className={cn(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border',
            ICON_TONE_CLASSES[iconTone]
          )}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="text-[24px] xl:text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-[#0B1C30] tabular-nums">
          {value}
        </span>
        {subtext && (
          <span className="text-[12px] font-medium text-[#64748B] tabular-nums truncate">
            {subtext}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-2 text-[12px] leading-[18px]">
        <span
          className={cn(
            'inline-flex items-center gap-1 font-semibold tabular-nums',
            isGood ? 'text-[#16A34A]' : 'text-[#DC2626]'
          )}
        >
          {isPositive ? (
            <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          {formattedDelta}
        </span>
        <span className="text-[#94A3B8]">{deltaLabel}</span>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cardClasses}>
        {inner}
      </button>
    );
  }

  return <div className={cardClasses}>{inner}</div>;
}
