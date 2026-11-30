import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { useTableTap } from '../../context/TableTapContext';
import type { OrderStatus } from '../../types/tabletap';
import {
  formatInr,
  getNextOrderStatus,
  isOrderCancelled,
  ORDER_STATUS_LABELS,
} from '../../utils/orderMath';

export const AdminOrdersManager: React.FC = () => {
  const { activeRestaurant, tenantOrders, updateOrderStatus, updateOrderPaymentStatus } =
    useTableTap();

  const currency = activeRestaurant.settings.currencySymbol;
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenantOrders.filter((order) => {
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'CANCELLED') {
          if (!isOrderCancelled(order.status)) return false;
        } else if (order.status !== statusFilter) {
          return false;
        }
      }
      if (dateFilter && order.createdAt.slice(0, 10) !== dateFilter) return false;
      if (q) {
        const hay = `${order.orderCode} ${order.customerName} ${order.tableNumber || 'takeaway'}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tenantOrders, statusFilter, dateFilter, search]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-editorial text-2xl font-semibold text-[#1B1F1D]">
          Order Management & History
        </h2>
        <p className="mt-1 text-sm text-[#5E6862]">
          Search orders, inspect status audit logs, advance fulfillment, and settle cash bills.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-xl bg-white border border-[#E2DDD0] p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#7A857E] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Order ID, guest name, or table..."
            aria-label="Search orders"
            className="w-full min-h-[40px] pl-9 pr-3 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
          />
        </div>

        <select
          aria-label="Filter orders by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[40px] px-3 py-2 text-sm rounded-lg border border-[#E2DDD0] bg-white focus:outline-none focus:border-[#11382B]"
        >
          <option value="ALL">All Statuses</option>
          {(['RECEIVED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED'] as OrderStatus[]).map(
            (st) => (
              <option key={st} value={st}>
                {ORDER_STATUS_LABELS[st]}
              </option>
            )
          )}
        </select>

        <input
          type="date"
          aria-label="Filter orders by date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="min-h-[40px] px-3 py-2 text-sm font-mono rounded-lg border border-[#E2DDD0] bg-white focus:outline-none focus:border-[#11382B]"
        />

        {(search || statusFilter !== 'ALL' || dateFilter) && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('ALL');
              setDateFilter('');
            }}
            className="min-h-[40px] px-3 text-xs font-semibold text-[#11382B] hover:underline whitespace-nowrap"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Orders List */}
      <div className="rounded-xl bg-white border border-[#E2DDD0] overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#7A857E]">
            No orders match the selected filters.
          </div>
        ) : (
          <div className="divide-y divide-[#EFECE3]">
            {filteredOrders.map((order) => {
              const isExpanded = expandedId === order.id;
              const nextStatus = getNextOrderStatus(order.status);

              return (
                <div key={order.id} className="p-4 sm:p-5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-mono text-sm font-bold text-[#11382B] tabular-nums">
                        {order.orderCode}
                      </span>
                      <span className="text-sm font-semibold text-[#1B1F1D]">
                        {order.tableNumber ? `Table ${order.tableNumber}` : 'Takeaway'}
                      </span>
                      <span className="text-sm text-[#5E6862]">{order.customerName}</span>
                      <span className="text-xs text-[#7A857E] font-mono tabular-nums">
                        {new Date(order.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-sm font-semibold text-[#1B1F1D] tabular-nums">
                        {formatInr(order.totalAmount, currency)}
                      </span>
                      <span className="text-xs font-semibold text-[#3E4742]">
                        {ORDER_STATUS_LABELS[order.status]} · {order.paymentStatus}
                      </span>

                      {nextStatus && (
                        <button
                          type="button"
                          onClick={() => updateOrderStatus(order.id, nextStatus)}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B] whitespace-nowrap"
                        >
                          Mark {ORDER_STATUS_LABELS[nextStatus]}
                        </button>
                      )}

                      {order.paymentStatus === 'PENDING' && !isOrderCancelled(order.status) && (
                        <button
                          type="button"
                          onClick={() => updateOrderPaymentStatus(order.id, 'PAID')}
                          className="min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#C5F277] text-[#11382B] hover:bg-[#B4E65E] whitespace-nowrap"
                        >
                          Mark Paid
                        </button>
                      )}

                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedId(isExpanded ? null : order.id)}
                        className="min-h-[36px] px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#E2DDD0] text-[#3E4742] hover:bg-[#F8F6F0] inline-flex items-center gap-1"
                      >
                        <span>Details</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-4 pt-4 border-t border-[#EFECE3] grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                      <div>
                        <p className="text-xs font-semibold text-[#5E6862]">Ordered Items</p>
                        <ul className="mt-2 space-y-2">
                          {order.items.map((item) => (
                            <li key={item.id} className="flex justify-between gap-3 text-xs">
                              <div>
                                <span className="font-mono font-semibold">{item.quantity}×</span>{' '}
                                <span className="font-medium text-[#1B1F1D]">{item.itemName}</span>
                                {item.variantName && (
                                  <span className="text-[#5E6862]"> ({item.variantName})</span>
                                )}
                                {item.specialInstructions && (
                                  <p className="text-[#92400E] mt-0.5">
                                    Note: {item.specialInstructions}
                                  </p>
                                )}
                              </div>
                              <span className="font-mono tabular-nums text-[#3E4742]">
                                {formatInr(item.lineTotal, currency)}
                              </span>
                            </li>
                          ))}
                        </ul>
                        <div className="mt-3 pt-2 border-t border-[#EFECE3] text-xs space-y-1 text-[#5E6862]">
                          <div className="flex justify-between">
                            <span>Subtotal</span>
                            <span className="font-mono tabular-nums">{formatInr(order.subtotal, currency)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>GST</span>
                            <span className="font-mono tabular-nums">{formatInr(order.taxAmount, currency)}</span>
                          </div>
                          <div className="flex justify-between font-semibold text-[#1B1F1D]">
                            <span>Total</span>
                            <span className="font-mono tabular-nums">{formatInr(order.totalAmount, currency)}</span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <p className="text-xs font-semibold text-[#5E6862]">Status Audit History</p>
                        <ol className="mt-2 space-y-2">
                          {order.history.map((h) => (
                            <li key={h.id} className="text-xs flex items-center justify-between gap-2">
                              <div>
                                <span className="font-semibold text-[#11382B]">
                                  {ORDER_STATUS_LABELS[h.status]}
                                </span>
                                <span className="text-[#5E6862]"> · by {h.changedBy}</span>
                                {h.note && <span className="text-[#7A857E]"> ({h.note})</span>}
                              </div>
                              <span className="font-mono text-[11px] text-[#7A857E] tabular-nums">
                                {new Date(h.createdAt).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
