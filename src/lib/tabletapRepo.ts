import type {
  CartItem,
  Category,
  ItemAddon,
  ItemVariant,
  MenuItem,
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistoryEntry,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  RestaurantSettings,
  RestaurantTable,
  SessionUser,
  StaffMember,
  StaffRole,
  SubscriptionPlan,
  TableStatus,
  TableTapState,
} from '../types/tabletap';
import { getSupabaseClient } from './supabase';
import { DISH_IMAGES, sanitizeImageUrl } from '../utils/tenantStore';

interface RawPlanRow {
  id: string;
  code: string;
  name: string;
  monthly_price_inr: number | string;
  max_tables: number;
  max_staff: number;
  features: unknown;
  is_active: boolean;
}

interface RawSettingsRow {
  restaurant_id: string;
  currency_symbol: string;
  gst_percent: number | string;
  service_charge_percent: number | string;
  accept_dine_in: boolean;
  accept_takeaway: boolean;
  cash_payment_enabled: boolean;
  upi_configured: boolean;
  gateway_configured: boolean;
  whatsapp_configured: boolean;
}

interface RawRestaurantRow {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  logo_url: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  owner_id: string | null;
  subscription_plan_id: string | null;
  is_active: boolean;
  created_at: string;
}

interface RawCategoryRow {
  id: string;
  restaurant_id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

interface RawMenuItemRow {
  id: string;
  restaurant_id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: number | string;
  image_url: string | null;
  is_veg: boolean;
  is_available: boolean;
  prep_time_mins: number;
}

interface RawVariantRow {
  id: string;
  restaurant_id: string;
  menu_item_id: string;
  name: string;
  price_delta: number | string;
  is_default: boolean;
}

interface RawAddonRow {
  id: string;
  restaurant_id: string;
  menu_item_id: string;
  name: string;
  price: number | string;
}

interface RawTableRow {
  id: string;
  restaurant_id: string;
  table_number: string;
  label: string | null;
  seats: number;
  status: TableStatus;
  is_active: boolean;
}

interface RawStaffRow {
  id: string;
  restaurant_id: string;
  user_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  is_active: boolean;
  created_at: string;
}

interface RawOrderRow {
  id: string;
  order_code: string;
  tracking_token: string | null;
  restaurant_id: string;
  table_id: string | null;
  table_number: string | null;
  order_type: OrderType;
  customer_name: string;
  customer_phone: string | null;
  status: OrderStatus;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  subtotal: number | string;
  tax_amount: number | string;
  service_charge: number | string;
  total_amount: number | string;
  notes: string | null;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

interface RawOrderItemRow {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price: number | string;
  line_total: number | string;
  variant_name: string | null;
  addons_json: unknown;
  special_instructions: string | null;
}

interface RawOrderHistoryRow {
  id: string;
  order_id: string;
  status: OrderStatus;
  changed_by: string | null;
  note: string | null;
  created_at: string;
}

function toNum(v: number | string | null | undefined, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function defaultSettings(restaurantId: string): RestaurantSettings {
  return {
    restaurantId,
    currencySymbol: '₹',
    gstPercent: 5,
    serviceChargePercent: 0,
    acceptDineIn: true,
    acceptTakeaway: true,
    cashPaymentEnabled: true,
    upiConfigured: false,
    gatewayConfigured: false,
    whatsappConfigured: false,
  };
}

/**
 * Hydrates the authenticated Supabase user and resolves their real role
 * from `profiles.is_super_admin` and `restaurant_members`.
 */
export async function resolveCloudSession(): Promise<SessionUser | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const {
    data: { session },
    error: sessionErr,
  } = await client.auth.getSession();

  if (sessionErr || !session?.user) return null;
  const authUser = session.user;

  const { data: profile } = await client
    .from('profiles')
    .select('id, full_name, email, is_super_admin')
    .eq('id', authUser.id)
    .maybeSingle();

  const fullName =
    profile?.full_name ||
    (authUser.user_metadata?.full_name as string | undefined) ||
    authUser.email?.split('@')[0] ||
    'Staff Member';
  const email = (profile?.email || authUser.email || '').toLowerCase();

  if (profile?.is_super_admin) {
    return {
      id: authUser.id,
      fullName,
      email,
      role: 'super_admin',
      restaurantId: null,
      isCloudSession: true,
    };
  }

  const { data: memberships } = await client
    .from('restaurant_members')
    .select('restaurant_id, role, is_active')
    .eq('user_id', authUser.id)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .limit(1);

  const membership = memberships?.[0];
  if (membership) {
    return {
      id: authUser.id,
      fullName,
      email,
      role: membership.role as StaffRole,
      restaurantId: membership.restaurant_id as string,
      isCloudSession: true,
    };
  }

  return {
    id: authUser.id,
    fullName,
    email,
    role: 'customer',
    restaurantId: null,
    isCloudSession: true,
  };
}

/**
 * Loads real multi-tenant data from Supabase Postgres.
 * Respects RLS: guests only receive public menu/restaurant/table data;
 * staff receive their tenant's orders & staff list; super_admin receives all tenants.
 */
export async function fetchCloudPlatformBundle(
  preferredSlug?: string | null,
  sessionUser?: SessionUser | null
): Promise<{ state: TableTapState; preferredRestaurantId: string | null } | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const [plansRes, restaurantsRes, settingsRes] = await Promise.all([
    client.from('subscription_plans').select('*').order('monthly_price_inr', { ascending: true }),
    client.from('restaurants').select('*').order('created_at', { ascending: false }),
    client.from('restaurant_settings').select('*'),
  ]);

