import React, { useMemo } from 'react';
import { ArrowUpRight, Building2 } from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import { formatInr, isOrderCancelled } from '../utils/orderMath';

export const SuperAdminView: React.FC = () => {
  const {
    state,
    isCloudConnected,
    activeRestaurant,
    setActiveRestaurantById,
    setWorkspace,
    setAdminTab,
    toggleRestaurantActive,
    updateRestaurantPlan,
  } = useTableTap();

  const platformStats = useMemo(() => {
    const totalRestaurants = state.restaurants.length;
    const activeRestaurants = state.restaurants.filter((r) => r.isActive).length;
    const validOrders = state.orders.filter((o) => !isOrderCancelled(o.status));
    const platformGmv = validOrders.reduce((sum, o) => sum + o.totalAmount, 0);
    return {
      totalRestaurants,
      activeRestaurants,
      totalOrders: validOrders.length,
      platformGmv,
    };
  }, [state.restaurants, state.orders]);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E2DDD0]">
        <div>
          <p className="text-xs font-medium text-[#5E6862]">
            TABLETAP SaaS Platform · {isCloudConnected ? 'Supabase Cloud' : 'Demo Mode (Multi-Tenant Local)'}
          </p>
          <h1 className="mt-1 font-editorial text-2xl sm:text-3xl font-semibold text-[#1B1F1D]">
            Super Admin Console
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setWorkspace('auth')}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B] whitespace-nowrap self-start sm:self-auto"
        >
          + Register New Restaurant
        </button>
      </div>

      {/* Platform KPIs */}
      <section aria-label="Platform statistics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white border border-[#E2DDD0] p-5">
          <p className="text-xs font-medium text-[#5E6862]">Registered Restaurants</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11382B] tabular-nums">
            {platformStats.totalRestaurants}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-[#E2DDD0] p-5">
          <p className="text-xs font-medium text-[#5E6862]">Active Tenants</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#15803D] tabular-nums">
            {platformStats.activeRestaurants}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-[#E2DDD0] p-5">
          <p className="text-xs font-medium text-[#5E6862]">Platform Orders</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11382B] tabular-nums">
            {platformStats.totalOrders}
          </p>
        </div>
        <div className="rounded-xl bg-white border border-[#E2DDD0] p-5">
          <p className="text-xs font-medium text-[#5E6862]">Platform GMV</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-[#11382B] tabular-nums">
            {formatInr(platformStats.platformGmv)}
          </p>
        </div>
      </section>

      {/* Registered Restaurants Directory */}
      <section className="rounded-xl bg-white border border-[#E2DDD0] overflow-hidden">
        <div className="p-5 border-b border-[#EFECE3] flex items-center justify-between">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-[#1B1F1D]">
              Registered Restaurant Accounts
            </h2>
            <p className="text-xs text-[#5E6862] mt-0.5">
              Each tenant has isolated menu items, tables, staff, and orders enforced by restaurant ID and Supabase RLS.
            </p>
          </div>
          <Building2 className="w-5 h-5 text-[#11382B]/40 hidden sm:block" aria-hidden="true" />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#EFECE3] bg-[#FCFBF8] text-xs text-[#5E6862]">
                <th className="py-3 px-4 font-medium">Restaurant & City</th>
                <th className="py-3 px-4 font-medium">Owner Contact</th>
                <th className="py-3 px-4 font-medium">Plan Tier</th>
                <th className="py-3 px-4 font-medium text-right">Orders / GMV</th>
                <th className="py-3 px-4 font-medium">Account Status</th>
                <th className="py-3 px-4 font-medium text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE3] text-sm">
              {state.restaurants.map((rest) => {
                const restOrders = state.orders.filter(
                  (o) => o.restaurantId === rest.id && !isOrderCancelled(o.status)
                );
                const restGmv = restOrders.reduce((s, o) => s + o.totalAmount, 0);
                const isSelected = rest.id === activeRestaurant.id;

                return (
                  <tr key={rest.id} className="hover:bg-[#FCFBF8]">
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-[#1B1F1D]">
                        {rest.name}
                        {isSelected && (
                          <span className="ml-2 text-xs font-medium text-[#11382B]">(Current)</span>
                        )}
                      </p>
                      <p className="text-xs text-[#5E6862]">
                        {rest.city} · /{rest.slug}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#3E4742]">
                      <p className="font-medium text-[#1B1F1D]">{rest.ownerName}</p>
                      <p className="text-[#5E6862]">{rest.email}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        aria-label={`Subscription plan for ${rest.name}`}
                        value={rest.planCode}
                        onChange={(e) => updateRestaurantPlan(rest.id, e.target.value)}
                        className="min-h-[34px] px-2.5 py-1 text-xs font-semibold rounded-lg border border-[#E2DDD0] bg-white"
                      >
                        {state.plans.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.name} (₹{p.monthlyPriceInr}/mo)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-[#11382B] block">
                        {formatInr(restGmv)}
                      </span>
                      <span className="text-[#7A857E]">{restOrders.length} orders</span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-xs font-semibold">
                      <span className={rest.isActive ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                        {rest.isActive ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => toggleRestaurantActive(rest.id)}
                          className="min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg border border-[#E2DDD0] text-[#3E4742] hover:bg-[#F8F6F0]"
                        >
                          {rest.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRestaurantById(rest.id);
                            setAdminTab('overview');
                            setWorkspace('admin');
                          }}
                          className="min-h-[34px] px-3 py-1 text-xs font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B] inline-flex items-center gap-1"
                        >
                          <span>Open</span>
                          <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Subscription Plan Catalog (Architecture-ready, no fake payments) */}
      <section className="space-y-4">
        <div>
          <h2 className="font-editorial text-xl font-semibold text-[#1B1F1D]">
            Subscription Plan Catalog
          </h2>
          <p className="text-xs text-[#5E6862] mt-0.5">
            Plan limits are stored in <code className="font-mono">subscription_plans</code> for future Razorpay/Stripe billing integration. No live billing is charged in v1.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {state.plans.map((plan) => (
            <article
              key={plan.id}
              className="rounded-2xl bg-white border border-[#E2DDD0] p-6 flex flex-col justify-between"
            >
              <div>
                <p className="text-xs font-semibold text-[#11382B]">{plan.name}</p>
                <p className="mt-2 font-mono text-3xl font-bold text-[#1B1F1D] tabular-nums">
                  ₹{plan.monthlyPriceInr}
                  <span className="text-xs font-sans font-normal text-[#5E6862]"> / month</span>
                </p>
                <p className="mt-2 text-xs text-[#5E6862] tabular-nums">
                  Up to {plan.maxTables} QR tables · {plan.maxStaff} staff accounts
                </p>

                <ul className="mt-4 pt-4 border-t border-[#EFECE3] space-y-2 text-xs text-[#3E4742]">
                  {plan.features.map((feat) => (
                    <li key={feat}>• {feat}</li>
                  ))}
                </ul>
              </div>
              <p className="mt-5 pt-3 border-t border-[#EFECE3] text-[11px] text-[#7A857E]">
                Billing gateway integration pending — assign manually above.
              </p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
};
