import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import type { AppWorkspace } from '../types/tabletap';

const NAV_ITEMS: { id: AppWorkspace; label: string }[] = [
  { id: 'customer', label: 'Customer Menu' },
  { id: 'kitchen', label: 'Kitchen KDS' },
  { id: 'waiter', label: 'Waiter Floor' },
  { id: 'admin', label: 'Admin Panel' },
  { id: 'super_admin', label: 'Super Admin' },
];

export const TopBar: React.FC = () => {
  const { workspace, setWorkspace } = useTableTap();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelect = (id: AppWorkspace) => {
    setWorkspace(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className="no-print sticky top-0 z-40 bg-white border-b border-[#E2DDD0]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <a
          href="?view=customer"
          onClick={(e) => {
            e.preventDefault();
            handleSelect('customer');
          }}
          className="font-editorial text-xl font-bold tracking-tight text-[#11382B] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#11382B] rounded"
        >
          TABLETAP
        </a>

        {/* Zone 2: 5 concise single-line navigation links */}
        <nav
          aria-label="Primary workspaces"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = workspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#11382B] ${
                  active
                    ? 'border-[#11382B] text-[#11382B] font-semibold'
                    : 'border-transparent text-[#5E6862] hover:text-[#11382B]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary action (desktop) + mobile menu toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect('auth')}
            className="hidden sm:inline-flex items-center justify-center min-h-[38px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#11382B]"
          >
            {workspace === 'auth' ? 'Account Access' : 'Sign In / Onboard'}
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg text-[#11382B] hover:bg-[#F8F6F0] transition-colors"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down drawer */}
      {mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#E2DDD0] bg-white px-4 py-3 space-y-1"
        >
          {NAV_ITEMS.map((item) => {
            const active = workspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-[#F2F7F4] text-[#11382B] font-semibold'
                    : 'text-[#3E4742] hover:bg-[#F8F6F0]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
          <div className="pt-2 border-t border-[#EFECE3]">
            <button
              type="button"
              onClick={() => handleSelect('auth')}
              className="w-full min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B] transition-colors"
            >
              Sign In / Register Restaurant
            </button>
          </div>
        </nav>
      )}
    </header>
  );
};