  if (restaurantsRes.error) {
    throw new Error(`Could not load restaurants: ${restaurantsRes.error.message}`);
  }

  const plans: SubscriptionPlan[] = ((plansRes.data || []) as RawPlanRow[]).map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    monthlyPriceInr: toNum(p.monthly_price_inr),
    maxTables: p.max_tables,
    maxStaff: p.max_staff,
    features: Array.isArray(p.features) ? p.features.map(String) : [],
    isActive: p.is_active,
  }));

  const planCodeById = new Map<string, string>();
  for (const p of plans) planCodeById.set(p.id, p.code);

  const settingsByRest = new Map<string, RestaurantSettings>();
  for (const row of (settingsRes.data || []) as RawSettingsRow[]) {
    settingsByRest.set(row.restaurant_id, {
      restaurantId: row.restaurant_id,
      currencySymbol: row.currency_symbol || '₹',
      gstPercent: toNum(row.gst_percent, 5),
      serviceChargePercent: toNum(row.service_charge_percent, 0),
      acceptDineIn: row.accept_dine_in,
      acceptTakeaway: row.accept_takeaway,
      cashPaymentEnabled: row.cash_payment_enabled,
      upiConfigured: row.upi_configured,
      gatewayConfigured: row.gateway_configured,
      whatsappConfigured: row.whatsapp_configured,
    });
  }

  const restaurants: Restaurant[] = ((restaurantsRes.data || []) as RawRestaurantRow[]).map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    tagline: r.tagline || '',
    logoUrl: r.logo_url ? sanitizeImageUrl(r.logo_url) : undefined,
    address: r.address || '',
    city: r.city || '',
    phone: r.phone || '',
    email: r.email || '',
    ownerName: r.email?.split('@')[0] || 'Owner',
    planCode: (r.subscription_plan_id && planCodeById.get(r.subscription_plan_id)) || 'starter_free',
    isActive: r.is_active,
    createdAt: r.created_at,
    settings: settingsByRest.get(r.id) || defaultSettings(r.id),
  }));

  if (restaurants.length === 0) {
    return {
      state: {
        restaurants: [],
        categories: [],
        menuItems: [],
        tables: [],
        staff: [],
        orders: [],
        plans,
      },
      preferredRestaurantId: null,
    };
  }

  let targetRest = restaurants[0];
  if (preferredSlug) {
    const bySlug = restaurants.find((r) => r.slug === preferredSlug);
    if (bySlug) targetRest = bySlug;
  } else if (sessionUser?.restaurantId) {
    const byMember = restaurants.find((r) => r.id === sessionUser.restaurantId);
    if (byMember) targetRest = byMember;
  }

  const isSuperAdmin = sessionUser?.role === 'super_admin';
  const isStaff = Boolean(
    sessionUser?.isCloudSession &&
      ['super_admin', 'owner', 'manager', 'kitchen', 'waiter'].includes(sessionUser.role)
  );

  // Fetch public catalog tables (scoped to target restaurant unless super admin needs cross-tenant counts)
  const catQuery = client.from('categories').select('*').order('sort_order', { ascending: true });
  const itemQuery = client.from('menu_items').select('*').order('created_at', { ascending: false });
  const varQuery = client.from('item_variants').select('*');
  const addonQuery = client.from('item_addons').select('*');
  const tableQuery = client.from('restaurant_tables').select('*').order('table_number', { ascending: true });

  const [catRes, itemRes, varRes, addonRes, tableRes] = await Promise.all([
    isSuperAdmin ? catQuery : catQuery.eq('restaurant_id', targetRest.id),
    isSuperAdmin ? itemQuery : itemQuery.eq('restaurant_id', targetRest.id),
    isSuperAdmin ? varQuery : varQuery.eq('restaurant_id', targetRest.id),
    isSuperAdmin ? addonQuery : addonQuery.eq('restaurant_id', targetRest.id),
    isSuperAdmin ? tableQuery : tableQuery.eq('restaurant_id', targetRest.id),
  ]);

  const categories: Category[] = ((catRes.data || []) as RawCategoryRow[]).map((c) => ({
    id: c.id,
    restaurantId: c.restaurant_id,
    name: c.name,
    sortOrder: c.sort_order,
    isActive: c.is_active,
  }));

  const variantsByItem = new Map<string, ItemVariant[]>();
  for (const v of (varRes.data || []) as RawVariantRow[]) {
    const list = variantsByItem.get(v.menu_item_id) || [];
    list.push({
      id: v.id,
      name: v.name,
      priceDelta: toNum(v.price_delta),
      isDefault: v.is_default,
    });
    variantsByItem.set(v.menu_item_id, list);
  }

  const addonsByItem = new Map<string, ItemAddon[]>();
  for (const a of (addonRes.data || []) as RawAddonRow[]) {
    const list = addonsByItem.get(a.menu_item_id) || [];
    list.push({
      id: a.id,
      name: a.name,
      price: toNum(a.price),
    });
    addonsByItem.set(a.menu_item_id, list);
  }

  const menuItems: MenuItem[] = ((itemRes.data || []) as RawMenuItemRow[]).map((m) => ({
    id: m.id,
    restaurantId: m.restaurant_id,
    categoryId: m.category_id,
    name: m.name,
    description: m.description || '',
    price: toNum(m.price),
    imageUrl: sanitizeImageUrl(m.image_url || '') || DISH_IMAGES.mains,
    isVeg: m.is_veg,
    isAvailable: m.is_available,
    prepTimeMins: m.prep_time_mins || 15,
    variants: variantsByItem.get(m.id) || [],
    addons: addonsByItem.get(m.id) || [],
  }));

  const tables: RestaurantTable[] = ((tableRes.data || []) as RawTableRow[]).map((t) => ({
    id: t.id,
    restaurantId: t.restaurant_id,
    tableNumber: t.table_number,
    label: t.label || 'Main Dining',
    seats: t.seats,
    status: t.status,
    isActive: t.is_active,
  }));

  let staff: StaffMember[] = [];
  let orders: Order[] = [];

  if (isStaff) {
    const staffQuery = client.from('restaurant_members').select('*').order('created_at', { ascending: false });
    const ordersQuery = client.from('orders').select('*').order('created_at', { ascending: false }).limit(250);
    const oiQuery = client.from('order_items').select('*');
    const histQuery = client.from('order_status_history').select('*').order('created_at', { ascending: true });

    const [staffRes, ordersRes, oiRes, histRes] = await Promise.all([
      isSuperAdmin ? staffQuery : staffQuery.eq('restaurant_id', targetRest.id),
      isSuperAdmin ? ordersQuery : ordersQuery.eq('restaurant_id', targetRest.id),
      isSuperAdmin ? oiQuery : oiQuery.eq('restaurant_id', targetRest.id),
      isSuperAdmin ? histQuery : histQuery.eq('restaurant_id', targetRest.id),
    ]);

    staff = ((staffRes.data || []) as RawStaffRow[]).map((s) => ({
      id: s.id,
      restaurantId: s.restaurant_id,
      fullName: s.full_name,
      email: s.email,
      phone: s.phone || '',
      role: s.role,
      isActive: s.is_active,
      createdAt: s.created_at,
    }));

    // Enrich owner names on restaurants when staff data is visible
    for (const r of restaurants) {
      const ownerRow = staff.find((s) => s.restaurantId === r.id && s.role === 'owner');
      if (ownerRow) r.ownerName = ownerRow.fullName;
    }

    const itemsByOrder = new Map<string, OrderItem[]>();
    for (const oi of (oiRes.data || []) as RawOrderItemRow[]) {
      const list = itemsByOrder.get(oi.order_id) || [];
      const addonsParsed = Array.isArray(oi.addons_json)
        ? (oi.addons_json as { name?: string; price?: number }[]).map((a) => ({
            name: String(a.name || ''),
            price: toNum(a.price),
          }))
        : [];
      list.push({
        id: oi.id,
        menuItemId: oi.menu_item_id || '',
        itemName: oi.item_name,
        quantity: oi.quantity,
        unitPrice: toNum(oi.unit_price),
        lineTotal: toNum(oi.line_total),
        variantName: oi.variant_name,
        addons: addonsParsed,
        specialInstructions: oi.special_instructions || '',
      });
      itemsByOrder.set(oi.order_id, list);
    }

    const historyByOrder = new Map<string, OrderStatusHistoryEntry[]>();
    for (const h of (histRes.data || []) as RawOrderHistoryRow[]) {
      const list = historyByOrder.get(h.order_id) || [];
      list.push({
        id: h.id,
        status: h.status,
        changedBy: h.changed_by || '',
        note: h.note || undefined,
        createdAt: h.created_at,
      });
      historyByOrder.set(h.order_id, list);
    }

    orders = ((ordersRes.data || []) as RawOrderRow[]).map((o) => ({
      id: o.id,
      orderCode: o.order_code,
      trackingToken: o.tracking_token || undefined,
      restaurantId: o.restaurant_id,
      tableId: o.table_id,
      tableNumber: o.table_number,
      orderType: o.order_type,
      customerName: o.customer_name,
      customerPhone: o.customer_phone || '',
      status: o.status,
      paymentMethod: o.payment_method,
      paymentStatus: o.payment_status,
      subtotal: toNum(o.subtotal),
      taxAmount: toNum(o.tax_amount),
      serviceCharge: toNum(o.service_charge),
      totalAmount: toNum(o.total_amount),
      notes: o.notes || '',
      rejectionReason: o.rejection_reason || undefined,
      items: itemsByOrder.get(o.id) || [],
      history: historyByOrder.get(o.id) || [],
      createdAt: o.created_at,
      updatedAt: o.updated_at,
    }));
  }

  return {
    state: {
      restaurants,
      categories,
      menuItems,
      tables,
      staff,
      orders,
      plans,
    },
    preferredRestaurantId: targetRest.id,
  };
}

