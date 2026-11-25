'use client';

import type { RefObject } from 'react';
import { Building2, Menu, Plus, Search } from 'lucide-react';
import type { AppSection, StoreRecord } from '@/lib/api-types';

interface TopControlStripProps {
  activeSection: AppSection;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  stores: StoreRecord[];
  selectedStoreId: string;
  onStoreChange: (storeId: string) => void;
  canLaunchCycleCount: boolean;
  onOpenCycleCountModal: () => void;
  onOpenMobileMenu: () => void;
}

const SECTION_TITLES: Record<AppSection, string> = {
  overview: 'Operations Overview',
  inventory: 'Inventory & Product Catalog',
  movements: 'Stock Movements & Transfers',
  expiry: 'Expiry Watchlist (FEFO)',
  investigations: 'Alerts & Manager Approvals',
  audit: 'Cycle Counts, Reports & Audit',
  settings: 'Organization, Stores & Team',
};

export function TopControlStrip({
  activeSection,
  searchQuery,
  onSearchChange,
  searchInputRef,
  stores,
  selectedStoreId,
  onStoreChange,
  canLaunchCycleCount,
  onOpenCycleCountModal,
  onOpenMobileMenu,
}: TopControlStripProps) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#E2E8F0] bg-white px-4 md:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-[#E2E8F0] bg-white text-[#0B1C30] hover:bg-[#F8FAFC] md:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 text-[13px] min-w-0">
          <span className="hidden sm:inline font-medium text-[#64748B] whitespace-nowrap">
            StockShield
          </span>
          <span className="hidden sm:inline text-[#CBD5E1]" aria-hidden="true">
            /
          </span>
          <h1 className="font-semibold text-[#0B1C30] truncate whitespace-nowrap">
            {SECTION_TITLES[activeSection]}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <div className="relative hidden lg:block w-60 xl:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search SKU, batch, or alert..."
            aria-label="Global SKU, batch, or alert search"
            className="h-[38px] w-full rounded-[6px] border border-[#CBD5E1] bg-white pl-9 pr-12 text-[13px] text-[#0B1C30] placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
          />
          <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-[4px] border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#64748B]">
            ⌘K
          </kbd>
        </div>

        <div className="relative hidden sm:flex items-center">
          <Building2
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[#64748B]"
            aria-hidden="true"
          />
          <select
            value={selectedStoreId}
            onChange={(e) => onStoreChange(e.target.value)}
            aria-label="Filter by facility location"
            className="h-[38px] rounded-[6px] border border-[#CBD5E1] bg-white pl-8 pr-7 text-[13px] font-medium text-[#0B1C30] focus:border-[#2563EB] focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
          >
            <option value="all">All Facilities ({stores.length})</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.code} · {store.region || store.name}
              </option>
            ))}
          </select>
        </div>

        {canLaunchCycleCount && (
          <button
            type="button"
            onClick={onOpenCycleCountModal}
            aria-label="Log Cycle Count"
            className="inline-flex h-[36px] sm:h-[38px] items-center gap-1.5 rounded-[6px] bg-[#2563EB] px-2.5 sm:px-3.5 text-[12px] sm:text-[13px] font-medium text-white transition-colors hover:bg-[#1D4ED8] active:bg-[#1E40AF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span className="sm:hidden">Count</span>
            <span className="hidden sm:inline">Log Cycle Count</span>
          </button>
        )}
      </div>
    </header>
  );
}
