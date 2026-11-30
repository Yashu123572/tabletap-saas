import React from 'react';
import {
  BarChart3,
  ClipboardList,
  LayoutDashboard,
  QrCode,
  Settings,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import type { AdminTab } from '../types/tabletap';
import { AdminOverview } from './admin/AdminOverview';
import { AdminMenuManager } from './admin/AdminMenuManager';
import { AdminTableQrManager } from './admin/AdminTableQrManager';
import { AdminOrdersManager } from './admin/AdminOrdersManager';
import { AdminStaffManager } from './admin/AdminStaffManager';
import { AdminReports } from './admin/AdminReports';
import { AdminSettings } from './admin/AdminSettings';

const SIDEBAR_ITEMS: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'menu', label: 'Menu & Categories', icon: UtensilsCrossed },
  { id: 'tables', label: 'Tables & QR Codes', icon: QrCode },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'staff', label: 'Staff & Roles', icon: Users },
  { id: 'reports', label: 'Sales Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings & Cloud', icon: Settings },
];

export const AdminDashboardView: React.FC = () => {
  const {
    state,
    sessionUser,
    activeRestaurant,
    setActiveRestaurantById,
    adminTab,
    setAdminTab,
  } = useTableTap();

  const isSuperAdmin = sessionUser.role === 'super_admin';

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        {/* Left Sidebar (256px desktop, horizontal scroll tabs on mobile) */}
        <aside className="no-print w-full lg:w-64 shrink-0 space-y-4">
          {/* Active Restaurant Context Card */}
          <div className="rounded-xl bg-white border border-[#E2DDD0] p-4">
            {isSuperAdmin && state.restaurants.length > 1 ? (
              <>
                <label htmlFor="admin-tenant-select" className="block text-[11px] font-semibold text-[#5E6862]">
                  Active Restaurant Tenant
                </label>
                <select
                  id="admin-tenant-select"
                  value={activeRestaurant.id}
                  onChange={(e) => setActiveRestaurantById(e.target.value)}
                  className="mt-1.5 w-full min-h-[38px] px-2.5 py-1.5 text-sm font-semibold text-[#11382B] bg-[#F8F6F0] border border-[#E2DDD0] rounded-lg focus:outline-none focus:border-[#11382B]"
                >
                  {state.restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <p className="text-[11px] font-semibold text-[#5E6862]">Active Restaurant</p>
                <p className="mt-1 font-editorial text-base font-semibold text-[#11382B] truncate">
                  {activeRestaurant.name}
                </p>
              </>
            )}
            <p className="mt-2 text-[11px] text-[#5E6862]">
              {activeRestaurant.city ? `${activeRestaurant.city} · ` : ''}Supabase Realtime
            </p>
          </div>

          <nav
            aria-label="Restaurant admin sections"
            className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0"
          >
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = adminTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAdminTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`min-h-[42px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#11382B] text-white font-semibold'
                      : 'text-[#3E4742] hover:bg-white hover:text-[#11382B]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#C5F277]' : 'text-[#7A857E]'
                    }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 w-full">
          {adminTab === 'overview' && <AdminOverview />}
          {adminTab === 'menu' && <AdminMenuManager />}
          {adminTab === 'tables' && <AdminTableQrManager />}
          {adminTab === 'orders' && <AdminOrdersManager />}
          {adminTab === 'staff' && <AdminStaffManager />}
          {adminTab === 'reports' && <AdminReports />}
          {adminTab === 'settings' && <AdminSettings />}
        </main>
      </div>
    </div>
  );
};
