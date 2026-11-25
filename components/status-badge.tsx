'use client';

import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  ShieldAlert,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type BadgeTone = 'safe' | 'warning' | 'danger' | 'critical' | 'info';

interface StatusBadgeProps {
  tone: BadgeTone;
  label: string;
  icon?: 'check' | 'warning' | 'danger' | 'critical' | 'info' | 'lock' | 'clock';
  className?: string;
}

const TONE_STYLES: Record<BadgeTone, string> = {
  safe: 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]',
  warning: 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]',
  danger: 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]',
  critical: 'bg-[#7F1D1D] text-[#FEF2F2] border-[#991B1B]',
  info: 'bg-[#EFF6FF] text-[#1E40AF] border-[#DBEAFE]',
};

export function StatusBadge({
  tone,
  label,
  icon,
  className,
}: StatusBadgeProps) {
  const IconComp =
    icon === 'check'
      ? CheckCircle2
      : icon === 'warning'
      ? AlertTriangle
      : icon === 'danger'
      ? ShieldAlert
      : icon === 'critical'
      ? AlertOctagon
      : icon === 'lock'
      ? Lock
      : icon === 'clock'
      ? Clock
      : Info;

  return (
    <span
      className={cn(
        'inline-flex h-[22px] items-center gap-1 rounded-[4px] border px-2 text-[11px] font-semibold uppercase tracking-[0.04em] whitespace-nowrap shrink-0',
        TONE_STYLES[tone],
        className
      )}
    >
      <IconComp className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
