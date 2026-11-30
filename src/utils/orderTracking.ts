import type { Order, OrderStatus } from '../types/tabletap';
import { isOrderCancelled, ORDER_STATUS_LABELS, ORDER_STATUS_SEQUENCE } from './orderMath';

export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ParsedOrderToken {
  raw: string;
  token: string;
  orderId: string | null;
  kind: 'uuid' | 'composite';
}

export type ParseOrderTokenResult =
  | { ok: true; value: ParsedOrderToken }
  | { ok: false; error: string };

/**
 * Parses and validates a customer-entered unique order token.
 * Accepts:
 *  - A unique UUID tracking token (e.g. "a1b2c3d4-1003-4a5b-8c9d-000000001003")
 *  - A composite "<orderId>:<trackingToken>" string
 *  - A full tracking URL containing "?track=<token>" or "?order=<id>&token=<token>"
 */
export function parseOrderTokenInput(rawInput: string): ParseOrderTokenResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return {
      ok: false,
      error: 'Please enter your unique order token.',
    };
  }

  let candidate = trimmed;

  // Support pasting a full tracking link directly
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('?')) {
    try {
      const url = trimmed.startsWith('?')
        ? new URL(`https://tabletap.local/${trimmed}`)
        : new URL(trimmed);
      const trackParam = url.searchParams.get('track')?.trim();
      const orderParam = url.searchParams.get('order')?.trim();
      const tokenParam = url.searchParams.get('token')?.trim();

      if (orderParam && tokenParam) {
        candidate = `${orderParam}:${tokenParam}`;
      } else if (trackParam) {
        candidate = trackParam;
      } else if (tokenParam) {
        candidate = tokenParam;
      }
    } catch {
      // Fall through to standard validation
    }
  }

  // Composite format: "<orderId>:<trackingToken>"
  const colonIdx = candidate.indexOf(':');
  if (colonIdx > 0) {
    const orderId = candidate.slice(0, colonIdx).trim();
    const token = candidate.slice(colonIdx + 1).trim();
    if (!orderId || !UUID_PATTERN.test(token)) {
      return {
        ok: false,
        error: 'That order token format looks invalid. Please paste the full token from your order receipt.',
      };
    }
    return {
      ok: true,
      value: {
        raw: candidate,
        orderId,
        token: token.toLowerCase(),
        kind: 'composite',
      },
    };
  }

  // Single unique UUID token
  if (UUID_PATTERN.test(candidate)) {
    return {
      ok: true,
      value: {
        raw: candidate,
        orderId: null,
        token: candidate.toLowerCase(),
        kind: 'uuid',
      },
    };
  }

  return {
    ok: false,
    error:
      'Invalid order token format. Enter the unique token shown on your confirmation receipt (UUID format).',
  };
}

/**
 * Formats the canonical copyable token for an order.
 * Uses the unique UUID tracking token directly when available.
 */
export function formatDisplayOrderToken(order: Pick<Order, 'id' | 'trackingToken'>): string {
  if (order.trackingToken && UUID_PATTERN.test(order.trackingToken)) {
    return order.trackingToken.toLowerCase();
  }
  return order.trackingToken || order.id;
}

/**
 * Generates a unique UUID v4 tracking token for local/demo mode orders.
 */
export function generateUniqueOrderToken(): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Looks up a single order by its unique token in local/demo mode.
 * Requires exact token match (and matching orderId when provided) to preserve guest isolation.
 */
export function findLocalOrderByToken(
  orders: Order[],
  parsed: ParsedOrderToken
): Order | null {
  const targetToken = parsed.token.toLowerCase();
  return (
    orders.find((order) => {
      if (!order.trackingToken) return false;
      const tokenMatches = order.trackingToken.toLowerCase() === targetToken;
      if (!tokenMatches) return false;
      if (parsed.orderId && order.id !== parsed.orderId) return false;
      return true;
    }) || null
  );
}

/**
 * Returns true if the order is still actively progressing and should auto-refresh.
 */
export function isActiveTrackingStatus(status: OrderStatus): boolean {
  return status === 'RECEIVED' || status === 'ACCEPTED' || status === 'PREPARING' || status === 'READY';
}

export interface OrderProgressSummary {
  stepIndex: number;
  totalSteps: number;
  percent: number;
  label: string;
  headline: string;
  guidance: string;
  isCancelled: boolean;
  isComplete: boolean;
}

/**
 * Computes structured progress metadata for customer-facing order status display.
 */
export function getOrderStatusProgress(status: OrderStatus): OrderProgressSummary {
  const totalSteps = ORDER_STATUS_SEQUENCE.length;

  if (isOrderCancelled(status)) {
    return {
      stepIndex: -1,
      totalSteps,
      percent: 0,
      label: ORDER_STATUS_LABELS[status],
      headline: 'Order Cancelled',
      guidance: 'Please speak with our staff if you would like to place a replacement order.',
      isCancelled: true,
      isComplete: true,
    };
  }

  const stepIndex = Math.max(0, ORDER_STATUS_SEQUENCE.indexOf(status));
  const percent = Math.round(((stepIndex + 1) / totalSteps) * 100);

  const copyByStatus: Record<
    Exclude<OrderStatus, 'CANCELLED' | 'REJECTED'>,
    { headline: string; guidance: string }
  > = {
    RECEIVED: {
      headline: 'Order Received by Kitchen',
      guidance: 'Your order is in the queue and waiting for kitchen confirmation.',
    },
    ACCEPTED: {
      headline: 'Confirmed by Kitchen',
      guidance: 'The kitchen has accepted your order and will begin cooking shortly.',
    },
    PREPARING: {
      headline: 'Freshly Preparing Your Dishes',
      guidance: 'Our chefs are actively cooking your items right now.',
    },
    READY: {
      headline: 'Ready to Serve',
      guidance: 'Your dishes are plated and ready for table delivery or counter pickup.',
    },
    SERVED: {
      headline: 'Order Served — Enjoy Your Meal',
      guidance: 'All items have been delivered. Thank you for dining with us.',
    },
  };

  const copy = copyByStatus[status as Exclude<OrderStatus, 'CANCELLED' | 'REJECTED'>] || copyByStatus.RECEIVED;

  return {
    stepIndex,
    totalSteps,
    percent,
    label: ORDER_STATUS_LABELS[status],
    headline: copy.headline,
    guidance: copy.guidance,
    isCancelled: false,
    isComplete: status === 'SERVED',
  };
}