/**
 * Calls SECURITY DEFINER RPC `place_public_order` so prices, GST & service charge
 * are computed authoritatively on the server from live `menu_items` rows.
 */
export async function placeCloudOrder(input: {
  restaurantId: string;
  orderType: OrderType;
  tableNumber: string | null;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  notes: string;
  cart: CartItem[];
}): Promise<{ orderId: string; orderCode: string; trackingToken: string }> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client not configured.');

  const payloadItems = input.cart.map((c) => ({
    menuItemId: c.menuItemId,
    quantity: c.quantity,
    variantId: c.variant?.id || null,
    addonIds: c.addons.map((a) => a.id),
    specialInstructions: c.specialInstructions || '',
  }));

  const { data, error } = await client.rpc('place_public_order', {
    p_restaurant_id: input.restaurantId,
    p_order_type: input.orderType,
    p_table_number: input.tableNumber,
    p_customer_name: input.customerName,
    p_customer_phone: input.customerPhone,
    p_payment_method: input.paymentMethod,
    p_notes: input.notes,
    p_items: payloadItems,
  });

  if (error) {
    throw new Error(error.message || 'Could not submit order to kitchen.');
  }

  const parsed = data as { orderId: string; orderCode: string; trackingToken: string };
  return parsed;
}

function mapTrackedOrderRow(raw: Record<string, unknown>, fallbackToken: string): Order {
  return {
    id: String(raw.id),
    orderCode: String(raw.orderCode),
    trackingToken: String(raw.trackingToken || fallbackToken),
    restaurantId: String(raw.restaurantId),
    tableId: raw.tableId ? String(raw.tableId) : null,
    tableNumber: raw.tableNumber ? String(raw.tableNumber) : null,
    orderType: (raw.orderType as OrderType) || 'DINE_IN',
    customerName: String(raw.customerName || ''),
    customerPhone: String(raw.customerPhone || ''),
    status: (raw.status as OrderStatus) || 'RECEIVED',
    paymentMethod: (raw.paymentMethod as PaymentMethod) || 'CASH',
    paymentStatus: (raw.paymentStatus as PaymentStatus) || 'PENDING',
    subtotal: toNum(raw.subtotal as number),
    taxAmount: toNum(raw.taxAmount as number),
    serviceCharge: toNum(raw.serviceCharge as number),
    totalAmount: toNum(raw.totalAmount as number),
    notes: String(raw.notes || ''),
    rejectionReason: raw.rejectionReason ? String(raw.rejectionReason) : undefined,
    items: Array.isArray(raw.items) ? (raw.items as OrderItem[]) : [],
    history: Array.isArray(raw.history) ? (raw.history as OrderStatusHistoryEntry[]) : [],
    createdAt: String(raw.createdAt || new Date().toISOString()),
    updatedAt: String(raw.updatedAt || new Date().toISOString()),
  };
}

