import type {
  CartItem,
  Order,
  OrderStatus,
  RestaurantSettings,
} from '../types/tabletap';

export const ORDER_STATUS_SEQUENCE: OrderStatus[] = [
  'RECEIVED',
  'ACCEPTED',
  'PREPARING',
  'READY',
  'SERVED',
];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  RECEIVED: 'New Order',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  READY: 'Ready',
  SERVED: 'Served',
  CANCELLED: 'Cancelled',
  REJECTED: 'Cancelled',
};

export function isOrderCancelled(status: OrderStatus): boolean {
  return status === 'CANCELLED' || status === 'REJECTED';
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatInr(amount: number, symbol = '₹'): string {
  const rounded = roundCurrency(amount);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded);
  return `${symbol}${formatted}`;
}

export function calculateCartItemUnitPrice(item: Pick<CartItem, 'basePrice' | 'variant' | 'addons'>): number {
  const variantDelta = item.variant ? item.variant.priceDelta : 0;
  const addonsTotal = item.addons.reduce((sum, addon) => sum + addon.price, 0);
  return roundCurrency(Math.max(0, item.basePrice + variantDelta + addonsTotal));
}

export function calculateCartItemLineTotal(item: CartItem): number {
  const unitPrice = calculateCartItemUnitPrice(item);
  return roundCurrency(unitPrice * Math.max(1, item.quantity));
}

export interface CartTotals {
  itemCount: number;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  grandTotal: number;
}

export function calculateCartTotals(
  cart: CartItem[],
  settings: Pick<RestaurantSettings, 'gstPercent' | 'serviceChargePercent'>
): CartTotals {
  const itemCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = roundCurrency(
    cart.reduce((sum, item) => sum + calculateCartItemLineTotal(item), 0)
  );
  const taxAmount = roundCurrency((subtotal * Math.max(0, settings.gstPercent)) / 100);
  const serviceCharge = roundCurrency(
    (subtotal * Math.max(0, settings.serviceChargePercent)) / 100
  );
  const grandTotal = roundCurrency(subtotal + taxAmount + serviceCharge);

  return {
    itemCount,
    subtotal,
    taxAmount,
    serviceCharge,
    grandTotal,
  };
}

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  switch (current) {
    case 'RECEIVED':
      return 'ACCEPTED';
    case 'ACCEPTED':
      return 'PREPARING';
    case 'PREPARING':
      return 'READY';
    case 'READY':
      return 'SERVED';
    default:
      return null;
  }
}

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return false;
  if (from === 'SERVED' || from === 'CANCELLED' || from === 'REJECTED') return false;
  if (to === 'CANCELLED' || to === 'REJECTED') {
    return from === 'RECEIVED' || from === 'ACCEPTED' || from === 'PREPARING';
  }
  const fromIdx = ORDER_STATUS_SEQUENCE.indexOf(from);
  const toIdx = ORDER_STATUS_SEQUENCE.indexOf(to);
  return fromIdx !== -1 && toIdx !== -1 && toIdx > fromIdx;
}

export interface DashboardMetrics {
  todayOrders: number;
  todaySales: number;
  totalRevenue: number;
  totalOrders: number;
  averageOrderValue: number;
  pendingOrders: number;
  completedOrders: number;
  popularDishes: { name: string; quantity: number; revenue: number }[];
}

