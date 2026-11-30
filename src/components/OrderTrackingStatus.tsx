import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Copy,
  KeyRound,
  Receipt,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import type { Order, OrderStatus } from '../types/tabletap';
import {
  formatInr,
  formatMinutesAgo,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_SEQUENCE,
} from '../utils/orderMath';
import {
  formatDisplayOrderToken,
  getOrderStatusProgress,
  isActiveTrackingStatus,
} from '../utils/orderTracking';

export interface OrderTrackingStatusProps {
  isOpen: boolean;
  onClose: () => void;
  /** Optional unique order token (UUID or orderId:token) to auto-fetch when opened. */
  initialToken?: string | null;
  /** Optional order ID hint when using composite lookup alongside initialToken. */
  initialOrderId?: string | null;
  /** Optional currency symbol override (defaults to active restaurant setting). */
  currencySymbol?: string;
}

const POLL_INTERVAL_MS = 8000;

export const OrderTrackingStatus: React.FC<OrderTrackingStatusProps> = ({
  isOpen,
  onClose,
  initialToken = null,
  initialOrderId = null,
  currencySymbol,
}) => {
  const { activeRestaurant, fetchOrderStatusByToken, notify } = useTableTap();

  const [tokenInput, setTokenInput] = useState(initialToken || '');
  const [activeToken, setActiveToken] = useState<string | null>(initialToken || null);
  const [activeOrderIdHint, setActiveOrderIdHint] = useState<string | null>(initialOrderId || null);
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showLookupForm, setShowLookupForm] = useState(!initialToken);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const currency = currencySymbol || activeRestaurant.settings.currencySymbol || '₹';

  const loadOrderByToken = useCallback(
    async (
      rawToken: string,
      opts?: { orderIdHint?: string | null; silent?: boolean }
    ) => {
      if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setErrorMessage('');
      }

      try {
        const result = await fetchOrderStatusByToken(rawToken, opts?.orderIdHint ?? null);
        if (result.ok) {
          const canonical = formatDisplayOrderToken(result.order);
          setOrder(result.order);
          setActiveToken(canonical);
          setActiveOrderIdHint(result.order.id);
          setTokenInput(canonical);
          setShowLookupForm(false);
          setErrorMessage('');
          setLastSyncedAt(new Date());
        } else {
          if (!opts?.silent) {
            setOrder(null);
            setShowLookupForm(true);
          }
          setErrorMessage(result.error);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [fetchOrderStatusByToken]
  );

  // Sync modal state whenever it opens or receives a new initial token
  useEffect(() => {
    if (!isOpen) return;

    if (initialToken && initialToken.trim()) {
      const cleanToken = initialToken.trim();
      setTokenInput(cleanToken);
      setActiveToken(cleanToken);
      setActiveOrderIdHint(initialOrderId || null);
      setShowLookupForm(false);
      void loadOrderByToken(cleanToken, { orderIdHint: initialOrderId || null });
    } else {
      setOrder(null);
      setActiveToken(null);
      setActiveOrderIdHint(null);
      setTokenInput('');
      setErrorMessage('');
      setShowLookupForm(true);
    }
  }, [isOpen, initialToken, initialOrderId, loadOrderByToken]);

  // Focus token input when lookup form is displayed
  useEffect(() => {
    if (isOpen && showLookupForm) {
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen, showLookupForm]);

  // Close modal on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  // Auto-poll database while modal is open and order is in an active kitchen stage
  useEffect(() => {
    if (!isOpen || !activeToken || !order || !isActiveTrackingStatus(order.status)) {
      return;
    }

    const interval = window.setInterval(() => {
      void loadOrderByToken(activeToken, {
        orderIdHint: activeOrderIdHint,
        silent: true,
      });
    }, POLL_INTERVAL_MS);

    return () => window.clearInterval(interval);
  }, [isOpen, activeToken, activeOrderIdHint, order, loadOrderByToken]);

  const progress = useMemo(
    () => (order ? getOrderStatusProgress(order.status) : null),
    [order]
  );

  // Map latest history timestamp per stage for inline stepper clarity
  const stepTimeByStatus = useMemo(() => {
    const map = new Map<OrderStatus, string>();
    if (!order) return map;
    for (const entry of order.history) {
      map.set(entry.status, entry.createdAt);
    }
    return map;
  }, [order]);

  const displayToken = order ? formatDisplayOrderToken(order) : activeToken || '';

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await loadOrderByToken(tokenInput, { orderIdHint: null });
  };

  const handleManualRefresh = async () => {
    if (!activeToken || refreshing) return;
    await loadOrderByToken(activeToken, {
      orderIdHint: activeOrderIdHint,
      silent: true,
    });
  };

  const handleCopyToken = async () => {
    if (!displayToken) return;
    try {
      await navigator.clipboard.writeText(displayToken);
      setCopiedToken(true);
      notify('Order tracking token copied to clipboard.', 'success');
      window.setTimeout(() => setCopiedToken(false), 2200);
    } catch {
      notify('Could not copy automatically — select and copy the token above.', 'info');
    }
  };

  if (!isOpen) return null;

  const formattedSyncTime = lastSyncedAt
    ? lastSyncedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-tracking-status-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-lg max-h-[90vh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white border border-[#E2DDD0] shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-[#E2DDD0] flex items-start justify-between gap-4 bg-white">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#11382B]">Order Tracking Status</p>
            <h2
              id="order-tracking-status-title"
              className="mt-0.5 font-editorial text-2xl font-semibold text-[#1B1F1D] truncate"
            >
              {order ? (
                <>
                  Order <span className="font-mono tabular-nums">{order.orderCode}</span>
                </>
              ) : (
                'Track Your Order'
              )}
            </h2>
            {order && (
              <p className="mt-1 text-xs text-[#5E6862]">
                {order.tableNumber ? `Table ${order.tableNumber}` : 'Takeaway'}
                {' · '}
                {order.customerName}
                {' · '}
                Placed {formatMinutesAgo(order.createdAt)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order tracking status"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#3E4742] hover:bg-[#F8F6F0] transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Token Lookup Form */}
          {showLookupForm && (
            <form onSubmit={handleLookupSubmit} noValidate className="space-y-3.5">
              <div>
                <label
                  htmlFor="order-tracking-token-input"
                  className="block text-xs font-semibold text-[#1B1F1D]"
                >
                  Unique Order Token
                </label>
                <p className="mt-1 text-xs text-[#5E6862] leading-relaxed">
                  Paste the unique token from your order confirmation receipt to fetch live kitchen
                  updates directly from the database.
                </p>
                <div className="mt-2.5 relative">
                  <KeyRound
                    className="w-4 h-4 text-[#7A857E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={inputRef}
                    id="order-tracking-token-input"
                    type="text"
                    value={tokenInput}
                    onChange={(e) => {
                      setTokenInput(e.target.value);
                      if (errorMessage) setErrorMessage('');
                    }}
                    placeholder="e.g. a1b2c3d4-1003-4a5b-8c9d-000000001003"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm font-mono bg-[#FCFBF8] border border-[#E2DDD0] rounded-xl text-[#1B1F1D] placeholder:text-[#7A857E] placeholder:font-sans focus:outline-none focus:border-[#11382B]"
                  />
                </div>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
                >
                  <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {loading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                      <span>Fetching Status...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4 text-[#C5F277]" aria-hidden="true" />
                      <span>Check Order Status</span>
                    </>
                  )}
                </button>
                {order && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowLookupForm(false);
                      setErrorMessage('');
                    }}
                    className="min-h-[44px] px-4 py-2.5 rounded-xl border border-[#E2DDD0] text-sm font-semibold text-[#3E4742] hover:bg-[#F8F6F0] transition-colors whitespace-nowrap"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}

          {/* Initial Loading Skeleton */}
          {loading && !order && !showLookupForm && (
            <div className="space-y-4 py-4" aria-live="polite" aria-busy="true">
              <div className="h-20 rounded-xl bg-[#F2F7F4] animate-pulse" />
              <div className="space-y-3">
                <div className="h-7 w-3/4 rounded-lg bg-[#EFECE3] animate-pulse" />
                <div className="h-7 w-2/3 rounded-lg bg-[#EFECE3] animate-pulse" />
                <div className="h-7 w-1/2 rounded-lg bg-[#EFECE3] animate-pulse" />
              </div>
              <p className="text-xs text-[#5E6862] text-center">
                Fetching latest kitchen status...
              </p>
            </div>
          )}

          {/* Loaded Order Status Details */}
          {order && progress && !showLookupForm && (
            <>
              {/* Live Status Summary Panel */}
              <div aria-live="polite">
                {progress.isCancelled ? (
                  <div
                    role="alert"
                    className="p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA]"
                  >
                    <p className="text-sm font-semibold text-[#B91C1C]">
                      Order Cancelled by Kitchen
                    </p>
                    <p className="mt-1 text-xs text-[#7F1D1D] leading-relaxed">
                      Reason: {order.rejectionReason || 'Item currently unavailable.'}
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#F2F7F4] border border-[#D8E7DF]">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#11382B] tabular-nums">
                          Step {progress.stepIndex + 1} of {progress.totalSteps}
                          {' · '}
                          {progress.label}
                        </p>
                        <h3 className="mt-0.5 font-editorial text-lg font-semibold text-[#11382B]">
                          {progress.headline}
                        </h3>
                        <p className="mt-1 text-xs text-[#3E4742] leading-relaxed">
                          {progress.guidance}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleManualRefresh}
                        disabled={refreshing}
                        aria-label="Refresh order status"
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-[#D8E7DF] text-xs font-semibold text-[#11382B] hover:bg-[#E8F2EC] disabled:opacity-60 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>{refreshing ? 'Syncing' : 'Refresh'}</span>
                      </button>
                    </div>

                    {/* Progress Bar */}
                    <div
                      className="mt-3.5 h-2 w-full rounded-full bg-[#DCEAE2] overflow-hidden"
                      role="progressbar"
                      aria-valuenow={progress.percent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Order progress: ${progress.label}`}
                    >
                      <div
                        className="h-full rounded-full bg-[#11382B] transition-all duration-300"
                        style={{ width: `${progress.percent}%` }}
                      />
                    </div>

                    {formattedSyncTime && (
                      <p className="mt-2 text-[11px] text-[#5E6862] tabular-nums">
                        Last checked at {formattedSyncTime}
                        {isActiveTrackingStatus(order.status) && ' · Auto-updates every 8s'}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 p-3 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]"
                >
                  <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Unique Order Token Strip */}
              <div className="p-3.5 rounded-xl bg-[#FCFBF8] border border-[#E2DDD0] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-[#5E6862]">Unique Order Token</p>
                  <p
                    className="mt-0.5 font-mono text-xs font-semibold text-[#1B1F1D] truncate"
                    title={displayToken}
                  >
                    {displayToken}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyToken}
                  aria-label="Copy unique order token"
                  className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#E2DDD0] bg-white text-xs font-semibold text-[#11382B] hover:bg-[#F2F7F4] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  {copiedToken ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#15803D]" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Token</span>
                    </>
                  )}
                </button>
              </div>

              {/* 5-Stage Kitchen Progress Stepper */}
              {!progress.isCancelled && (
                <ol className="space-y-3" aria-label="Order preparation stages">
                  {ORDER_STATUS_SEQUENCE.map((step, idx) => {
                    const done = idx <= progress.stepIndex;
                    const isCurrent = idx === progress.stepIndex;
                    const stageTime = stepTimeByStatus.get(step);
                    return (
                      <li key={step} className="flex items-center gap-3">
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                            done
                              ? 'bg-[#11382B] text-[#C5F277]'
                              : 'bg-[#EFECE3] text-[#7A857E]'
                          }`}
                        >
                          {done ? <Check className="w-4 h-4" aria-hidden="true" /> : idx + 1}
                        </div>
                        <div className="flex-1 flex items-center justify-between gap-2 min-w-0">
                          <span
                            className={`text-sm ${
                              isCurrent
                                ? 'font-semibold text-[#11382B]'
                                : done
                                  ? 'font-medium text-[#1B1F1D]'
                                  : 'text-[#7A857E]'
                            }`}
                          >
                            {ORDER_STATUS_LABELS[step]}
                          </span>
                          <span className="text-xs text-[#5E6862] tabular-nums whitespace-nowrap">
                            {isCurrent ? (
                              <span className="font-medium text-[#11382B] inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                                Current Stage
                              </span>
                            ) : stageTime ? (
                              formatMinutesAgo(stageTime)
                            ) : null}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              {/* Chronological Status Updates */}
              {order.history.length > 0 && (
                <div className="pt-4 border-t border-[#E2DDD0]">
                  <h3 className="text-xs font-semibold text-[#5E6862]">Recent Updates</h3>
                  <ul className="mt-2.5 space-y-2">
                    {[...order.history].reverse().slice(0, 4).map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-baseline justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0 text-[#3E4742]">
                          <span className="font-semibold text-[#1B1F1D]">
                            {ORDER_STATUS_LABELS[entry.status]}
                          </span>
                          {entry.changedBy && (
                            <span className="text-[#5E6862]"> · {entry.changedBy}</span>
                          )}
                          {entry.note && (
                            <span className="text-[#5E6862]"> — {entry.note}</span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-[#7A857E] tabular-nums whitespace-nowrap shrink-0">
                          {formatMinutesAgo(entry.createdAt)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Digital Receipt Summary */}
              <div className="pt-4 border-t border-[#E2DDD0]">
                <div className="flex items-center justify-between text-xs font-semibold text-[#5E6862]">
                  <span className="inline-flex items-center gap-1.5">
                    <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                    Order Summary
                  </span>
                  <span>
                    {order.paymentMethod} · {order.paymentStatus}
                  </span>
                </div>

                <ul className="mt-3 space-y-2 text-sm">
                  {order.items.map((item) => (
                    <li key={item.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="font-mono font-semibold tabular-nums mr-1.5">
                          {item.quantity}×
                        </span>
                        <span className="text-[#1B1F1D]">{item.itemName}</span>
                        {item.variantName && (
                          <span className="text-xs text-[#5E6862]"> ({item.variantName})</span>
                        )}
                        {item.addons.length > 0 && (
                          <p className="text-xs text-[#5E6862]">
                            Add-ons: {item.addons.map((a) => a.name).join(', ')}
                          </p>
                        )}
                        {item.specialInstructions && (
                          <p className="text-xs text-[#11382B]">Note: {item.specialInstructions}</p>
                        )}
                      </div>
                      <span className="font-mono text-[#3E4742] tabular-nums whitespace-nowrap">
                        {formatInr(item.lineTotal, currency)}
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 pt-3 border-t border-[#EFECE3] space-y-1 text-xs text-[#5E6862]">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span className="font-mono tabular-nums">
                      {formatInr(order.subtotal, currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Tax (GST)</span>
                    <span className="font-mono tabular-nums">
                      {formatInr(order.taxAmount, currency)}
                    </span>
                  </div>
                  {order.serviceCharge > 0 && (
                    <div className="flex justify-between">
                      <span>Service Charge</span>
                      <span className="font-mono tabular-nums">
                        {formatInr(order.serviceCharge, currency)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2 border-t border-[#EFECE3] flex justify-between text-sm font-semibold text-[#1B1F1D]">
                    <span>Total Payable</span>
                    <span className="font-mono text-[#11382B] tabular-nums">
                      {formatInr(order.totalAmount, currency)}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 border-t border-[#E2DDD0] bg-[#FCFBF8] flex items-center justify-between gap-3">
          {order && !showLookupForm ? (
            <button
              type="button"
              onClick={() => {
                setShowLookupForm(true);
                setTokenInput('');
                setErrorMessage('');
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#E2DDD0] bg-white text-xs sm:text-sm font-semibold text-[#3E4742] hover:bg-[#F8F6F0] transition-colors whitespace-nowrap"
            >
              Track Another Order
            </button>
          ) : (
            <span className="text-xs text-[#5E6862]">Private token-verified lookup</span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-5 py-2 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] transition-colors whitespace-nowrap"
          >
            {order ? 'Order More Items' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default OrderTrackingStatus;
