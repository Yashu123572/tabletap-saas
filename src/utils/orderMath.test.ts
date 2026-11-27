import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCartItemLineTotal,
  calculateCartItemUnitPrice,
  calculateCartTotals,
  canTransitionOrderStatus,
  computeDashboardMetrics,
  escapeCsvCell,
  generateOrdersCsv,
  getNextOrderStatus,
} from './orderMath';
import {
  buildTableQrUrl,
  createSeedState,
  getTenantMenuItems,
  getTenantOrders,
  getTenantTables,
  parseRouteFromSearch,
  sanitizeImageUrl,
} from './tenantStore';
import type { CartItem } from '../types/tabletap';

test('cart pricing includes variant delta, add-ons, quantity, GST, and service charge', () => {
  const item: CartItem = {
    cartLineId: 'line-1',
    menuItemId: 'item-101',
    itemName: 'Charcoal Paneer Tikka',
    basePrice: 260,
    quantity: 2,
    variant: { id: 'v-full', name: 'Full', priceDelta: 170 },
    addons: [
      { id: 'a-1', name: 'Mint Chutney', price: 25 },
      { id: 'a-2', name: 'Butter Glaze', price: 35 },
    ],
    specialInstructions: 'Less spicy',
    isVeg: true,
  };

  assert.equal(calculateCartItemUnitPrice(item), 490);
  assert.equal(calculateCartItemLineTotal(item), 980);

  const totals = calculateCartTotals([item], { gstPercent: 5, serviceChargePercent: 10 });
  assert.equal(totals.itemCount, 2);
  assert.equal(totals.subtotal, 980);
  assert.equal(totals.taxAmount, 49);
  assert.equal(totals.serviceCharge, 98);
  assert.equal(totals.grandTotal, 1127);
});

test('order status workflow follows RECEIVED -> ACCEPTED -> PREPARING -> READY -> SERVED', () => {
  assert.equal(getNextOrderStatus('RECEIVED'), 'ACCEPTED');
  assert.equal(getNextOrderStatus('ACCEPTED'), 'PREPARING');
  assert.equal(getNextOrderStatus('PREPARING'), 'READY');
  assert.equal(getNextOrderStatus('READY'), 'SERVED');
  assert.equal(getNextOrderStatus('SERVED'), null);

  assert.equal(canTransitionOrderStatus('RECEIVED', 'ACCEPTED'), true);
  assert.equal(canTransitionOrderStatus('RECEIVED', 'REJECTED'), true);
  assert.equal(canTransitionOrderStatus('READY', 'REJECTED'), false);
  assert.equal(canTransitionOrderStatus('SERVED', 'PREPARING'), false);
});

test('multi-tenant isolation keeps restaurant menus, tables, and orders completely separated', () => {
  const seed = createSeedState(new Date('2026-11-27T12:00:00.000Z'));
  const r1 = seed.restaurants[0];
  const r2 = seed.restaurants[1];

  const r1Menu = getTenantMenuItems(seed, r1.id);
  const r2Menu = getTenantMenuItems(seed, r2.id);
  assert.ok(r1Menu.length > 0 && r2Menu.length > 0);
  assert.equal(r1Menu.every((m) => m.restaurantId === r1.id), true);
  assert.equal(r2Menu.every((m) => m.restaurantId === r2.id), true);

  const r1Orders = getTenantOrders(seed, r1.id);
  const r2Orders = getTenantOrders(seed, r2.id);
  assert.equal(r1Orders.some((o) => o.restaurantId === r2.id), false);
  assert.equal(r2Orders.some((o) => o.restaurantId === r1.id), false);

  const r1Tables = getTenantTables(seed, r1.id);
  assert.equal(r1Tables.every((t) => t.restaurantId === r1.id), true);
});

test('dashboard metrics compute today sales, revenue, AOV, and popular dishes accurately', () => {
  const ref = new Date('2026-11-27T12:00:00.000Z');
  const seed = createSeedState(ref);
  const r1Orders = getTenantOrders(seed, seed.restaurants[0].id);
  const metrics = computeDashboardMetrics(r1Orders, ref);

  assert.equal(metrics.todayOrders, 4);
  assert.equal(metrics.pendingOrders, 3);
  assert.equal(metrics.completedOrders, 3);
  assert.ok(metrics.totalRevenue > metrics.todaySales);
  assert.ok(metrics.popularDishes.length > 0);
});

test('CSV export escapes quotes and neutralizes spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');

  const seed = createSeedState(new Date('2026-11-27T12:00:00.000Z'));
  const csv = generateOrdersCsv(getTenantOrders(seed, seed.restaurants[0].id));
  assert.ok(csv.startsWith('Order Code,Date,Order Type,Table'));
  assert.ok(csv.includes('TT-1004'));
});

test('QR URL builder, route parser, and image URL sanitizer behave safely', () => {
  const url = buildTableQrUrl('https://tabletap.app/', 'kashi-spice-house', '4');
  assert.equal(url, 'https://tabletap.app/?view=customer&r=kashi-spice-house&table=4');

  const parsed = parseRouteFromSearch('?view=customer&r=kashi-spice-house&table=4');
  assert.deepEqual(parsed, {
    workspace: 'customer',
    restaurantSlug: 'kashi-spice-house',
    tableNumber: '4',
  });

  assert.equal(sanitizeImageUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeImageUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(
    sanitizeImageUrl('/src/assets/images/dish_starter_tikka_1795789922776.jpg'),
    '/src/assets/images/dish_starter_tikka_1795789922776.jpg'
  );
});