export function computeDashboardMetrics(
  orders: Order[],
  referenceDate: Date = new Date()
): DashboardMetrics {
  const todayKey = referenceDate.toISOString().slice(0, 10);
  const validOrders = orders.filter((o) => !isOrderCancelled(o.status));

  const todayValid = validOrders.filter((o) => o.createdAt.slice(0, 10) === todayKey);
  const todayOrders = todayValid.length;
  const todaySales = roundCurrency(todayValid.reduce((sum, o) => sum + o.totalAmount, 0));

  const totalOrders = validOrders.length;
  const totalRevenue = roundCurrency(validOrders.reduce((sum, o) => sum + o.totalAmount, 0));
  const averageOrderValue = totalOrders > 0 ? roundCurrency(totalRevenue / totalOrders) : 0;

  const pendingOrders = orders.filter((o) =>
    ['RECEIVED', 'ACCEPTED', 'PREPARING', 'READY'].includes(o.status)
  ).length;
  const completedOrders = orders.filter((o) => o.status === 'SERVED').length;

  const dishMap = new Map<string, { name: string; quantity: number; revenue: number }>();
  for (const order of validOrders) {
    for (const item of order.items) {
      const existing = dishMap.get(item.itemName);
      if (existing) {
        existing.quantity += item.quantity;
        existing.revenue = roundCurrency(existing.revenue + item.lineTotal);
      } else {
        dishMap.set(item.itemName, {
          name: item.itemName,
          quantity: item.quantity,
          revenue: roundCurrency(item.lineTotal),
        });
      }
    }
  }

  const popularDishes = Array.from(dishMap.values())
    .sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue)
    .slice(0, 6);

  return {
    todayOrders,
    todaySales,
    totalRevenue,
    totalOrders,
    averageOrderValue,
    pendingOrders,
    completedOrders,
    popularDishes,
  };
}

export interface SalesBucket {
  label: string;
  orders: number;
  revenue: number;
}

export function computeSalesSeries(
  orders: Order[],
  period: 'daily' | 'weekly' | 'monthly',
  referenceDate: Date = new Date()
): SalesBucket[] {
  const validOrders = orders.filter((o) => !isOrderCancelled(o.status));
  const buckets: SalesBucket[] = [];

  if (period === 'daily') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(referenceDate);
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
      const matching = validOrders.filter((o) => o.createdAt.slice(0, 10) === key);
      buckets.push({
        label,
        orders: matching.length,
        revenue: roundCurrency(matching.reduce((s, o) => s + o.totalAmount, 0)),
      });
    }
  } else if (period === 'weekly') {
    for (let w = 3; w >= 0; w--) {
      const end = new Date(referenceDate);
      end.setDate(end.getDate() - w * 7);
      const start = new Date(end);
      start.setDate(start.getDate() - 6);
      const startTime = new Date(start.toISOString().slice(0, 10)).getTime();
      const endTime = new Date(end.toISOString().slice(0, 10)).getTime() + 86399999;
      const matching = validOrders.filter((o) => {
        const t = new Date(o.createdAt).getTime();
        return t >= startTime && t <= endTime;
      });
      buckets.push({
        label: w === 0 ? 'This Week' : `${w}w Ago`,
        orders: matching.length,
        revenue: roundCurrency(matching.reduce((s, o) => s + o.totalAmount, 0)),
      });
    }
  } else {
    for (let m = 5; m >= 0; m--) {
      const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - m, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-IN', { month: 'short' });
      const matching = validOrders.filter((o) => o.createdAt.slice(0, 7) === ym);
      buckets.push({
        label,
        orders: matching.length,
        revenue: roundCurrency(matching.reduce((s, o) => s + o.totalAmount, 0)),
      });
    }
  }

  return buckets;
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? '' : String(value);
  // Protect spreadsheet apps from formula injection
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function generateOrdersCsv(orders: Order[]): string {
  const headers = [
    'Order Code',
    'Date',
    'Order Type',
    'Table',
    'Customer',
    'Phone',
    'Status',
    'Payment Method',
    'Payment Status',
    'Items Summary',
    'Subtotal',
    'Tax',
    'Service Charge',
    'Total Amount',
  ];

  const rows = orders.map((order) => {
    const itemsSummary = order.items
      .map((i) => `${i.quantity}x ${i.itemName}${i.variantName ? ` (${i.variantName})` : ''}`)
      .join('; ');
    return [
      order.orderCode,
      order.createdAt,
      order.orderType,
      order.tableNumber || 'Takeaway',
      order.customerName,
      order.customerPhone || '',
      order.status,
      order.paymentMethod,
      order.paymentStatus,
      itemsSummary,
      order.subtotal.toFixed(2),
      order.taxAmount.toFixed(2),
      order.serviceCharge.toFixed(2),
      order.totalAmount.toFixed(2),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
}

export function formatMinutesAgo(isoDate: string, now: Date = new Date()): string {
  const diffMs = Math.max(0, now.getTime() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
