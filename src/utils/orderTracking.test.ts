import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findLocalOrderByToken,
  formatDisplayOrderToken,
  generateUniqueOrderToken,
  getOrderStatusProgress,
  isActiveTrackingStatus,
  parseOrderTokenInput,
  UUID_PATTERN,
} from './orderTracking';
import type { Order } from '../types/tabletap';

const SAMPLE_TOKEN_A = 'a1b2c3d4-1003-4a5b-8c9d-000000001003';
const SAMPLE_TOKEN_B = 'a1b2c3d4-1002-4a5b-8c9d-000000001002';

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'ord-1003',
    orderCode: 'TT-1003',
    trackingToken: SAMPLE_TOKEN_A,
    restaurantId: 'rest-kashi-spice',
    tableId: 'tbl-1-3',
    tableNumber: '3',
    orderType: 'DINE_IN',
    customerName: 'Meera & Family',
    customerPhone: '9415022334',
    status: 'PREPARING',
    paymentMethod: 'CASH',
    paymentStatus: 'PENDING',
    subtotal: 810,
    taxAmount: 40.5,
    serviceCharge: 0,
    totalAmount: 850.5,
    notes: '',
    items: [],
    history: [],
    createdAt: '2026-11-30T10:00:00.000Z',
    updatedAt: '2026-11-30T10:05:00.000Z',
    ...overrides,
  };
}

test('parseOrderTokenInput rejects empty and malformed inputs', () => {
  const empty = parseOrderTokenInput('   ');
  assert.equal(empty.ok, false);

  const malformed = parseOrderTokenInput('TT-1003');
  assert.equal(malformed.ok, false);

  const badComposite = parseOrderTokenInput('ord-1003:not-a-uuid');
  assert.equal(badComposite.ok, false);
});

test('parseOrderTokenInput parses single UUID, composite token, and tracking URLs', () => {
  const uuidRes = parseOrderTokenInput(`  ${SAMPLE_TOKEN_A.toUpperCase()}  `);
  assert.equal(uuidRes.ok, true);
  if (uuidRes.ok) {
    assert.equal(uuidRes.value.kind, 'uuid');
    assert.equal(uuidRes.value.token, SAMPLE_TOKEN_A);
    assert.equal(uuidRes.value.orderId, null);
  }

  const compositeRes = parseOrderTokenInput(`ord-1003:${SAMPLE_TOKEN_A}`);
  assert.equal(compositeRes.ok, true);
  if (compositeRes.ok) {
    assert.equal(compositeRes.value.kind, 'composite');
    assert.equal(compositeRes.value.orderId, 'ord-1003');
    assert.equal(compositeRes.value.token, SAMPLE_TOKEN_A);
  }

  const urlRes = parseOrderTokenInput(
    `https://tabletap.app/?view=customer&order=ord-1003&token=${SAMPLE_TOKEN_A}`
  );
  assert.equal(urlRes.ok, true);
  if (urlRes.ok) {
    assert.equal(urlRes.value.kind, 'composite');
    assert.equal(urlRes.value.orderId, 'ord-1003');
    assert.equal(urlRes.value.token, SAMPLE_TOKEN_A);
  }

  const shortUrlRes = parseOrderTokenInput(`?track=${SAMPLE_TOKEN_B}`);
  assert.equal(shortUrlRes.ok, true);
  if (shortUrlRes.ok) {
    assert.equal(shortUrlRes.value.kind, 'uuid');
    assert.equal(shortUrlRes.value.token, SAMPLE_TOKEN_B);
  }
});

test('findLocalOrderByToken enforces exact token & optional orderId match', () => {
  const orders = [
    makeOrder({ id: 'ord-1003', trackingToken: SAMPLE_TOKEN_A }),
    makeOrder({ id: 'ord-1002', trackingToken: SAMPLE_TOKEN_B }),
  ];

  const byUuid = parseOrderTokenInput(SAMPLE_TOKEN_A);
  assert.equal(byUuid.ok, true);
  if (byUuid.ok) {
    assert.equal(findLocalOrderByToken(orders, byUuid.value)?.id, 'ord-1003');
  }

  // Mismatched orderId + token pair must NOT leak the other order
  const mismatched = parseOrderTokenInput(`ord-1002:${SAMPLE_TOKEN_A}`);
  assert.equal(mismatched.ok, true);
  if (mismatched.ok) {
    assert.equal(findLocalOrderByToken(orders, mismatched.value), null);
  }
});

test('getOrderStatusProgress and isActiveTrackingStatus cover all lifecycle states', () => {
  assert.equal(isActiveTrackingStatus('RECEIVED'), true);
  assert.equal(isActiveTrackingStatus('PREPARING'), true);
  assert.equal(isActiveTrackingStatus('READY'), true);
  assert.equal(isActiveTrackingStatus('SERVED'), false);
  assert.equal(isActiveTrackingStatus('CANCELLED'), false);

  const prep = getOrderStatusProgress('PREPARING');
  assert.equal(prep.stepIndex, 2);
  assert.equal(prep.percent, 60);
  assert.equal(prep.isCancelled, false);
  assert.equal(prep.isComplete, false);

  const served = getOrderStatusProgress('SERVED');
  assert.equal(served.percent, 100);
  assert.equal(served.isComplete, true);

  const cancelled = getOrderStatusProgress('REJECTED');
  assert.equal(cancelled.isCancelled, true);
  assert.equal(cancelled.isComplete, true);
  assert.equal(cancelled.percent, 0);
});

test('generateUniqueOrderToken and formatDisplayOrderToken produce valid UUIDs', () => {
  const generated = generateUniqueOrderToken();
  assert.equal(UUID_PATTERN.test(generated), true);
  assert.equal(formatDisplayOrderToken({ id: 'ord-1', trackingToken: SAMPLE_TOKEN_A }), SAMPLE_TOKEN_A);
});
