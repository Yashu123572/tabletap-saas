import React, { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Flame, UtensilsCrossed } from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import type { Order, OrderStatus } from '../types/tabletap';
import { formatMinutesAgo, isOrderCancelled, ORDER_STATUS_LABELS } from '../utils/orderMath';
import { ConfirmDialog } from './ConfirmDialog';

type KdsFilter = 'ACTIVE' | 'RECEIVED' | 'PREPARING' | 'READY' | 'DONE';

export const KitchenKdsView: React.FC = () => {
  const { activeRestaurant, isCloudConnected, tenantOrders, updateOrderStatus } = useTableTap();
  const [filter, setFilter] = useState<KdsFilter>('ACTIVE');
  const [rejectTarget, setRejectTarget] = useState<Order | null>(null);
  const [rejectReason, setRejectReason] = useState('Item temporarily out of stock');

  const counts = useMemo(() => {
    return {
      active: tenantOrders.filter((o) =>
        ['RECEIVED', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)
      ).length,
      received: tenantOrders.filter((o) => o.status === 'RECEIVED').length,
      preparing: tenantOrders.filter((o) => o.status === 'ACCEPTED' || o.status === 'PREPARING')
        .length,
      ready: tenantOrders.filter((o) => o.status === 'READY').length,
      done: tenantOrders.filter((o) => o.status === 'SERVED' || isOrderCancelled(o.status)).length,
    };
  }, [tenantOrders]);

  const visibleOrders = useMemo(() => {
    return tenantOrders.filter((order) => {
      if (filter === 'ACTIVE') {
        return ['RECEIVED', 'ACCEPTED', 'PREPARING', 'READY'].includes(order.status);
      }
      if (filter === 'RECEIVED') return order.status === 'RECEIVED';
      if (filter === 'PREPARING') return order.status === 'ACCEPTED' || order.status === 'PREPARING';
      if (filter === 'READY') return order.status === 'READY';
      return order.status === 'SERVED' || isOrderCancelled(order.status);
    });
  }, [tenantOrders, filter]);

  const handleConfirmReject = () => {
    if (!rejectTarget) return;
    updateOrderStatus(rejectTarget.id, 'CANCELLED', rejectReason.trim() || 'Cancelled by kitchen');
    setRejectTarget(null);
  };

  const getStatusTextTone = (status: OrderStatus): string => {
    switch (status) {
      case 'RECEIVED':
        return 'text-[#B45309]';
      case 'ACCEPTED':
        return 'text-[#1D4ED8]';
      case 'PREPARING':
        return 'text-[#11382B]';
      case 'READY':
        return 'text-[#15803D]';
      case 'CANCELLED':
      case 'REJECTED':
        return 'text-[#B91C1C]';
      default:
        return 'text-[#5E6862]';
    }
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
      {/* KDS Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[#E2DDD0]">
        <div>
          <p className="text-xs font-medium text-[#5E6862]">
            {activeRestaurant.name} ·{' '}
            {isCloudConnected ? 'Supabase Realtime Active' : 'Demo Mode (Cross-Tab Live Sync)'}
          </p>
          <h1 className="mt-1 font-editorial text-2xl sm:text-3xl font-semibold text-[#1B1F1D]">
            Kitchen Display System
          </h1>
        </div>

        <div
          role="tablist"
          aria-label="Kitchen order queues"
          className="flex items-center gap-1 p-1 bg-[#EFECE3] rounded-xl overflow-x-auto"
        >
          {(
            [
              { id: 'ACTIVE', label: `Active (${counts.active})` },
              { id: 'RECEIVED', label: `New Orders (${counts.received})` },
              { id: 'PREPARING', label: `Preparing (${counts.preparing})` },
              { id: 'READY', label: `Ready (${counts.ready})` },
              { id: 'DONE', label: `Closed (${counts.done})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={filter === tab.id}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                filter === tab.id
                  ? 'bg-white text-[#11382B] shadow-xs'
                  : 'text-[#5E6862] hover:text-[#1B1F1D]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Order Ticket Grid */}
      {visibleOrders.length === 0 ? (
        <div className="mt-8 rounded-2xl bg-white border border-[#E2DDD0] p-12 text-center">
          <UtensilsCrossed className="w-9 h-9 text-[#11382B]/30 mx-auto" aria-hidden="true" />
          <p className="mt-3 font-editorial text-xl font-semibold text-[#1B1F1D]">
            No orders in this queue
          </p>
          <p className="mt-1 text-sm text-[#5E6862]">
            New table QR orders will appear here automatically as customers confirm their carts.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {visibleOrders.map((order) => (
            <article
              key={order.id}
              className="rounded-2xl bg-white border border-[#E2DDD0] flex flex-col justify-between overflow-hidden"
            >
              <div className="p-5">
                {/* Ticket Header */}
                <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-[#EFECE3]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-lg font-bold text-[#1B1F1D] tabular-nums">
                        {order.orderCode}
                      </span>
                      <span className="text-[#7A857E]" aria-hidden="true">·</span>
                      <span className="text-sm font-semibold text-[#11382B]">
                        {order.orderType === 'DINE_IN'
                          ? `Table ${order.tableNumber || '?'}`
                          : 'Takeaway'}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#5E6862]">
                      {order.customerName} ·{' '}
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="w-3 h-3" aria-hidden="true" />
                        {formatMinutesAgo(order.createdAt)}
                      </span>
                    </p>
                  </div>

                  <span
                    className={`text-xs font-bold uppercase tracking-wide whitespace-nowrap ${getStatusTextTone(
                      order.status
                    )}`}
                  >
                    {ORDER_STATUS_LABELS[order.status]}
                  </span>
                </div>

                {/* Ordered Items List */}
                <ul className="mt-4 space-y-3">
                  {order.items.map((item) => (
                    <li key={item.id} className="text-sm">
                      <div className="flex items-start gap-2.5">
                        <span className="font-mono font-bold text-[#11382B] bg-[#F2F7F4] px-2 py-0.5 rounded text-xs tabular-nums shrink-0">
                          {item.quantity}×
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-[#1B1F1D] leading-snug">
                            {item.itemName}
                          </p>
                          {(item.variantName || item.addons.length > 0) && (
                            <p className="text-xs text-[#5E6862] mt-0.5">
                              {item.variantName}
                              {item.addons.length > 0 &&
                                ` · +${item.addons.map((a) => a.name).join(', ')}`}
                            </p>
                          )}
                          {item.specialInstructions && (
                            <p className="mt-1.5 text-xs font-medium text-[#92400E] bg-[#FEF3C7] px-2.5 py-1.5 rounded-lg">
                              Kitchen note: {item.specialInstructions}
                            </p>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                {order.notes && (
                  <p className="mt-4 text-xs font-medium text-[#11382B] bg-[#F2F7F4] px-3 py-2 rounded-lg">
                    Order note: {order.notes}
                  </p>
                )}

                {order.rejectionReason && (
                  <p className="mt-3 text-xs font-medium text-[#B91C1C]">
                    Cancelled: {order.rejectionReason}
                  </p>
                )}
              </div>

              {/* Action Footer — Large 44px+ Touch Targets for Kitchen Speed */}
              <div className="px-5 py-4 bg-[#FCFBF8] border-t border-[#EFECE3] flex items-center gap-2.5">
                {order.status === 'RECEIVED' && (
                  <>
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, 'ACCEPTED')}
                      className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] transition-colors"
                    >
                      Accept Order
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectTarget(order)}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#FECACA] bg-white text-[#B91C1C] text-sm font-semibold hover:bg-[#FEF2F2] transition-colors"
                    >
                      Cancel
                    </button>
                  </>
                )}

                {order.status === 'ACCEPTED' && (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'PREPARING')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <Flame className="w-4 h-4 text-[#C5F277]" aria-hidden="true" />
                    <span>Start Preparing</span>
                  </button>
                )}

                {order.status === 'PREPARING' && (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'READY')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C5F277] text-[#11382B] text-sm font-bold hover:bg-[#B4E65E] transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                    <span>Mark Ready to Serve</span>
                  </button>
                )}

                {order.status === 'READY' && (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'SERVED')}
                    className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] transition-colors"
                  >
                    Mark Served
                  </button>
                )}

                {(order.status === 'SERVED' || isOrderCancelled(order.status)) && (
                  <p className="w-full text-center text-xs font-medium text-[#7A857E] py-1">
                    Closed · {ORDER_STATUS_LABELS[order.status]}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Cancel Order Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title={`Cancel Order ${rejectTarget?.orderCode || ''}?`}
        description="The customer will immediately see that this order has been cancelled."
        confirmLabel="Cancel Order"
        destructive
        onConfirm={handleConfirmReject}
        onCancel={() => setRejectTarget(null)}
      >
        <label htmlFor="reject-reason-input" className="block text-xs font-semibold text-[#1B1F1D]">
          Reason for customer
        </label>
        <input
          id="reject-reason-input"
          type="text"
          value={rejectReason}
          onChange={(e) => setRejectReason(e.target.value)}
          className="mt-1.5 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
        />
      </ConfirmDialog>
    </main>
  );
};