/**
 * Fetches a single guest order securely using its UUID + secret tracking token
 * via `get_order_by_token` RPC (no cross-guest data exposure).
 */
export async function fetchTrackedOrderByToken(
  orderId: string,
  trackingToken: string
): Promise<Order | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client.rpc('get_order_by_token', {
    p_order_id: orderId,
    p_token: trackingToken,
  });

  if (error) {
    throw new Error(error.message || 'Could not fetch order status from database.');
  }
  if (!data) return null;
  return mapTrackedOrderRow(data as Record<string, unknown>, trackingToken);
}

/**
 * Fetches a single guest order using only its unique tracking token (UUID)
 * via `get_order_by_unique_token` RPC.
 */
export async function fetchTrackedOrderByUniqueToken(
  trackingToken: string
): Promise<Order | null> {
  const client = getSupabaseClient();
  if (!client) return null;

  const { data, error } = await client.rpc('get_order_by_unique_token', {
    p_token: trackingToken,
  });

  if (error) {
    if (
      error.code === 'PGRST202' ||
      error.message?.toLowerCase().includes('get_order_by_unique_token')
    ) {
      throw new Error(
        'Single-token lookup RPC is not installed in Supabase yet. Run supabase/migrations/20261130_order_tracking_token_rpc.sql in SQL Editor, or enter your full orderId:token.'
      );
    }
    throw new Error(error.message || 'Could not look up order with this token.');
  }
  if (!data) return null;
  return mapTrackedOrderRow(data as Record<string, unknown>, trackingToken);
}

