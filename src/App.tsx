import React from 'react';
import { TableTapProvider, useTableTap } from './context/TableTapContext';
import { TopBar } from './components/TopBar';
import { CustomerMenuView } from './components/CustomerMenuView';
import { KitchenKdsView } from './components/KitchenKdsView';
import { WaiterFloorView } from './components/WaiterFloorView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { SuperAdminView } from './components/SuperAdminView';
import { AuthOnboardingView } from './components/AuthOnboardingView';
import { ToastStack } from './components/ToastStack';

const TableTapShell: React.FC = () => {
  const { workspace, isCloudConnected, setWorkspace, setAdminTab } = useTableTap();

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F6F0] text-[#1B1F1D]">
      <TopBar />

      <div className="flex-1">
        {workspace === 'customer' && <CustomerMenuView />}
        {workspace === 'kitchen' && <KitchenKdsView />}
        {workspace === 'waiter' && <WaiterFloorView />}
        {workspace === 'admin' && <AdminDashboardView />}
        {workspace === 'super_admin' && <SuperAdminView />}
        {workspace === 'auth' && <AuthOnboardingView />}
      </div>

      <footer className="no-print border-t border-[#E2DDD0] bg-white mt-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5E6862]">
          <p>
            <span className="font-editorial font-semibold text-[#11382B]">TABLETAP</span> — Every Table. One Smart Experience.
          </p>
          <div className="flex items-center gap-4">
            <span>
              {isCloudConnected
                ? 'Supabase Cloud Connected'
                : 'Demo Mode · Local Browser Storage (Not Cloud-Connected)'}
            </span>
            <button
              type="button"
              onClick={() => {
                setWorkspace('admin');
                setAdminTab('settings');
              }}
              className="font-semibold text-[#11382B] hover:underline"
            >
              Supabase Setup Guide
            </button>
          </div>
        </div>
      </footer>

      <ToastStack />
    </div>
  );
};

export default function App() {
  return (
    <TableTapProvider>
      <TableTapShell />
    </TableTapProvider>
  );
}
