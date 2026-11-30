import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import type { AppWorkspace } from '../types/tabletap';
import { getAccessibleWorkspaces } from '../utils/rbac';

const NAV_LABELS: Record<Exclude<AppWorkspace, 'auth'>, string> = {
  customer: 'Customer Menu',
  kitchen: 'Kitchen KDS',
  waiter: 'Waiter Floor',
  admin: 'Admin Panel',
  super_admin: 'Super Admin',
};

export const TopBar: React.FC = () => {
  const {
    workspace,
    setWorkspace,
    sessionUser,
    isQrMode,
    hasAnyRestaurants,
    activeRestaurant,
    activeTableNumber,
  } = useTableTap();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isDedicatedCustomerHeader =
    isQrMode || (workspace === 'customer' && sessionUser.role === 'customer');

  const allowedWorkspaces = getAccessibleWorkspaces(sessionUser.role);
  const navItems = allowedWorkspaces.map((id) => ({
    id,
    label: NAV_LABELS[id as Exclude<AppWorkspace, 'auth'>],
  }));

  const handleSelect = (id: AppWorkspace) => {
    setWorkspace(id);
    setMobileMenuOpen(false);
  };

  // Dedicated, distraction-free Customer QR Digital Menu header (zero staff/admin nav clutter)
  if (isDedicatedCustomerHeader) {
    const brandName = hasAnyRestaurants ? activeRestaurant.name : 'TABLETAP';
    const initials = brandName
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('');

    return (
      <header className="no-print sticky top-0 z-40 bg-white border-b border-[#E2DDD0]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {hasAnyRestaurants && activeRestaurant.logoUrl ? (
              <img
                src={activeRestaurant.logoUrl}
                alt={`${brandName} logo`}
                className="w-8 h-8 rounded-lg object-cover border border-[#E2DDD0] shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-8 h-8 rounded-lg bg-[#11382B] text-[#C5F277] font-editorial text-xs font-bold flex items-center justify-center shrink-0"
              >
                {initials || 'TT'}
              </div>
            )}
            <span className="font-editorial text-lg font-semibold tracking-tight text-[#11382B] truncate">
              {brandName}
            </span>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {hasAnyRestaurants && (
              <span className="font-mono text-xs font-semibold text-[#11382B] tabular-nums whitespace-nowrap">
                Table {activeTableNumber}
              </span>
            )}
            {!isQrMode && (
              <button
                type="button"
                onClick={() => handleSelect('auth')}
                className="min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B] transition-colors whitespace-nowrap"
              >
                Staff Login
              </button>
            )}
          </div>
        </div>
      </header>
    );
  }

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

        {/* Zone 2: Role-scoped single-line navigation links */}
        <nav
          aria-label="Primary workspaces"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {navItems.map((item) => {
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
          {navItems.map((item) => {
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