/**
 * Calls SECURITY DEFINER RPC `create_restaurant_workspace` to atomically create
 * profile, restaurant, owner membership, settings, categories, starter items, and tables.
 */
export async function createCloudRestaurantWorkspace(input: {
  ownerName: string;
  restaurantName: string;
  slug: string;
  city: string;
  address: string;
  phone: string;
}): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client not configured.');

  const { data, error } = await client.rpc('create_restaurant_workspace', {
    p_owner_name: input.ownerName,
    p_restaurant_name: input.restaurantName,
    p_slug: input.slug,
    p_city: input.city,
    p_address: input.address,
    p_phone: input.phone,
  });

  if (error) {
    throw new Error(error.message || 'Could not create restaurant workspace.');
  }
  return String(data);
}

// ---------------------------------------------------------------------------
// Cloud Mutations for Staff / Owner / Super Admin
// ---------------------------------------------------------------------------

export async function updateCloudOrderStatus(
  restaurantId: string,
  orderId: string,
  nextStatus: OrderStatus,
  changedBy: string,
  reason?: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const patch: Record<string, unknown> = {
    status: nextStatus,
    updated_at: new Date().toISOString(),
  };
  if (nextStatus === 'CANCELLED' || nextStatus === 'REJECTED') {
    patch.rejection_reason = reason || 'Cancelled by kitchen';
  }

  const { error } = await client
    .from('orders')
    .update(patch)
    .eq('id', orderId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);

  const { error: histErr } = await client.from('order_status_history').insert({
    restaurant_id: restaurantId,
    order_id: orderId,
    status: nextStatus,
    changed_by: changedBy,
    note: reason || null,
  });
  if (histErr) throw new Error(histErr.message);
}

