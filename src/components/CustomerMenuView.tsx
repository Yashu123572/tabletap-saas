import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Minus,
  Plus,
  Receipt,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { useTableTap } from '../context/TableTapContext';
import type { ItemAddon, ItemVariant, MenuItem, OrderType, PaymentMethod } from '../types/tabletap';
import {
  calculateCartItemLineTotal,
  calculateCartItemUnitPrice,
  calculateCartTotals,
  formatInr,
  formatMinutesAgo,
  isOrderCancelled,
  ORDER_STATUS_LABELS,
  ORDER_STATUS_SEQUENCE,
} from '../utils/orderMath';
import { DishImage } from './DishImage';

type DietFilter = 'all' | 'veg' | 'non_veg';

export const CustomerMenuView: React.FC = () => {
  const {
    state,
    isCloudConnected,
    isQrMode,
    activeRestaurant,
    setActiveRestaurantById,
    activeTableNumber,
    setActiveTableNumber,
    tenantCategories,
    tenantMenuItems,
    tenantTables,
    tenantOrders,
    cart,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    placeOrder,
    trackedOrder,
    setLastTrackedOrderId,
  } = useTableTap();

  const [orderType, setOrderType] = useState<OrderType>('DINE_IN');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dietFilter, setDietFilter] = useState<DietFilter>('all');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');

  // Customization modal state
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<ItemVariant | null>(null);
  const [selectedAddons, setSelectedAddons] = useState<ItemAddon[]>([]);
  const [customQty, setCustomQty] = useState(1);
  const [customInstructions, setCustomInstructions] = useState('');

  // Cart drawer & checkout form state
  const [cartOpen, setCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [checkoutError, setCheckoutError] = useState('');

  // Tracker drawer state
  const [trackerOpen, setTrackerOpen] = useState(false);

  const currency = activeRestaurant.settings.currencySymbol;
  const totals = useMemo(
    () => calculateCartTotals(cart, activeRestaurant.settings),
    [cart, activeRestaurant.settings]
  );

  // Map quick-add default cart lines by menuItemId so cards show instant - qty + controls
  const quickCartLineByItemId = useMemo(() => {
    const map = new Map<string, { cartLineId: string; totalQty: number }>();
    for (const line of cart) {
      const existing = map.get(line.menuItemId);
      if (existing) {
        existing.totalQty += line.quantity;
      } else {
        map.set(line.menuItemId, { cartLineId: line.cartLineId, totalQty: line.quantity });
      }
    }
    return map;
  }, [cart]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tenantMenuItems.filter((item) => {
      if (selectedCategoryId !== 'all' && item.categoryId !== selectedCategoryId) return false;
      if (dietFilter === 'veg' && !item.isVeg) return false;
      if (dietFilter === 'non_veg' && item.isVeg) return false;
      if (q) {
        const hay = `${item.name} ${item.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tenantMenuItems, selectedCategoryId, dietFilter, searchQuery]);

  const openCustomizeModal = (item: MenuItem) => {
    setCustomizingItem(item);
    const defaultVar = item.variants.find((v) => v.isDefault) || item.variants[0] || null;
    setSelectedVariant(defaultVar);
    setSelectedAddons([]);
    setCustomQty(1);
    setCustomInstructions('');
  };

  const toggleAddon = (addon: ItemAddon) => {
    setSelectedAddons((prev) =>
      prev.some((a) => a.id === addon.id)
        ? prev.filter((a) => a.id !== addon.id)
        : [...prev, addon]
    );
  };

  const modalUnitPrice = customizingItem
    ? calculateCartItemUnitPrice({
        basePrice: customizingItem.price,
        variant: selectedVariant,
        addons: selectedAddons,
      })
    : 0;

  const handleConfirmAdd = () => {
    if (!customizingItem) return;
    addToCart(customizingItem, customQty, selectedVariant, selectedAddons, customInstructions);
    setCustomizingItem(null);
  };

  const handleQuickAdd = (item: MenuItem) => {
    const defaultVar = item.variants.find((v) => v.isDefault) || item.variants[0] || null;
    addToCart(item, 1, defaultVar, [], '');
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    if (!customerName.trim()) {
      setCheckoutError('Please enter your name so our staff can serve your order.');
      return;
    }
    if (orderType === 'DINE_IN' && !activeTableNumber) {
      setCheckoutError('Please select a table number for dine-in orders.');
      return;
    }
    setSubmittingOrder(true);
    try {
      const created = await placeOrder({
        orderType,
        tableNumber: orderType === 'DINE_IN' ? activeTableNumber : null,
        customerName,
        customerPhone,
        paymentMethod,
        notes: orderNotes,
      });
      if (created) {
        setCartOpen(false);
        setTrackerOpen(true);
        setOrderNotes('');
      }
    } finally {
      setSubmittingOrder(false);
    }
  };

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of tenantCategories) map.set(c.id, c.name);
    return map;
  }, [tenantCategories]);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24">
      {/* Restaurant Hero & QR Context Strip */}
      <section className="rounded-2xl bg-[#11382B] text-white p-5 sm:p-8 lg:px-10 lg:py-8">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4 max-w-xl">
            {activeRestaurant.logoUrl ? (
              <img
                src={activeRestaurant.logoUrl}
                alt={`${activeRestaurant.name} logo`}
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl object-cover border border-white/20 bg-white shrink-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white/10 border border-white/15 text-[#C5F277] font-editorial text-xl font-bold flex items-center justify-center shrink-0"
              >
                {activeRestaurant.name
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() || '')
                  .join('')}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium tracking-wide text-[#C5F277]">
                {isQrMode
                  ? `Digital QR Menu · Table ${activeTableNumber}`
                  : `Every Table. One Smart Experience. · ${!isCloudConnected ? 'Demo Mode (Local Storage)' : 'Live Menu Sync'}`}
              </p>
              <h1 className="mt-1 font-editorial text-2xl sm:text-4xl font-semibold tracking-tight text-white">
                {activeRestaurant.name}
              </h1>
              <p className="mt-1.5 text-xs sm:text-sm text-white/80 leading-relaxed">
                {activeRestaurant.tagline}
                {activeRestaurant.address ? ` · ${activeRestaurant.address}` : ''}
                {activeRestaurant.city ? `, ${activeRestaurant.city}` : ''}
              </p>
            </div>
          </div>

          {/* QR Table Identification & Order Mode Controls */}
          <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex rounded-lg bg-white/10 p-1">
                {activeRestaurant.settings.acceptDineIn && (
                  <button
                    type="button"
                    onClick={() => setOrderType('DINE_IN')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      orderType === 'DINE_IN'
                        ? 'bg-[#C5F277] text-[#11382B]'
                        : 'text-white/85 hover:text-white'
                    }`}
                  >
                    Dine-in
                  </button>
                )}
                {activeRestaurant.settings.acceptTakeaway && (
                  <button
                    type="button"
                    onClick={() => setOrderType('TAKEAWAY')}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                      orderType === 'TAKEAWAY'
                        ? 'bg-[#C5F277] text-[#11382B]'
                        : 'text-white/85 hover:text-white'
                    }`}
                  >
                    Takeaway
                  </button>
                )}
              </div>

              {orderType === 'DINE_IN' &&
                (isQrMode ? (
                  <div className="flex items-center gap-2 bg-white/10 rounded-lg px-3 py-1.5 text-xs text-white">
                    <span className="text-white/75 whitespace-nowrap">Your Table</span>
                    <span className="font-mono font-semibold text-[#C5F277] tabular-nums">
                      Table {activeTableNumber}
                    </span>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 bg-white/10 rounded-lg px-3 py-1.5 text-xs text-white">
                    <span className="text-white/75 whitespace-nowrap">QR Table</span>
                    <select
                      aria-label="Select table number"
                      value={activeTableNumber}
                      onChange={(e) => setActiveTableNumber(e.target.value)}
                      className="bg-transparent font-mono font-semibold text-[#C5F277] focus:outline-none cursor-pointer"
                    >
                      {tenantTables.map((t) => (
                        <option key={t.id} value={t.tableNumber} className="text-[#1B1F1D]">
                          Table {t.tableNumber} ({t.label})
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
            </div>

            {!isQrMode && state.restaurants.filter((r) => r.isActive).length > 1 && (
              <label className="flex items-center gap-2 bg-white/10 rounded-lg px-3 py-1.5 text-xs text-white">
                <span className="text-white/75 whitespace-nowrap">Outlet</span>
                <select
                  aria-label="Switch demo restaurant outlet"
                  value={activeRestaurant.id}
                  onChange={(e) => setActiveRestaurantById(e.target.value)}
                  className="bg-transparent font-medium text-white focus:outline-none cursor-pointer max-w-[200px]"
                >
                  {state.restaurants
                    .filter((r) => r.isActive)
                    .map((r) => (
                      <option key={r.id} value={r.id} className="text-[#1B1F1D]">
                        {r.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </div>
        </div>
      </section>

      {/* Active Tracked Order Banner */}
      {trackedOrder && (
        <section className="mt-4 rounded-xl bg-white border border-[#E2DDD0] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-[#11382B] tabular-nums">
                {trackedOrder.orderCode}
              </span>
              <span className="text-[#7A857E]" aria-hidden="true">·</span>
              <span className="font-semibold text-[#1B1F1D]">
                {ORDER_STATUS_LABELS[trackedOrder.status]}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs sm:text-sm text-[#5E6862]">
              <span>
                {trackedOrder.tableNumber ? `Table ${trackedOrder.tableNumber}` : 'Takeaway'}
              </span>
              <span className="text-[#7A857E]" aria-hidden="true">·</span>
              <span className="font-mono font-semibold text-[#1B1F1D] tabular-nums">
                {formatInr(trackedOrder.totalAmount, currency)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTrackerOpen(true)}
            className="min-h-[38px] px-4 py-1.5 text-xs font-semibold rounded-lg bg-[#F2F7F4] text-[#11382B] hover:bg-[#E5EFEA] transition-colors whitespace-nowrap self-start sm:self-auto"
          >
            Track Live Progress
          </button>
        </section>
      )}

      {/* Search, Dietary Filter & Cart Bar */}
      <section className="mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-[#7A857E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search dishes, ingredients..."
              aria-label="Search menu dishes"
              className="w-full min-h-[44px] pl-10 pr-4 py-2.5 text-sm bg-white border border-[#E2DDD0] rounded-xl text-[#1B1F1D] placeholder:text-[#7A857E] focus:outline-none focus:border-[#11382B]"
            />
          </div>

          <div
            role="group"
            aria-label="Dietary filter"
            className="inline-flex items-center p-1 bg-[#EFECE3] rounded-xl self-start"
          >
            {(
              [
                { id: 'all', label: 'All Dishes' },
                { id: 'veg', label: 'Pure Veg' },
                { id: 'non_veg', label: 'Non-Veg' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setDietFilter(f.id)}
                className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  dietFilter === f.id
                    ? 'bg-white text-[#11382B] shadow-xs'
                    : 'text-[#5E6862] hover:text-[#1B1F1D]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {tenantOrders.length > 0 && !trackedOrder && (
            <button
              type="button"
              onClick={() => {
                setLastTrackedOrderId(tenantOrders[0].id);
                setTrackerOpen(true);
              }}
              className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#11382B] bg-white border border-[#E2DDD0] hover:bg-[#F2F7F4] rounded-xl transition-colors whitespace-nowrap"
            >
              Recent Order Status
            </button>
          )}
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            aria-label={`Open cart with ${totals.itemCount} items`}
            className="min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-xl bg-[#11382B] text-white hover:bg-[#0A241B] transition-colors inline-flex items-center gap-2 whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4 text-[#C5F277]" aria-hidden="true" />
            <span>View Cart</span>
            <span className="font-mono text-xs sm:text-sm tabular-nums text-[#C5F277]">
              ({totals.itemCount}) · {formatInr(totals.grandTotal, currency)}
            </span>
          </button>
        </div>
      </section>

      {/* Category Filter Strip */}
      <nav
        aria-label="Menu categories"
        className="mt-5 flex items-center gap-2 overflow-x-auto pb-2"
      >
        <button
          type="button"
          onClick={() => setSelectedCategoryId('all')}
          className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
            selectedCategoryId === 'all'
              ? 'bg-[#11382B] text-white border-[#11382B]'
              : 'bg-white text-[#3E4742] border-[#E2DDD0] hover:border-[#11382B]'
          }`}
        >
          All Categories ({tenantMenuItems.length})
        </button>
        {tenantCategories.map((cat) => {
          const count = tenantMenuItems.filter((m) => m.categoryId === cat.id).length;
          const active = selectedCategoryId === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategoryId(cat.id)}
              className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#11382B] text-white border-[#11382B]'
                  : 'bg-white text-[#3E4742] border-[#E2DDD0] hover:border-[#11382B]'
              }`}
            >
              {cat.name} ({count})
            </button>
          );
        })}
      </nav>

      {/* Menu Grid */}
      {filteredItems.length === 0 ? (
        <div className="mt-10 rounded-2xl bg-white border border-[#E2DDD0] p-12 text-center">
          <p className="font-editorial text-xl font-semibold text-[#1B1F1D]">No dishes found</p>
          <p className="mt-2 text-sm text-[#5E6862]">
            Try clearing your search or switching the dietary filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setDietFilter('all');
              setSelectedCategoryId('all');
            }}
            className="mt-4 min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredItems.map((item) => {
            const categoryLabel = categoryNameById.get(item.categoryId) || 'Menu';
            return (
              <article
                key={item.id}
                className={`group rounded-2xl bg-white border border-[#E2DDD0] overflow-hidden flex flex-col transition-transform duration-150 ${
                  item.isAvailable ? 'hover:-translate-y-0.5' : 'opacity-70'
                }`}
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-[#EFECE3]">
                  <DishImage
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-full h-full transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#5E6862]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`font-semibold ${
                          item.isVeg ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {item.isVeg ? 'Veg' : 'Non-Veg'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{categoryLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums whitespace-nowrap">{item.prepTimeMins} min</span>
                    </div>
                  </div>

                  <h2 className="mt-2 font-editorial text-lg font-semibold text-[#1B1F1D] leading-snug">
                    {item.name}
                  </h2>

                  <p className="mt-1.5 text-sm text-[#5E6862] leading-relaxed line-clamp-2 flex-1">
                    {item.description}
                  </p>

                  <div className="mt-4 pt-4 border-t border-[#EFECE3] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-base font-semibold text-[#11382B] tabular-nums">
                        {formatInr(item.price, currency)}
                      </p>
                      {(item.variants.length > 1 || item.addons.length > 0) && (
                        <button
                          type="button"
                          onClick={() => openCustomizeModal(item)}
                          disabled={!item.isAvailable}
                          className="text-[11px] font-medium text-[#5E6862] hover:text-[#11382B] hover:underline disabled:no-underline disabled:opacity-50"
                        >
                          Customize options
                        </button>
                      )}
                    </div>

                    {item.isAvailable ? (
                      (() => {
                        const cartEntry = quickCartLineByItemId.get(item.id);
                        return cartEntry ? (
                          <div className="flex items-center gap-1.5">
                            <div className="inline-flex items-center rounded-lg border border-[#11382B] bg-[#F2F7F4]">
                              <button
                                type="button"
                                aria-label={`Decrease ${item.name}`}
                                onClick={() => updateCartQuantity(cartEntry.cartLineId, -1)}
                                className="w-9 h-9 flex items-center justify-center text-[#11382B] hover:bg-[#E5EFEA] rounded-l-lg"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-7 text-center font-mono text-xs font-bold text-[#11382B] tabular-nums">
                                {cartEntry.totalQty}
                              </span>
                              <button
                                type="button"
                                aria-label={`Increase ${item.name}`}
                                onClick={() => handleQuickAdd(item)}
                                className="w-9 h-9 flex items-center justify-center text-[#11382B] hover:bg-[#E5EFEA] rounded-r-lg"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQuickAdd(item)}
                              aria-label={`Add ${item.name} to cart`}
                              className="min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#11382B] text-white hover:bg-[#0A241B] transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Plus className="w-3.5 h-3.5 text-[#C5F277]" aria-hidden="true" />
                              <span>Add</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openCustomizeModal(item)}
                              aria-label={`Customize ${item.name}`}
                              className="min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg border border-[#E2DDD0] text-[#3E4742] hover:bg-[#F8F6F0] transition-colors whitespace-nowrap"
                            >
                              Options
                            </button>
                          </div>
                        );
                      })()
                    ) : (
                      <span className="text-xs font-semibold text-[#B91C1C]">Unavailable</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Mobile Floating Cart Bar (strictly slim <= 60px to stay under 15% sticky budget) */}
      {totals.itemCount > 0 && !cartOpen && (
        <div className="fixed bottom-3 inset-x-4 sm:hidden z-30">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="w-full h-13 px-4 rounded-xl bg-[#11382B] text-white shadow-lg flex items-center justify-between text-sm font-semibold"
          >
            <span className="tabular-nums">
              {totals.itemCount} {totals.itemCount === 1 ? 'item' : 'items'} in cart
            </span>
            <span className="font-mono text-[#C5F277] tabular-nums">
              {formatInr(totals.grandTotal, currency)} · Review
            </span>
          </button>
        </div>
      )}

      {/* Item Customization Modal */}
      {customizingItem && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="customize-dish-title"
        >
          <div className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white border border-[#E2DDD0] shadow-2xl">
            <div className="relative h-44 w-full bg-[#EFECE3]">
              <DishImage
                src={customizingItem.imageUrl}
                alt={customizingItem.name}
                className="w-full h-full"
              />
              <button
                type="button"
                onClick={() => setCustomizingItem(null)}
                aria-label="Close customization dialog"
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 text-[#1B1F1D] flex items-center justify-center shadow-sm hover:bg-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <p className="text-xs font-medium text-[#5E6862]">
                  <span className={customizingItem.isVeg ? 'text-[#15803D] font-semibold' : 'text-[#B91C1C] font-semibold'}>
                    {customizingItem.isVeg ? 'Veg' : 'Non-Veg'}
                  </span>
                  {' · '}
                  Prep time ~{customizingItem.prepTimeMins} min
                </p>
                <h3
                  id="customize-dish-title"
                  className="mt-1 font-editorial text-2xl font-semibold text-[#1B1F1D]"
                >
                  {customizingItem.name}
                </h3>
                <p className="mt-1 text-sm text-[#5E6862] leading-relaxed">
                  {customizingItem.description}
                </p>
              </div>

              {/* Variants */}
              {customizingItem.variants.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-[#1B1F1D]">
                    Choose Portion / Variant
                  </legend>
                  <div className="space-y-2">
                    {customizingItem.variants.map((variant) => {
                      const checked = selectedVariant?.id === variant.id;
                      const variantPrice = customizingItem.price + variant.priceDelta;
                      return (
                        <label
                          key={variant.id}
                          className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#11382B] bg-[#F2F7F4]'
                              : 'border-[#E2DDD0] hover:bg-[#FCFBF8]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name="dish-variant"
                              checked={checked}
                              onChange={() => setSelectedVariant(variant)}
                              className="accent-[#11382B] w-4 h-4"
                            />
                            <span className="text-sm font-medium text-[#1B1F1D]">
                              {variant.name}
                            </span>
                          </div>
                          <span className="font-mono text-sm font-semibold text-[#11382B] tabular-nums">
                            {formatInr(variantPrice, currency)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {/* Add-ons */}
              {customizingItem.addons.length > 0 && (
                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-[#1B1F1D]">
                    Optional Add-ons
                  </legend>
                  <div className="space-y-2">
                    {customizingItem.addons.map((addon) => {
                      const checked = selectedAddons.some((a) => a.id === addon.id);
                      return (
                        <label
                          key={addon.id}
                          className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#11382B] bg-[#F2F7F4]'
                              : 'border-[#E2DDD0] hover:bg-[#FCFBF8]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleAddon(addon)}
                              className="accent-[#11382B] w-4 h-4 rounded"
                            />
                            <span className="text-sm font-medium text-[#1B1F1D]">
                              {addon.name}
                            </span>
                          </div>
                          <span className="font-mono text-xs font-semibold text-[#3E4742] tabular-nums">
                            +{formatInr(addon.price, currency)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </fieldset>
              )}

              {/* Special Cooking Instructions */}
              <div>
                <label
                  htmlFor="cooking-instructions"
                  className="block text-xs font-semibold text-[#1B1F1D]"
                >
                  Special Cooking Instructions (Optional)
                </label>
                <textarea
                  id="cooking-instructions"
                  rows={2}
                  value={customInstructions}
                  onChange={(e) => setCustomInstructions(e.target.value)}
                  placeholder="e.g. Less spicy, no onion, serve extra hot..."
                  className="mt-1.5 w-full rounded-xl border border-[#E2DDD0] bg-[#FCFBF8] px-3.5 py-2.5 text-sm text-[#1B1F1D] placeholder:text-[#7A857E] focus:outline-none focus:border-[#11382B]"
                />
              </div>

              {/* Quantity & Confirm CTA */}
              <div className="pt-3 border-t border-[#EFECE3] flex items-center justify-between gap-4">
                <div className="inline-flex items-center rounded-xl border border-[#E2DDD0] bg-[#F8F6F0]">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setCustomQty((q) => Math.max(1, q - 1))}
                    className="w-10 h-10 flex items-center justify-center text-[#11382B] hover:bg-[#EFECE3] rounded-l-xl"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-10 text-center font-mono text-sm font-semibold tabular-nums">
                    {customQty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setCustomQty((q) => q + 1)}
                    className="w-10 h-10 flex items-center justify-center text-[#11382B] hover:bg-[#EFECE3] rounded-r-xl"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmAdd}
                  className="flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#11382B] text-white font-semibold text-sm hover:bg-[#0A241B] transition-colors flex items-center justify-between"
                >
                  <span>Add to Cart</span>
                  <span className="font-mono text-[#C5F277] tabular-nums">
                    {formatInr(modalUnitPrice * customQty, currency)}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Cart & Order Checkout Drawer */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-drawer-title"
        >
          <div className="w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-[#E2DDD0] flex items-center justify-between">
              <div>
                <h2 id="cart-drawer-title" className="font-editorial text-xl font-semibold text-[#1B1F1D]">
                  Your Order Cart
                </h2>
                <p className="text-xs text-[#5E6862]">
                  {orderType === 'DINE_IN' ? `Dine-in · Table ${activeTableNumber}` : 'Takeaway Pickup'} · {activeRestaurant.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close cart"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#3E4742] hover:bg-[#F8F6F0]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <ShoppingBag className="w-10 h-10 text-[#11382B]/30" aria-hidden="true" />
                <p className="mt-3 font-editorial text-lg font-semibold text-[#1B1F1D]">
                  Your cart is empty
                </p>
                <p className="mt-1 text-sm text-[#5E6862]">
                  Select dishes from the menu to start your table order.
                </p>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  className="mt-5 min-h-[42px] px-5 py-2 rounded-xl bg-[#11382B] text-white text-sm font-semibold"
                >
                  Browse Menu
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitOrder} className="flex-1 flex flex-col overflow-hidden">
                <div className="flex-1 overflow-y-auto px-6 py-4 space-y-5">
                  {/* Cart Items */}
                  <ul className="divide-y divide-[#EFECE3]">
                    {cart.map((line) => (
                      <li key={line.cartLineId} className="py-3.5 first:pt-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#1B1F1D]">
                              {line.itemName}
                            </p>
                            <p className="text-xs text-[#5E6862] mt-0.5">
                              {line.variant?.name || 'Standard'}
                              {line.addons.length > 0 &&
                                ` · +${line.addons.map((a) => a.name).join(', ')}`}
                            </p>
                            {line.specialInstructions && (
                              <p className="text-xs text-[#11382B] mt-1">
                                Note: {line.specialInstructions}
                              </p>
                            )}
                          </div>
                          <span className="font-mono text-sm font-semibold text-[#1B1F1D] tabular-nums whitespace-nowrap">
                            {formatInr(calculateCartItemLineTotal(line), currency)}
                          </span>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between">
                          <div className="inline-flex items-center rounded-lg border border-[#E2DDD0] bg-[#FCFBF8]">
                            <button
                              type="button"
                              aria-label={`Decrease quantity of ${line.itemName}`}
                              onClick={() => updateCartQuantity(line.cartLineId, -1)}
                              className="w-8 h-8 flex items-center justify-center text-[#11382B] hover:bg-[#EFECE3]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-8 text-center font-mono text-xs font-semibold tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Increase quantity of ${line.itemName}`}
                              onClick={() => updateCartQuantity(line.cartLineId, 1)}
                              className="w-8 h-8 flex items-center justify-center text-[#11382B] hover:bg-[#EFECE3]"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            aria-label={`Remove ${line.itemName} from cart`}
                            onClick={() => removeFromCart(line.cartLineId)}
                            className="text-xs text-[#7A857E] hover:text-[#B91C1C] inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {/* Guest Details */}
                  <div className="pt-4 border-t border-[#E2DDD0] space-y-3">
                    <h3 className="text-xs font-semibold text-[#1B1F1D]">Guest Details</h3>
                    <div>
                      <label htmlFor="guest-name" className="block text-xs text-[#5E6862]">
                        Your Name *
                      </label>
                      <input
                        id="guest-name"
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="e.g. Rohan Sharma"
                        className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                      />
                    </div>
                    <div>
                      <label htmlFor="guest-phone" className="block text-xs text-[#5E6862]">
                        Phone Number (Optional for receipt updates)
                      </label>
                      <input
                        id="guest-phone"
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="10-digit mobile number"
                        className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                      />
                    </div>
                    <div>
                      <label htmlFor="order-general-notes" className="block text-xs text-[#5E6862]">
                        Overall Table Note (Optional)
                      </label>
                      <input
                        id="order-general-notes"
                        type="text"
                        value={orderNotes}
                        onChange={(e) => setOrderNotes(e.target.value)}
                        placeholder="e.g. Bring starters first"
                        className="mt-1 w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border border-[#E2DDD0] focus:outline-none focus:border-[#11382B]"
                      />
                    </div>
                  </div>

                  {/* Payment Mode Selection (Honest Configuration) */}
                  <div className="pt-4 border-t border-[#E2DDD0] space-y-2.5">
                    <h3 className="text-xs font-semibold text-[#1B1F1D]">Payment Option</h3>
                    <label className="flex items-start gap-3 p-3 rounded-xl border border-[#11382B] bg-[#F2F7F4] cursor-pointer">
                      <input
                        type="radio"
                        name="payment-method"
                        checked={paymentMethod === 'CASH'}
                        onChange={() => setPaymentMethod('CASH')}
                        className="mt-0.5 accent-[#11382B]"
                      />
                      <div>
                        <p className="text-sm font-semibold text-[#11382B]">
                          Cash / Pay at Table or Counter
                        </p>
                        <p className="text-xs text-[#5E6862]">
                          Active now — settle with waiter or counter after your meal.
                        </p>
                      </div>
                    </label>
                    <div className="p-3 rounded-xl border border-[#E2DDD0] bg-[#FCFBF8] opacity-70">
                      <p className="text-xs font-semibold text-[#5E6862]">
                        Online UPI & Card Gateway — Disabled until configured
                      </p>
                      <p className="text-[11px] text-[#7A857E] mt-0.5">
                        Restaurant owner can connect UPI/Razorpay credentials later in Settings.
                      </p>
                    </div>
                  </div>

                  {/* Totals Breakdown */}
                  <div className="pt-4 border-t border-[#E2DDD0] space-y-1.5 text-sm">
                    <div className="flex justify-between text-[#5E6862]">
                      <span>Item Subtotal</span>
                      <span className="font-mono tabular-nums">{formatInr(totals.subtotal, currency)}</span>
                    </div>
                    <div className="flex justify-between text-[#5E6862]">
                      <span>GST ({activeRestaurant.settings.gstPercent}%)</span>
                      <span className="font-mono tabular-nums">{formatInr(totals.taxAmount, currency)}</span>
                    </div>
                    {activeRestaurant.settings.serviceChargePercent > 0 && (
                      <div className="flex justify-between text-[#5E6862]">
                        <span>Service Charge ({activeRestaurant.settings.serviceChargePercent}%)</span>
                        <span className="font-mono tabular-nums">
                          {formatInr(totals.serviceCharge, currency)}
                        </span>
                      </div>
                    )}
                    <div className="pt-2 border-t border-[#EFECE3] flex justify-between text-base font-semibold text-[#1B1F1D]">
                      <span>Total Payable</span>
                      <span className="font-mono text-[#11382B] tabular-nums">
                        {formatInr(totals.grandTotal, currency)}
                      </span>
                    </div>
                  </div>

                  {checkoutError && (
                    <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                      {checkoutError}
                    </p>
                  )}
                </div>

                <div className="p-5 border-t border-[#E2DDD0] bg-[#FCFBF8]">
                  <button
                    type="submit"
                    disabled={submittingOrder}
                    className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B] disabled:opacity-60 transition-colors flex items-center justify-between"
                  >
                    <span>{submittingOrder ? 'Sending to Kitchen...' : 'Confirm & Send to Kitchen'}</span>
                    <span className="font-mono text-[#C5F277] tabular-nums">
                      {formatInr(totals.grandTotal, currency)}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Live Order Confirmation & Progress Tracker Modal */}
      {trackerOpen && trackedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-tracker-title"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-white border border-[#E2DDD0] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#11382B]">Order Confirmation & Live Tracker</p>
                <h2
                  id="order-tracker-title"
                  className="mt-1 font-editorial text-2xl font-semibold text-[#1B1F1D]"
                >
                  Order <span className="font-mono tabular-nums">{trackedOrder.orderCode}</span>
                </h2>
                <p className="mt-1 text-xs text-[#5E6862]">
                  {trackedOrder.tableNumber ? `Table ${trackedOrder.tableNumber}` : 'Takeaway'} ·{' '}
                  {trackedOrder.customerName} · Placed {formatMinutesAgo(trackedOrder.createdAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTrackerOpen(false)}
                aria-label="Close order tracker"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#3E4742] hover:bg-[#F8F6F0]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Status Progress Stepper */}
            {isOrderCancelled(trackedOrder.status) ? (
              <div className="mt-5 p-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA]">
                <p className="text-sm font-semibold text-[#B91C1C]">Order Cancelled by Kitchen</p>
                <p className="mt-1 text-xs text-[#7F1D1D]">
                  Reason: {trackedOrder.rejectionReason || 'Item currently unavailable.'}
                </p>
              </div>
            ) : (
              <ol className="mt-6 space-y-3">
                {ORDER_STATUS_SEQUENCE.map((step, idx) => {
                  const currentIdx = ORDER_STATUS_SEQUENCE.indexOf(trackedOrder.status);
                  const done = idx <= currentIdx;
                  const isCurrent = idx === currentIdx;
                  return (
                    <li key={step} className="flex items-center gap-3">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${
                          done
                            ? 'bg-[#11382B] text-[#C5F277]'
                            : 'bg-[#EFECE3] text-[#7A857E]'
                        }`}
                      >
                        {done ? <Check className="w-4 h-4" /> : idx + 1}
                      </div>
                      <div className="flex-1 flex items-center justify-between">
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
                        {isCurrent && (
                          <span className="text-xs font-medium text-[#11382B] inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            Current Stage
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* Digital Receipt Summary */}
            <div className="mt-6 pt-5 border-t border-[#E2DDD0]">
              <div className="flex items-center justify-between text-xs font-semibold text-[#5E6862]">
                <span className="inline-flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                  Order Summary
                </span>
                <span>
                  Payment: {trackedOrder.paymentMethod} ({trackedOrder.paymentStatus})
                </span>
              </div>
              <ul className="mt-3 space-y-2 text-sm">
                {trackedOrder.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3">
                    <div>
                      <span className="font-mono font-semibold tabular-nums mr-1.5">
                        {item.quantity}×
                      </span>
                      <span className="text-[#1B1F1D]">{item.itemName}</span>
                      {item.variantName && (
                        <span className="text-xs text-[#5E6862]"> ({item.variantName})</span>
                      )}
                      {item.specialInstructions && (
                        <p className="text-xs text-[#11382B]">Note: {item.specialInstructions}</p>
                      )}
                    </div>
                    <span className="font-mono text-[#3E4742] tabular-nums">
                      {formatInr(item.lineTotal, currency)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 pt-3 border-t border-[#EFECE3] flex justify-between text-sm font-semibold text-[#1B1F1D]">
                <span>Total (incl. GST)</span>
                <span className="font-mono text-[#11382B] tabular-nums">
                  {formatInr(trackedOrder.totalAmount, currency)}
                </span>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setTrackerOpen(false)}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#11382B] text-white text-sm font-semibold hover:bg-[#0A241B]"
              >
                Order More Items
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
