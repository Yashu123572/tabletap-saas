import React, { useMemo } from 'react';
import { ArrowUpRight, CheckCircle2, Users } from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import { formatInr, formatMinutesAgo, isOrderCancelled, ORDER_STATUS_LABELS } from '../utils/orderMath';

export const WaiterFloorView: React.FC = () => {
  const {
    activeRestaurant,
    tenantTables,
    tenantOrders,
    updateOrderStatus,
    updateOrderPaymentStatus,
    updateTableStatus,
    setActiveTableNumber,
    setWorkspace,
  } = useTableTap();

  const currency = activeRestaurant.settings.currencySymbol;

  const tableSummaries = useMemo(() => {
    return tenantTables.map((table) => {
      const tableOrders = tenantOrders.filter(
        (o) =>
          o.orderType === 'DINE_IN' &&
          o.tableNumber === table.tableNumber &&
          !isOrderCancelled(o.status)
      );
      const activeOrders = tableOrders.filter(
        (o) => o.status !== 'SERVED' || o.paymentStatus === 'PENDING'
      );
      const hasReady = activeOrders.some((o) => o.status === 'READY');
      const unpaidTotal = activeOrders
        .filter((o) => o.paymentStatus === 'PENDING')
        .reduce((sum, o) => sum + o.totalAmount, 0);

      return {
        table,
        activeOrders,
        hasReady,
        unpaidTotal,
      };
    });
  }, [tenantTables, tenantOrders]);

  const readyOrdersCount = tenantOrders.filter((o) => o.status === 'READY').length;
  const occupiedCount = tenantTables.filter((t) => t.status !== 'AVAILABLE').length;

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E2DDD0]">
        <div>
          <p className="text-xs font-medium text-[#5E6862]">
            {activeRestaurant.name} · Waiter & Floor Operations
          </p>
          <h1 className="mt-1 font-editorial text-2xl sm:text-3xl font-semibold text-[#1B1F1D]">
            Floor & Table Service
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm">
          <div>
            <span className="text-xs text-[#5E6862] block">Tables Occupied</span>
            <span className="font-mono font-semibold text-[#1B1F1D] tabular-nums">
              {occupiedCount} / {tenantTables.length}
            </span>
          </div>
          <div>
            <span className="text-xs text-[#5E6862] block">Ready to Serve</span>
            <span className="font-mono font-semibold text-[#15803D] tabular-nums">
              {readyOrdersCount} orders
            </span>
          </div>
        </div>
      </div>

      {/* Floor Table Cards */}
      <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {tableSummaries.map(({ table, activeOrders, hasReady, unpaidTotal }) => (
          <article
            key={table.id}
            className="rounded-2xl bg-white border border-[#E2DDD0] p-5 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[#EFECE3]">
                <div>
                  <h2 className="font-editorial text-xl font-semibold text-[#1B1F1D]">
                    Table {table.tableNumber}
                  </h2>
                  <p className="text-xs text-[#5E6862] mt-0.5 flex items-center gap-1.5">
                    <span>{table.label}</span>
                    <span aria-hidden="true">·</span>
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="tabular-nums">{table.seats} seats</span>
                  </p>
                </div>

                <span
                  className={`text-xs font-bold uppercase tracking-wide ${
                    hasReady
                      ? 'text-[#15803D]'
                      : table.status === 'OCCUPIED'
                        ? 'text-[#B45309]'
                        : 'text-[#5E6862]'
                  }`}
                >
                  {hasReady ? 'Food Ready' : table.status.replace('_', ' ')}
                </span>
              </div>

              {activeOrders.length === 0 ? (
                <p className="mt-4 text-sm text-[#7A857E]">
                  No active orders on this table. Ready for guests.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {activeOrders.map((order) => (
                    <div
                      key={order.id}
                      className="p-3 rounded-xl bg-[#FCFBF8] border border-[#EFECE3]"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#11382B] tabular-nums">
                          {order.orderCode}
                        </span>
                        <span className="font-semibold text-[#1B1F1D]">
                          {ORDER_STATUS_LABELS[order.status]}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#5E6862]">
                        {order.customerName} · {order.items.reduce((s, i) => s + i.quantity, 0)} items ·{' '}
                        {formatMinutesAgo(order.createdAt)}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        {order.status === 'READY' && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(order.id, 'SERVED')}
                            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B] inline-flex items-center gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#C5F277]" />
                            <span>Mark Served</span>
                          </button>
                        )}
                        {order.paymentStatus === 'PENDING' && (
                          <button
                            type="button"
                            onClick={() => updateOrderPaymentStatus(order.id, 'PAID')}
                            className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#C5F277] text-[#11382B] hover:bg-[#B4E65E]"
                          >
                            Mark Cash Paid ({formatInr(order.totalAmount, currency)})
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 pt-4 border-t border-[#EFECE3] flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] text-[#7A857E] block">Pending Bill</span>
                <span className="font-mono text-sm font-semibold text-[#1B1F1D] tabular-nums">
                  {formatInr(unpaidTotal, currency)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {table.status !== 'AVAILABLE' ? (
                  <button
                    type="button"
                    onClick={() => updateTableStatus(table.id, 'AVAILABLE')}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2DDD0] text-[#3E4742] hover:bg-[#F8F6F0]"
                  >
                    Free Table
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateTableStatus(table.id, 'OCCUPIED')}
                    className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border border-[#E2DDD0] text-[#3E4742] hover:bg-[#F8F6F0]"
                  >
                    Seat Guests
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTableNumber(table.tableNumber);
                    setWorkspace('customer');
                  }}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#F2F7F4] text-[#11382B] hover:bg-[#E5EFEA] inline-flex items-center gap-1"
                >
                  <span>Order</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
};