export async function updateCloudOrderPayment(
  restaurantId: string,
  orderId: string,
  paymentStatus: PaymentStatus
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('orders')
    .update({ payment_status: paymentStatus, updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function updateCloudTableStatus(
  restaurantId: string,
  tableId: string,
  status: TableStatus
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('restaurant_tables')
    .update({ status })
    .eq('id', tableId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function saveCloudMenuItem(
  restaurantId: string,
  input: Omit<MenuItem, 'id' | 'restaurantId'> & { id?: string }
): Promise<string> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client not configured.');

  const row = {
    restaurant_id: restaurantId,
    category_id: input.categoryId,
    name: input.name,
    description: input.description,
    price: input.price,
    image_url: sanitizeImageUrl(input.imageUrl) || null,
    is_veg: input.isVeg,
    is_available: input.isAvailable,
    prep_time_mins: input.prepTimeMins,
    updated_at: new Date().toISOString(),
  };

  let itemId = input.id;
  if (itemId) {
    const { error } = await client
      .from('menu_items')
      .update(row)
      .eq('id', itemId)
      .eq('restaurant_id', restaurantId);
    if (error) throw new Error(error.message);
  } else {
    const { data, error } = await client.from('menu_items').insert(row).select('id').single();
    if (error) throw new Error(error.message);
    itemId = String(data.id);
  }

  // Replace variants & addons cleanly for this item
  await client.from('item_variants').delete().eq('menu_item_id', itemId).eq('restaurant_id', restaurantId);
  if (input.variants.length > 0) {
    const { error: vErr } = await client.from('item_variants').insert(
      input.variants.map((v, idx) => ({
        restaurant_id: restaurantId,
        menu_item_id: itemId,
        name: v.name,
        price_delta: v.priceDelta,
        is_default: v.isDefault ?? idx === 0,
      }))
    );
    if (vErr) throw new Error(vErr.message);
  }

  await client.from('item_addons').delete().eq('menu_item_id', itemId).eq('restaurant_id', restaurantId);
  if (input.addons.length > 0) {
    const { error: aErr } = await client.from('item_addons').insert(
      input.addons.map((a) => ({
        restaurant_id: restaurantId,
        menu_item_id: itemId,
        name: a.name,
        price: a.price,
      }))
    );
    if (aErr) throw new Error(aErr.message);
  }

  return itemId;
}

export async function updateCloudMenuItemPrice(
  restaurantId: string,
  itemId: string,
  price: number
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('menu_items')
    .update({ price, updated_at: new Date().toISOString() })
    .eq('id', itemId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function toggleCloudMenuItemAvailability(
  restaurantId: string,
  itemId: string,
  nextAvailable: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('menu_items')
    .update({ is_available: nextAvailable, updated_at: new Date().toISOString() })
    .eq('id', itemId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function deleteCloudMenuItem(restaurantId: string, itemId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('menu_items')
    .delete()
    .eq('id', itemId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function addCloudCategory(
  restaurantId: string,
  name: string,
  sortOrder: number
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client.from('categories').insert({
    restaurant_id: restaurantId,
    name,
    sort_order: sortOrder,
    is_active: true,
  });
  if (error) throw new Error(error.message);
}

export async function deleteCloudCategory(restaurantId: string, categoryId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('categories')
    .delete()
    .eq('id', categoryId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function saveCloudTable(
  restaurantId: string,
  input: { id?: string; tableNumber: string; label: string; seats: number }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  if (input.id) {
    const { error } = await client
      .from('restaurant_tables')
      .update({
        table_number: input.tableNumber,
        label: input.label,
        seats: input.seats,
      })
      .eq('id', input.id)
      .eq('restaurant_id', restaurantId);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await client.from('restaurant_tables').insert({
      restaurant_id: restaurantId,
      table_number: input.tableNumber,
      label: input.label,
      seats: input.seats,
      status: 'AVAILABLE',
      is_active: true,
    });
    if (error) throw new Error(error.message);
  }
}

export async function deleteCloudTable(restaurantId: string, tableId: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('restaurant_tables')
    .delete()
    .eq('id', tableId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function addCloudStaff(
  restaurantId: string,
  input: { fullName: string; email: string; phone: string; role: StaffRole }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client.from('restaurant_members').insert({
    restaurant_id: restaurantId,
    full_name: input.fullName,
    email: input.email.toLowerCase(),
    phone: input.phone || null,
    role: input.role,
    is_active: true,
  });
  if (error) throw new Error(error.message);
}

export async function toggleCloudStaffActive(
  restaurantId: string,
  staffId: string,
  nextActive: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('restaurant_members')
    .update({ is_active: nextActive })
    .eq('id', staffId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function updateCloudStaffRole(
  restaurantId: string,
  staffId: string,
  role: StaffRole
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('restaurant_members')
    .update({ role })
    .eq('id', staffId)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function updateCloudRestaurantProfile(
  restaurantId: string,
  patch: Partial<Pick<Restaurant, 'name' | 'tagline' | 'logoUrl' | 'address' | 'city' | 'phone' | 'email'>>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) dbPatch.name = patch.name;
  if (patch.tagline !== undefined) dbPatch.tagline = patch.tagline;
  if (patch.logoUrl !== undefined) dbPatch.logo_url = patch.logoUrl ? sanitizeImageUrl(patch.logoUrl) : null;
  if (patch.address !== undefined) dbPatch.address = patch.address;
  if (patch.city !== undefined) dbPatch.city = patch.city;
  if (patch.phone !== undefined) dbPatch.phone = patch.phone;
  if (patch.email !== undefined) dbPatch.email = patch.email;

  const { error } = await client.from('restaurants').update(dbPatch).eq('id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function updateCloudRestaurantSettings(
  restaurantId: string,
  patch: Partial<RestaurantSettings>
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.gstPercent !== undefined) dbPatch.gst_percent = patch.gstPercent;
  if (patch.serviceChargePercent !== undefined) dbPatch.service_charge_percent = patch.serviceChargePercent;
  if (patch.acceptDineIn !== undefined) dbPatch.accept_dine_in = patch.acceptDineIn;
  if (patch.acceptTakeaway !== undefined) dbPatch.accept_takeaway = patch.acceptTakeaway;
  if (patch.currencySymbol !== undefined) dbPatch.currency_symbol = patch.currencySymbol;

  const { error } = await client
    .from('restaurant_settings')
    .update(dbPatch)
    .eq('restaurant_id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function toggleCloudRestaurantActive(
  restaurantId: string,
  nextActive: boolean
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('restaurants')
    .update({ is_active: nextActive, updated_at: new Date().toISOString() })
    .eq('id', restaurantId);
  if (error) throw new Error(error.message);
}

export async function updateCloudRestaurantPlan(
  restaurantId: string,
  planId: string
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase client is not configured.');

  const { error } = await client
    .from('restaurants')
    .update({ subscription_plan_id: planId, updated_at: new Date().toISOString() })
    .eq('id', restaurantId);
  if (error) throw new Error(error.message);
}
