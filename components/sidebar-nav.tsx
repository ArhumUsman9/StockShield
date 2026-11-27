'use client';

import {
  Activity,
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  ClockAlert,
  LogOut,
  Settings,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AppSection, UserProfile } from '@/lib/api-types';
import { cn } from '@/lib/utils';

interface SidebarNavProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  openAlertsCount: number;
  expiringCount: number;
  user: UserProfile;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItemConfig {
  id: AppSection;
  label: string;
  icon: typeof Activity;
  badgeCount?: number;
  badgeTone?: 'danger' | 'warning';
}

const ROLE_LABELS: Record<UserProfile['role'], string> = {
  super_admin: 'Super Admin',
  manager: 'Manager',
  inventory_staff: 'Inventory Staff',
  auditor: 'Auditor',
  guest: 'Guest (Read-Only)',
};

export function SidebarNav({
  activeSection,
  onSelectSection,
  openAlertsCount,
  expiringCount,
  user,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: SidebarNavProps) {
  const navItems: NavItemConfig[] = [
    { id: 'overview', label: 'Operations Overview', icon: Activity },
    { id: 'inventory', label: 'Inventory & Catalog', icon: Boxes },
    { id: 'movements', label: 'Stock Movements', icon: ArrowLeftRight },
    {
      id: 'expiry',
      label: 'Expiry Watchlist',
      icon: ClockAlert,
      badgeCount: expiringCount,
      badgeTone: 'warning',
    },
    {
      id: 'investigations',
      label: 'Alerts & Approvals',
      icon: ShieldAlert,
      badgeCount: openAlertsCount,
      badgeTone: 'danger',
    },
    { id: 'audit', label: 'Counts, Reports & Audit', icon: ClipboardCheck },
    { id: 'settings', label: 'Team & Settings', icon: Settings },
  ];

  const initials = user.full_name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'SS';

  const handleSelect = (id: AppSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const renderNavContent = (isMobileDrawer: boolean) => (
    <div className="flex h-full flex-col bg-[#101828] text-white">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-4 xl:px-5">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#2563EB] text-white shadow-sm">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className={cn('min-w-0', !isMobileDrawer && 'hidden xl:block')}>
            <div className="text-[15px] font-semibold tracking-[-0.01em] text-white whitespace-nowrap">
              StockShield
            </div>
            <div className="text-[11px] font-medium text-[#94A3B8] truncate max-w-[165px]">
              {user.organization_name}
            </div>
          </div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-[6px] text-[#94A3B8] hover:bg-[#172338] hover:text-white"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <nav aria-label="Primary Navigation" className="flex-1 space-y-1 px-2.5 py-4 xl:px-3 overflow-y-auto">
        <div
          className={cn(
            'px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#64748B]',
            !isMobileDrawer && 'hidden xl:block'
          )}
        >
          Control Console
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group relative flex h-10 w-full items-center gap-3 rounded-[6px] px-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]',
                !isMobileDrawer && 'md:justify-center xl:justify-start',
                isActive
                  ? 'bg-[#172338] text-white'
                  : 'text-[#CBD5E1] hover:bg-[#172338]/70 hover:text-white'
              )}
            >
              <Icon
                className={cn(
                  'h-[18px] w-[18px] shrink-0',
                  isActive ? 'text-[#60A5FA]' : 'text-[#94A3B8] group-hover:text-white'
                )}
                aria-hidden="true"
              />
              <span
                className={cn(
                  'flex-1 text-left truncate whitespace-nowrap',
                  !isMobileDrawer && 'hidden xl:block'
                )}
              >
                {item.label}
              </span>
              {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                <span
                  className={cn(
                    'tabular-nums text-[11px] font-semibold leading-none px-1.5 py-1 rounded-[4px]',
                    !isMobileDrawer && 'hidden xl:inline-flex',
                    item.badgeTone === 'danger'
                      ? 'bg-[#991B1B]/90 text-[#FEE2E2]'
                      : 'bg-[#92400E]/90 text-[#FEF3C7]'
                  )}
                >
                  {item.badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-3 xl:p-4">
        <div
          className={cn(
            'flex items-center justify-between gap-2.5',
            !isMobileDrawer && 'md:flex-col xl:flex-row'
          )}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#172338] border border-white/10 text-[12px] font-semibold text-[#93C5FD]">
              {initials}
            </div>
            <div className={cn('min-w-0', !isMobileDrawer && 'hidden xl:block')}>
              <div className="text-[13px] font-medium text-white truncate">
                {user.full_name}
              </div>
              <div className="text-[11px] text-[#94A3B8] truncate">
                {ROLE_LABELS[user.role]}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] text-[#94A3B8] hover:bg-[#172338] hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:block md:w-[72px] xl:w-[260px] border-r border-[#1E293B]">
        {renderNavContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="fixed inset-0 bg-[#101828]/60"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-[260px] shadow-2xl">
            {renderNavContent(true)}
          </aside>
        </div>
      )}
    </>
  );
}
