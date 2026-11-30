import React, { useEffect, useState } from 'react';
import { AlertTriangle, Lock, RefreshCw } from 'lucide-react';
import { TableTapProvider, useTableTap } from './context/TableTapContext';
import { TopBar } from './components/TopBar';
import { CustomerMenuView } from './components/CustomerMenuView';
import { KitchenKdsView } from './components/KitchenKdsView';
import { WaiterFloorView } from './components/WaiterFloorView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { SuperAdminView } from './components/SuperAdminView';
import { AuthOnboardingView } from './components/AuthOnboardingView';
import { OrderTrackingStatus } from './components/OrderTrackingStatus';
import { ToastStack } from './components/ToastStack';
import { canAccessWorkspace } from './utils/rbac';
import { supabaseConfig } from './lib/supabase';

const BackendConfigErrorScreen: React.FC = () => {
  return (
    <main className="max-w-2xl mx-auto px-4 py-14">
      <section className="rounded-2xl bg-white border border-[#FECACA] p-7 sm:p-9 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#FEF2F2] text-[#B91C1C] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-[#B91C1C]">
              Production Backend Not Configured
            </p>
            <h1 className="mt-1 font-editorial text-2xl font-semibold text-[#1B1F1D]">
              Supabase Environment Variables Missing at Build Time
            </h1>
          </div>
        </div>

        <p className="text-sm text-[#3E4742] leading-relaxed">
          TABLETAP requires a live Supabase PostgreSQL connection and will not fall back to local
          demo mode or mock data. Vite reads <code className="font-mono text-xs bg-[#F8F6F0] px-1.5 py-0.5 rounded">VITE_*</code> variables when building the production bundle.
        </p>

        {supabaseConfig.missingVars.length > 0 && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4">
            <p className="text-xs font-bold text-[#991B1B]">Missing Build Variables:</p>
            <ul className="mt-1.5 list-disc list-inside text-xs font-mono text-[#B91C1C] space-y-1">
              {supabaseConfig.missingVars.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
        )}

        {supabaseConfig.issues.length > 0 && (
          <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-4">
            <p className="text-xs font-bold text-[#991B1B]">Configuration Issues:</p>
            <ul className="mt-1.5 list-disc list-inside text-xs text-[#B91C1C] space-y-1">
              {supabaseConfig.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="rounded-xl bg-[#F8F6F0] border border-[#E2DDD0] p-4 space-y-2 text-xs text-[#3E4742]">
          <p className="font-semibold text-[#11382B]">How to fix in Cloudflare Pages / Workers:</p>
          <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
            <li>
              Open your Cloudflare project → <span className="font-semibold">Settings → Environment variables</span> (Production).
            </li>
            <li>
              Add <code className="font-mono bg-white px-1 py-0.5 rounded">VITE_SUPABASE_URL</code> (your <code className="font-mono">https://&lt;ref&gt;.supabase.co</code> Project URL) and{' '}
              <code className="font-mono bg-white px-1 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> (your Supabase anon public key).
            </li>
            <li>
              Trigger a fresh <span className="font-semibold">Retry deployment / Rebuild</span> so Vite embeds the variables into the compiled bundle.
            </li>
          </ol>
        </div>
      </section>
    </main>
  );
};

const ProtectedWorkspaceGate: React.FC<{ workspaceName: string }> = ({ workspaceName }) => {
  const { setWorkspace, setIsQrMode } = useTableTap();

  return (
    <main className="max-w-lg mx-auto px-4 py-16">
      <section className="rounded-2xl bg-white border border-[#E2DDD0] p-8 text-center">
        <div className="w-12 h-12 rounded-xl bg-[#F2F7F4] text-[#11382B] flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 font-editorial text-2xl font-semibold text-[#1B1F1D]">
          Staff Sign-In Required
        </h1>
        <p className="mt-2 text-sm text-[#5E6862] leading-relaxed">
          The <span className="font-semibold text-[#1B1F1D]">{workspaceName}</span> workspace is
          protected by role-based access control. Sign in with an authorized restaurant account to
          continue.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              setIsQrMode(false);
              setWorkspace('auth');
            }}
            className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B]"
          >
            Sign In to Dashboard
          </button>
          <button
            type="button"
            onClick={() => setWorkspace('customer')}
            className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl border border-[#E2DDD0] bg-white text-sm font-semibold text-[#3E4742] hover:bg-[#F8F6F0]"
          >
            Return to Digital Menu
          </button>
        </div>
      </section>
    </main>
  );
};

const WORKSPACE_TITLES: Record<string, string> = {
  kitchen: 'Kitchen Display System',
  waiter: 'Waiter Floor Console',
  admin: 'Restaurant Owner Dashboard',
  super_admin: 'Super Admin Console',
};

const TableTapShell: React.FC = () => {
  const {
    workspace,
    isCloudConnected,
    loadingCloud,
    cloudError,
    retryCloudConnection,
    hasAnyRestaurants,
    isQrMode,
    setIsQrMode,
    sessionUser,
    activeRestaurant,
    setWorkspace,
    setAdminTab,
    initialTrackToken,
  } = useTableTap();

  const [welcomeTrackerOpen, setWelcomeTrackerOpen] = useState(false);

  useEffect(() => {
    if (isCloudConnected && !hasAnyRestaurants && initialTrackToken) {
      setWelcomeTrackerOpen(true);
    }
  }, [isCloudConnected, hasAnyRestaurants, initialTrackToken]);

  const hasAccess = canAccessWorkspace(sessionUser, workspace, activeRestaurant.id);
  const canOpenSettings = canAccessWorkspace(sessionUser, 'admin', activeRestaurant.id);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F6F0] text-[#1B1F1D]">
      <TopBar />

      <div className="flex-1">
        {!isCloudConnected ? (
          <BackendConfigErrorScreen />
        ) : loadingCloud ? (
          <main className="max-w-lg mx-auto px-4 py-20 text-center">
            <p className="font-editorial text-xl font-semibold text-[#11382B]">
              Syncing live restaurant menu...
            </p>
            <p className="mt-2 text-sm text-[#5E6862]">
              Connecting to Supabase PostgreSQL & Realtime.
            </p>
          </main>
        ) : cloudError ? (
          <main className="max-w-lg mx-auto px-4 py-16">
            <div className="rounded-2xl bg-white border border-[#FECACA] p-6 text-center">
              <h1 className="font-editorial text-xl font-semibold text-[#B91C1C]">
                Could Not Reach Supabase Database
              </h1>
              <p className="mt-2 text-sm text-[#5E6862]">{cloudError}</p>
              <p className="mt-3 text-xs text-[#7A857E]">
                Confirm <code className="font-mono">supabase/schema.sql</code> has been executed and
                your <code className="font-mono">VITE_SUPABASE_URL</code> /{' '}
                <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> are valid.
              </p>
              <button
                type="button"
                onClick={() => void retryCloudConnection()}
                className="mt-5 min-h-[42px] px-5 py-2 rounded-xl bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B] inline-flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry Connection</span>
              </button>
            </div>
          </main>
        ) : !hasAnyRestaurants && workspace !== 'auth' ? (
          <main className="max-w-lg mx-auto px-4 py-16">
            <section className="rounded-2xl bg-white border border-[#E2DDD0] p-8 text-center">
              <h1 className="font-editorial text-2xl font-semibold text-[#11382B]">
                Welcome to TABLETAP Cloud
              </h1>
              <p className="mt-2 text-sm text-[#5E6862] leading-relaxed">
                Your Supabase database is connected and ready. Register your first restaurant to
                create your live digital menu and scannable table QR codes.
              </p>
              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setWorkspace('auth')}
                  className="w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] transition-colors whitespace-nowrap"
                >
                  Register First Restaurant
                </button>
                <button
                  type="button"
                  onClick={() => setWelcomeTrackerOpen(true)}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl border border-[#E2DDD0] bg-white text-sm font-semibold text-[#11382B] hover:bg-[#F2F7F4] transition-colors whitespace-nowrap"
                >
                  Track Order
                </button>
              </div>
            </section>
            <OrderTrackingStatus
              isOpen={welcomeTrackerOpen}
              onClose={() => setWelcomeTrackerOpen(false)}
              initialToken={initialTrackToken}
            />
          </main>
        ) : !hasAccess ? (
          <ProtectedWorkspaceGate workspaceName={WORKSPACE_TITLES[workspace] || 'Staff'} />
        ) : (
          <>
            {workspace === 'customer' && <CustomerMenuView />}
            {workspace === 'kitchen' && <KitchenKdsView />}
            {workspace === 'waiter' && <WaiterFloorView />}
            {workspace === 'admin' && <AdminDashboardView />}
            {workspace === 'super_admin' && <SuperAdminView />}
            {workspace === 'auth' && <AuthOnboardingView />}
          </>
        )}
      </div>

      <footer className="no-print border-t border-[#E2DDD0] bg-white mt-12">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#5E6862]">
          <p>
            <span className="font-editorial font-semibold text-[#11382B]">TABLETAP</span> — Every
            Table. One Smart Experience.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            {isQrMode ? (
              <button
                type="button"
                onClick={() => {
                  setIsQrMode(false);
                  setWorkspace('auth');
                }}
                className="font-semibold text-[#11382B] hover:underline"
              >
                Staff Sign In
              </button>
            ) : (
              <>
                <span>
                  {isCloudConnected
                    ? 'Supabase Cloud Connected · Live Realtime'
                    : 'Supabase Configuration Required'}
                </span>
                {canOpenSettings ? (
                  <button
                    type="button"
                    onClick={() => {
                      setWorkspace('admin');
                      setAdminTab('settings');
                    }}
                    className="font-semibold text-[#11382B] hover:underline"
                  >
                    Cloud Settings
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setWorkspace('auth')}
                    className="font-semibold text-[#11382B] hover:underline"
                  >
                    Staff Sign In
                  </button>
                )}
              </>
            )}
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
