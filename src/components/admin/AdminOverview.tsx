import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import { useTableTap } from '../../context/TableTapContext';
import {
  computeDashboardMetrics,
  formatInr,
  formatMinutesAgo,
  ORDER_STATUS_LABELS,
} from '../../utils/orderMath';

export const AdminOverview: React.FC = () => {
  const { activeRestaurant, tenantOrders, setAdminTab } = useTableTap();
  const currency = activeRestaurant.settings.currencySymbol;
  const metrics = useMemo(() => computeDashboardMetrics(tenantOrders), [tenantOrders]);

  const kpiCards = [
    { label: "Today's Orders", value: String(metrics.todayOrders), mono: true },
    { label: "Today's Sales", value: formatInr(metrics.todaySales, currency), mono: true },
    { label: 'Total Revenue', value: formatInr(metrics.totalRevenue, currency), mono: true },
    {
      label: 'Average Order Value',
      value: formatInr(metrics.averageOrderValue, currency),
      mono: true,
    },
    { label: 'Pending Orders', value: String(metrics.pendingOrders), mono: true },
    { label: 'Completed Orders', value: String(metrics.completedOrders), mono: true },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
          Restaurant Overview
        </h2>
        <p className="mt-1 text-sm text-[#5E6862]">
          Live operational snapshot for {activeRestaurant.name}.
        </p>
      </div>

      {/* 6-metric flat hairline KPI grid */}
      <section aria-label="Key metrics" className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl bg-white border border-[#E2DDD0] p-5"
          >
            <p className="text-xs font-medium text-[#5E6862]">{kpi.label}</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-[#11382B] tabular-nums">
              {kpi.value}
            </p>
          </div>
        ))}
      </section>

      {/* Popular Dishes + Recent Orders split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-5 rounded-xl bg-white border border-[#E2DDD0] p-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#EFECE3]">
            <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
              Popular Dishes
            </h3>
            <button
              type="button"
              onClick={() => setAdminTab('reports')}
              className="text-xs font-semibold text-[#11382B] hover:underline inline-flex items-center gap-1"
            >
              <span>Full Report</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {metrics.popularDishes.length === 0 ? (
            <p className="py-8 text-sm text-[#7A857E] text-center">
              No dish sales recorded yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-[#EFECE3]">
              {metrics.popularDishes.map((dish, idx) => (
                <li
                  key={dish.name}
                  className="py-3 flex items-center justify-between gap-3 text-sm"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs text-[#7A857E] w-5 tabular-nums">
                      0{idx + 1}
                    </span>
                    <span className="font-medium text-[#1B1F1D] truncate">{dish.name}</span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-xs font-semibold text-[#11382B] tabular-nums block">
                      {formatInr(dish.revenue, currency)}
                    </span>
                    <span className="text-[11px] text-[#7A857E] tabular-nums">
                      {dish.quantity} sold
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="xl:col-span-7 rounded-xl bg-white border border-[#E2DDD0] p-5 overflow-hidden">
          <div className="flex items-center justify-between pb-3 border-b border-[#EFECE3]">
            <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
              Recent Orders
            </h3>
            <button
              type="button"
              onClick={() => setAdminTab('orders')}
              className="text-xs font-semibold text-[#11382B] hover:underline inline-flex items-center gap-1"
            >
              <span>Manage All</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {tenantOrders.length === 0 ? (
            <p className="py-8 text-sm text-[#7A857E] text-center">
              Orders placed via table QR codes will show up here.
            </p>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#EFECE3] text-xs text-[#5E6862]">
                    <th className="py-2.5 pr-3 font-medium">Order</th>
                    <th className="py-2.5 px-3 font-medium">Table / Guest</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 pl-3 font-medium text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE3] text-sm">
                  {tenantOrders.slice(0, 6).map((order) => (
                    <tr key={order.id} className="hover:bg-[#FCFBF8]">
                      <td className="py-3 pr-3 font-mono text-xs font-semibold text-[#11382B] tabular-nums whitespace-nowrap">
                        {order.orderCode}
                        <span className="block font-sans font-normal text-[11px] text-[#7A857E]">
                          {formatMinutesAgo(order.createdAt)}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="font-medium text-[#1B1F1D] block">
                          {order.tableNumber ? `Table ${order.tableNumber}` : 'Takeaway'}
                        </span>
                        <span className="text-xs text-[#5E6862]">{order.customerName}</span>
                      </td>
                      <td className="py-3 px-3 text-xs font-semibold text-[#3E4742] whitespace-nowrap">
                        {ORDER_STATUS_LABELS[order.status]}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono text-xs font-semibold text-[#1B1F1D] tabular-nums whitespace-nowrap">
                        {formatInr(order.totalAmount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
