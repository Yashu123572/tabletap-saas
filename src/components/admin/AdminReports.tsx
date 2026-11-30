import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { useTableTap } from '../../context/TableTapContext';
import {
  computeDashboardMetrics,
  computeSalesSeries,
  formatInr,
  generateOrdersCsv,
  isOrderCancelled,
} from '../../utils/orderMath';

export const AdminReports: React.FC = () => {
  const { activeRestaurant, tenantOrders, notify } = useTableTap();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const currency = activeRestaurant.settings.currencySymbol;

  const metrics = useMemo(() => computeDashboardMetrics(tenantOrders), [tenantOrders]);
  const series = useMemo(() => computeSalesSeries(tenantOrders, period), [tenantOrders, period]);
  const maxRevenue = useMemo(
    () => Math.max(1, ...series.map((b) => b.revenue)),
    [series]
  );

  const orderSplit = useMemo(() => {
    const valid = tenantOrders.filter((o) => !isOrderCancelled(o.status));
    const dineIn = valid.filter((o) => o.orderType === 'DINE_IN');
    const takeaway = valid.filter((o) => o.orderType === 'TAKEAWAY');
    return {
      dineInCount: dineIn.length,
      dineInRev: dineIn.reduce((s, o) => s + o.totalAmount, 0),
      takeawayCount: takeaway.length,
      takeawayRev: takeaway.reduce((s, o) => s + o.totalAmount, 0),
    };
  }, [tenantOrders]);

  const handleExportCsv = () => {
    const csv = generateOrdersCsv(tenantOrders);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${activeRestaurant.slug}-sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    notify('Sales report exported as CSV', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
            Sales Reports & Dish Analytics
          </h2>
          <p className="mt-1 text-sm text-[#5E6862]">
            Daily, weekly, and monthly sales performance with one-click CSV export.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="inline-flex p-1 rounded-xl bg-[#EFECE3]">
            {(['daily', 'weekly', 'monthly'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${
                  period === p ? 'bg-white text-[#11382B] shadow-xs' : 'text-[#5E6862]'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#11382B] text-white text-xs font-semibold hover:bg-[#0A241B] inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#C5F277]" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Revenue Bar Chart */}
      <section className="rounded-xl bg-white border border-[#E2DDD0] p-6">
        <div className="flex items-center justify-between">
          <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D] capitalize">
            {period} Sales Revenue
          </h3>
          <span className="font-mono text-xs text-[#5E6862] tabular-nums">
            Total {formatInr(metrics.totalRevenue, currency)} · {metrics.totalOrders} orders
          </span>
        </div>

        <div className="mt-6 grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-7 gap-3 items-end h-52">
          {series.map((bucket) => {
            const pct = Math.max(4, Math.round((bucket.revenue / maxRevenue) * 100));
            return (
              <div key={bucket.label} className="flex flex-col items-center h-full justify-end gap-2">
                <span className="font-mono text-[11px] font-semibold text-[#11382B] tabular-nums">
                  {bucket.revenue > 0 ? formatInr(bucket.revenue, currency) : '—'}
                </span>
                <div className="w-full max-w-[44px] flex-1 flex items-end bg-[#F8F6F0] rounded-t-lg overflow-hidden">
                  <div
                    style={{ height: `${bucket.revenue > 0 ? pct : 3}%` }}
                    className={`w-full rounded-t-lg transition-all duration-300 ${
                      bucket.revenue > 0 ? 'bg-[#11382B]' : 'bg-[#E2DDD0]'
                    }`}
                  />
                </div>
                <div className="text-center">
                  <p className="text-[11px] font-medium text-[#3E4742] whitespace-nowrap">
                    {bucket.label}
                  </p>
                  <p className="text-[10px] font-mono text-[#7A857E] tabular-nums">
                    {bucket.orders} ord
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Channel Split + Best-Selling Dishes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 rounded-xl bg-white border border-[#E2DDD0] p-5 space-y-4">
          <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
            Order Channel Breakdown
          </h3>
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-[#FCFBF8] border border-[#EFECE3] flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-[#1B1F1D]">Dine-in QR Orders</p>
                <p className="text-xs text-[#5E6862] tabular-nums">{orderSplit.dineInCount} orders</p>
              </div>
              <span className="font-mono text-base font-semibold text-[#11382B] tabular-nums">
                {formatInr(orderSplit.dineInRev, currency)}
              </span>
            </div>
            <div className="p-4 rounded-xl bg-[#FCFBF8] border border-[#EFECE3] flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-[#1B1F1D]">Takeaway Pickup</p>
                <p className="text-xs text-[#5E6862] tabular-nums">{orderSplit.takeawayCount} orders</p>
              </div>
              <span className="font-mono text-base font-semibold text-[#11382B] tabular-nums">
                {formatInr(orderSplit.takeawayRev, currency)}
              </span>
            </div>
          </div>
        </section>

        <section className="lg:col-span-7 rounded-xl bg-white border border-[#E2DDD0] p-5">
          <h3 className="font-editorial text-lg font-semibold text-[#1B1F1D]">
            Best-Selling Dishes
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#EFECE3] text-xs text-[#5E6862]">
                  <th className="py-2 pr-3 font-medium">Dish</th>
                  <th className="py-2 px-3 font-medium text-right">Qty Sold</th>
                  <th className="py-2 pl-3 font-medium text-right">Gross Sales</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE3] text-sm">
                {metrics.popularDishes.map((dish) => (
                  <tr key={dish.name}>
                    <td className="py-2.5 pr-3 font-medium text-[#1B1F1D]">{dish.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3E4742]">
                      {dish.quantity}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono font-semibold tabular-nums text-[#11382B]">
                      {formatInr(dish.revenue, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
};
