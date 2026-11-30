import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AdminTab,
  AppWorkspace,
  CartItem,
  Category,
  ItemAddon,
  ItemVariant,
  MenuItem,
  Order,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PaymentStatus,
  Restaurant,
  RestaurantSettings,
  RestaurantTable,
  SessionUser,
  StaffMember,
  StaffRole,
  TableStatus,
  TableTapState,
} from '../types/tabletap';
import {
  calculateCartItemLineTotal,
  calculateCartItemUnitPrice,
  calculateCartTotals,
  canTransitionOrderStatus,
  isOrderCancelled,
  ORDER_STATUS_LABELS,
  roundCurrency,
} from '../utils/orderMath';
import {
  createSeedState,
  DISH_IMAGES,
  getTenantCategories,
  getTenantMenuItems,
  getTenantOrders,
  getTenantStaff,
  getTenantTables,
  parseRouteFromSearch,
  sanitizeImageUrl,
  slugifyRestaurantName,
} from '../utils/tenantStore';
import { getDefaultWorkspaceForRole } from '../utils/rbac';
import {
  findLocalOrderByToken,
  generateUniqueOrderToken,
  parseOrderTokenInput,
} from '../utils/orderTracking';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  addCloudCategory,
  addCloudStaff,
  createCloudRestaurantWorkspace,
  deleteCloudCategory,
  deleteCloudMenuItem,
  deleteCloudTable,
  fetchCloudPlatformBundle,
  fetchTrackedOrderByToken,
  fetchTrackedOrderByUniqueToken,
  placeCloudOrder,
  resolveCloudSession,
  saveCloudMenuItem,
  saveCloudTable,
  toggleCloudMenuItemAvailability,
  toggleCloudRestaurantActive,
  toggleCloudStaffActive,
  updateCloudMenuItemPrice,
  updateCloudOrderPayment,
  updateCloudOrderStatus,
  updateCloudRestaurantPlan,
  updateCloudRestaurantProfile,
  updateCloudRestaurantSettings,
  updateCloudStaffRole,
  updateCloudTableStatus,
} from '../lib/tabletapRepo';

const STORAGE_KEY = 'tabletap_saas_state_v1';
const TRACKED_ORDER_KEY = 'tabletap_guest_tracked_order_v1';
const CHANNEL_NAME = 'tabletap-live-sync';

const EMPTY_CLOUD_STATE: TableTapState = {
  restaurants: [],
  categories: [],
  menuItems: [],
  tables: [],
  staff: [],
  orders: [],
  plans: [],
};

const FALLBACK_RESTAURANT: Restaurant = {
  id: 'unconfigured',
  slug: 'new-restaurant',
  name: 'TABLETAP Workspace',
  tagline: 'Register your restaurant to publish your live QR digital menu',
  address: '',
  city: '',
  phone: '',
  email: '',
  ownerName: 'Owner',
  planCode: 'starter_free',
  isActive: true,
  createdAt: new Date(0).toISOString(),
  settings: {
    restaurantId: 'unconfigured',
    currencySymbol: '₹',
    gstPercent: 5,
    serviceChargePercent: 0,
    acceptDineIn: true,
    acceptTakeaway: true,
    cashPaymentEnabled: true,
    upiConfigured: false,
    gatewayConfigured: false,
    whatsappConfigured: false,
  },
};

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

interface TrackedTokenRef {
  orderId: string;
  trackingToken: string;
  restaurantId: string;
}

interface PlaceOrderInput {
  orderType: OrderType;
  tableNumber: string | null;
  customerName: string;
  customerPhone: string;
  paymentMethod: PaymentMethod;
  notes: string;
}

interface RegisterRestaurantInput {
  ownerName: string;
  email: string;
  password: string;
  restaurantName: string;
  city: string;
  address: string;
  phone: string;
}

interface TableTapContextValue {
  state: TableTapState;
  isCloudConnected: boolean;
  loadingCloud: boolean;
  cloudError: string | null;
  hasAnyRestaurants: boolean;
  isQrMode: boolean;
  setIsQrMode: (qr: boolean) => void;
  openQrPreviewForTable: (tableNumber: string) => void;
  workspace: AppWorkspace;
  setWorkspace: (ws: AppWorkspace) => void;
  adminTab: AdminTab;
  setAdminTab: (tab: AdminTab) => void;
  activeRestaurant: Restaurant;
  setActiveRestaurantById: (id: string) => void;
  activeTableNumber: string;
  setActiveTableNumber: (num: string) => void;
  sessionUser: SessionUser;
  switchDemoRole: (role: SessionUser['role'], restaurantId?: string) => void;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message: string }>;
  signOut: () => Promise<void>;
  registerRestaurant: (input: RegisterRestaurantInput) => Promise<{ ok: boolean; message: string }>;

  // Tenant-scoped slices
  tenantCategories: Category[];
  tenantMenuItems: MenuItem[];
  tenantTables: RestaurantTable[];
  tenantStaff: StaffMember[];
  tenantOrders: Order[];

  // Customer Cart & Tracked Order
  cart: CartItem[];
  addToCart: (
    item: MenuItem,
    quantity: number,
    variant: ItemVariant | null,
    addons: ItemAddon[],
    specialInstructions: string
  ) => void;
  updateCartQuantity: (cartLineId: string, delta: number) => void;
  removeFromCart: (cartLineId: string) => void;
  clearCart: () => void;
  lastTrackedOrderId: string | null;
  setLastTrackedOrderId: (id: string | null) => void;
  trackedOrder: Order | null;
  initialTrackToken: string | null;
  fetchOrderStatusByToken: (
    rawToken: string,
    orderIdHint?: string | null
  ) => Promise<{ ok: true; order: Order } | { ok: false; error: string }>;
  placeOrder: (input: PlaceOrderInput) => Promise<Order | null>;

  // Order & Floor mutations
  updateOrderStatus: (orderId: string, nextStatus: OrderStatus, reason?: string) => void;
  updateOrderPaymentStatus: (orderId: string, paymentStatus: PaymentStatus) => void;
  updateTableStatus: (tableId: string, status: TableStatus) => void;

  // Admin Menu CRUD
  saveMenuItem: (item: Omit<MenuItem, 'id' | 'restaurantId'> & { id?: string }) => void;
  quickUpdateMenuItemPrice: (itemId: string, newPrice: number) => void;
  deleteMenuItem: (itemId: string) => void;
  toggleMenuItemAvailability: (itemId: string) => void;
  addCategory: (name: string) => void;
  deleteCategory: (categoryId: string) => void;

  // Admin Table CRUD
  saveTable: (input: {
    id?: string;
    tableNumber: string;
    label: string;
    seats: number;
  }) => { ok: boolean; message?: string };
  deleteTable: (tableId: string) => void;

  // Admin Staff CRUD
  addStaffMember: (input: {
    fullName: string;
    email: string;
    phone: string;
    role: StaffRole;
  }) => { ok: boolean; message?: string };
  toggleStaffActive: (staffId: string) => void;
  updateStaffRole: (staffId: string, role: StaffRole) => void;

  // Settings & Super Admin
  updateRestaurantProfile: (
    patch: Partial<
      Pick<Restaurant, 'name' | 'tagline' | 'logoUrl' | 'address' | 'city' | 'phone' | 'email'>
    >
  ) => void;
  updateRestaurantSettings: (patch: Partial<RestaurantSettings>) => void;
  toggleRestaurantActive: (restaurantId: string) => void;
  updateRestaurantPlan: (restaurantId: string, planCode: string) => void;
  resetDemoData: () => void;

  // Notifications
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
}

const TableTapContext = createContext<TableTapContextValue | null>(null);

function loadPersistedDemoState(): TableTapState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as TableTapState;
      if (
        parsed &&
        Array.isArray(parsed.restaurants) &&
        parsed.restaurants.length > 0 &&
        Array.isArray(parsed.menuItems) &&
        Array.isArray(parsed.orders)
      ) {
        const seedOrders = createSeedState().orders;
        const seedTokenById = new Map<string, string>();
        for (const seed of seedOrders) {
          if (seed.trackingToken) seedTokenById.set(seed.id, seed.trackingToken);
        }
        return {
          ...parsed,
          orders: parsed.orders.map((o) =>
            o.trackingToken
              ? o
              : {
                  ...o,
                  trackingToken: seedTokenById.get(o.id) || generateUniqueOrderToken(),
                }
          ),
        };
      }
    }
  } catch {
    // Ignore storage errors and seed cleanly
  }
  return createSeedState();
}

function loadTrackedTokenRef(): TrackedTokenRef | null {
  try {
    const raw = window.sessionStorage.getItem(TRACKED_ORDER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TrackedTokenRef;
    if (parsed?.orderId && parsed?.trackingToken) return parsed;
  } catch {
    // Ignore sessionStorage errors
  }
  return null;
}

export const TableTapProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialRoute = useMemo(() => parseRouteFromSearch(window.location.search), []);

  const [state, setState] = useState<TableTapState>(() =>
    isSupabaseConfigured ? EMPTY_CLOUD_STATE : loadPersistedDemoState()
  );
  const [loadingCloud, setLoadingCloud] = useState<boolean>(isSupabaseConfigured);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [isQrMode, setIsQrModeState] = useState<boolean>(initialRoute.isQrMode);
  const [workspace, setWorkspaceState] = useState<AppWorkspace>(
    initialRoute.isQrMode ? 'customer' : initialRoute.workspace
  );
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [activeRestaurantId, setActiveRestaurantId] = useState<string>(() => {
    if (isSupabaseConfigured) return '';
    if (initialRoute.restaurantSlug) {
      const found = state.restaurants.find((r) => r.slug === initialRoute.restaurantSlug);
      if (found) return found.id;
    }
    return state.restaurants[0]?.id || '';
  });
  const [activeTableNumber, setActiveTableNumber] = useState<string>(
    initialRoute.tableNumber || '4'
  );
  const [cart, setCart] = useState<CartItem[]>([]);
  const [lastTrackedOrderId, setLastTrackedOrderId] = useState<string | null>(
    () => loadTrackedTokenRef()?.orderId || null
  );
  const [cloudTrackedOrder, setCloudTrackedOrder] = useState<Order | null>(null);
  const [trackedTokenRef, setTrackedTokenRef] = useState<TrackedTokenRef | null>(() =>
    loadTrackedTokenRef()
  );
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const [sessionUser, setSessionUser] = useState<SessionUser>(() => {
    if (isSupabaseConfigured || initialRoute.isQrMode) {
      return {
        id: 'guest',
        fullName: 'Dining Guest',
        email: '',
        role: 'customer',
        restaurantId: null,
        isCloudSession: false,
      };
    }
    const firstRest = state.restaurants[0];
    return {
      id: 'demo-owner-1',
      fullName: firstRest?.ownerName || 'Restaurant Owner',
      email: firstRest?.email || 'owner@tabletap.demo',
      role: 'owner',
      restaurantId: firstRest?.id || null,
      isCloudSession: false,
    };
  });

  const sessionRef = useRef<SessionUser>(sessionUser);
  sessionRef.current = sessionUser;

  const stateRef = useRef<TableTapState>(state);
  stateRef.current = state;

  const notify = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist Demo Mode state & broadcast cross-tab real-time updates (only when NOT cloud-connected)
  const commitDemoState = useCallback((updater: (prev: TableTapState) => TableTapState) => {
    setState((prev) => {
      const next = updater(prev);
      if (!isSupabaseConfigured) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          if (typeof BroadcastChannel !== 'undefined') {
            const channel = new BroadcastChannel(CHANNEL_NAME);
            channel.postMessage({ type: 'STATE_SYNC', payload: next });
            channel.close();
          }
        } catch {
          // Ignore storage quota or BroadcastChannel issues
        }
      }
      return next;
    });
  }, []);

  // Cloud state loader (Supabase Postgres + Auth)
  const refreshCloudState = useCallback(
    async (opts?: { preferredSlug?: string | null; userOverride?: SessionUser | null; silent?: boolean }) => {
      if (!isSupabaseConfigured) return;
      if (!opts?.silent) setLoadingCloud(true);
      setCloudError(null);
      try {
        const guestFallback: SessionUser = {
          id: 'guest',
          fullName: 'Dining Guest',
          email: '',
          role: 'customer',
          restaurantId: null,
          isCloudSession: false,
        };
        const user: SessionUser =
          opts?.userOverride ?? (await resolveCloudSession()) ?? guestFallback;

        setSessionUser(user);
        const slugToUse =
          opts?.preferredSlug ??
          (state.restaurants.find((r) => r.id === activeRestaurantId)?.slug ||
            initialRoute.restaurantSlug);

        const bundle = await fetchCloudPlatformBundle(slugToUse, user);
        if (bundle) {
          setState(bundle.state);
          if (bundle.preferredRestaurantId) {
            setActiveRestaurantId((prevId) => {
              if (
                prevId &&
                bundle.state.restaurants.some((r) => r.id === prevId) &&
                !opts?.preferredSlug
              ) {
                return prevId;
              }
              return bundle.preferredRestaurantId || '';
            });
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load Supabase data.';
        setCloudError(msg);
      } finally {
        if (!opts?.silent) setLoadingCloud(false);
      }
    },
    [activeRestaurantId, initialRoute.restaurantSlug, state.restaurants]
  );

  // Initial Supabase cloud boot & Auth listener
  const bootedRef = useRef(false);
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const client = getSupabaseClient();
    if (!client) return;

    if (!bootedRef.current) {
      bootedRef.current = true;
      void refreshCloudState({ preferredSlug: initialRoute.restaurantSlug });
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, _session) => {
      void refreshCloudState({ silent: true });
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [initialRoute.restaurantSlug, refreshCloudState]);

  // Demo Mode cross-tab Realtime listener (localStorage + BroadcastChannel)
  useEffect(() => {
    if (isSupabaseConfigured) return;
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setState(JSON.parse(e.newValue) as TableTapState);
        } catch {
          // Ignore malformed JSON
        }
      }
    };
    window.addEventListener('storage', onStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data?.type === 'STATE_SYNC' && event.data.payload) {
          setState(event.data.payload as TableTapState);
        }
      };
    }

    return () => {
      window.removeEventListener('storage', onStorage);
      channel?.close();
    };
  }, []);

  const hasAnyRestaurants = state.restaurants.length > 0;

  const activeRestaurant = useMemo(() => {
    return (
      state.restaurants.find((r) => r.id === activeRestaurantId) ||
      state.restaurants[0] ||
      FALLBACK_RESTAURANT
    );
  }, [state.restaurants, activeRestaurantId]);

  // Real Cross-Device Supabase Realtime Subscription (Live Menu + Live KDS + Floor Sync)
  useEffect(() => {
    if (!isSupabaseConfigured || !activeRestaurantId || activeRestaurantId === 'unconfigured') {
      return;
    }
    const client = getSupabaseClient();
    if (!client) return;

    let debounceTimer: number | null = null;
    const scheduleRefresh = (notice?: string) => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(() => {
        void refreshCloudState({ silent: true, userOverride: sessionRef.current });
        if (notice) notify(notice, 'info');
      }, 250);
    };

    const filter = `restaurant_id=eq.${activeRestaurantId}`;
    const channel = client
      .channel(`tabletap-live-${activeRestaurantId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'menu_items', filter }, () =>
        scheduleRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categories', filter }, () =>
        scheduleRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'item_variants', filter },
        () => scheduleRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'item_addons', filter }, () =>
        scheduleRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurant_settings', filter },
        () => scheduleRefresh()
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'restaurants', filter: `id=eq.${activeRestaurantId}` },
        () => scheduleRefresh()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'restaurant_tables', filter },
        () => scheduleRefresh()
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders', filter }, () =>
        scheduleRefresh('Live order update synced')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'order_status_history', filter },
        () => scheduleRefresh()
      )
      .subscribe();

    return () => {
      if (debounceTimer) window.clearTimeout(debounceTimer);
      void client.removeChannel(channel);
    };
  }, [activeRestaurantId, notify, refreshCloudState]);

  // Guest Token Order Live Sync (Supabase Cloud only — keeps `orders` RLS strict while updating guest tracker)
  useEffect(() => {
    if (!isSupabaseConfigured || !trackedTokenRef) return;
    let active = true;

    const loadGuestOrder = async () => {
      try {
        const order = await fetchTrackedOrderByToken(
          trackedTokenRef.orderId,
          trackedTokenRef.trackingToken
        );
        if (active && order) {
          setCloudTrackedOrder(order);
        }
      } catch {
        // Ignore transient polling failures
      }
    };

    void loadGuestOrder();
    const interval = window.setInterval(() => {
      void loadGuestOrder();
    }, 6000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [trackedTokenRef]);

  // Keep browser URL query synchronized so direct page refresh works cleanly
  const syncUrl = useCallback(
    (ws: AppWorkspace, slug: string, tableNum: string, qrMode: boolean) => {
      const params = new URLSearchParams();
      params.set('view', ws);
      if (slug && slug !== 'new-restaurant') params.set('r', slug);
      if (ws === 'customer' && tableNum) {
        params.set('table', tableNum);
      }
      if (ws === 'customer' && qrMode) {
        params.set('mode', 'qr');
      }
      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState({}, '', nextUrl);
    },
    []
  );

  const setIsQrMode = useCallback(
    (qr: boolean) => {
      setIsQrModeState(qr);
      syncUrl(qr ? 'customer' : workspace, activeRestaurant.slug, activeTableNumber, qr);
    },
    [workspace, activeRestaurant.slug, activeTableNumber, syncUrl]
  );

  const setWorkspace = useCallback(
    (ws: AppWorkspace) => {
      const nextQr = ws === 'customer' ? isQrMode : false;
      if (ws !== 'customer' && isQrMode) setIsQrModeState(false);
      setWorkspaceState(ws);
      syncUrl(ws, activeRestaurant.slug, activeTableNumber, nextQr);
    },
    [activeRestaurant.slug, activeTableNumber, isQrMode, syncUrl]
  );

  const openQrPreviewForTable = useCallback(
    (tableNum: string) => {
      setActiveTableNumber(tableNum);
      setIsQrModeState(true);
      setWorkspaceState('customer');
      syncUrl('customer', activeRestaurant.slug, tableNum, true);
    },
    [activeRestaurant.slug, syncUrl]
  );

  const setActiveRestaurantById = useCallback(
    (id: string) => {
      const found = state.restaurants.find((r) => r.id === id);
      if (!found) return;
      setActiveRestaurantId(id);
      setCart([]);
      setLastTrackedOrderId(null);
      setCloudTrackedOrder(null);
      const firstTable = state.tables.find((t) => t.restaurantId === id);
      const nextTable = firstTable ? firstTable.tableNumber : '1';
      setActiveTableNumber(nextTable);
      syncUrl(workspace, found.slug, nextTable, isQrMode);
      if (isSupabaseConfigured) {
        void refreshCloudState({ preferredSlug: found.slug, silent: true });
      }
    },
    [state.restaurants, state.tables, workspace, isQrMode, syncUrl, refreshCloudState]
  );

  const handleSetTableNumber = useCallback(
    (num: string) => {
      setActiveTableNumber(num);
      syncUrl(workspace, activeRestaurant.slug, num, isQrMode);
    },
    [workspace, activeRestaurant.slug, isQrMode, syncUrl]
  );

  // Tenant-scoped slices
  const tenantCategories = useMemo(
    () => getTenantCategories(state, activeRestaurant.id),
    [state, activeRestaurant.id]
  );
  const tenantMenuItems = useMemo(
    () => getTenantMenuItems(state, activeRestaurant.id),
    [state, activeRestaurant.id]
  );
  const tenantTables = useMemo(
    () => getTenantTables(state, activeRestaurant.id),
    [state, activeRestaurant.id]
  );
  const tenantStaff = useMemo(
    () => getTenantStaff(state, activeRestaurant.id),
    [state, activeRestaurant.id]
  );
  const tenantOrders = useMemo(
    () => getTenantOrders(state, activeRestaurant.id),
    [state, activeRestaurant.id]
  );

  const trackedOrder = useMemo(() => {
    if (lastTrackedOrderId) {
      const fromTenant = tenantOrders.find((o) => o.id === lastTrackedOrderId);
      if (fromTenant) return fromTenant;
    }
    if (cloudTrackedOrder && cloudTrackedOrder.restaurantId === activeRestaurant.id) {
      return cloudTrackedOrder;
    }
    return null;
  }, [tenantOrders, lastTrackedOrderId, cloudTrackedOrder, activeRestaurant.id]);

  const fetchOrderStatusByToken = useCallback(
    async (
      rawToken: string,
      orderIdHint?: string | null
    ): Promise<{ ok: true; order: Order } | { ok: false; error: string }> => {
      const parsed = parseOrderTokenInput(rawToken);
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }

      const effectiveOrderId = parsed.value.orderId || orderIdHint || null;

      if (isSupabaseConfigured) {
        try {
          let fetched: Order | null = null;
          if (effectiveOrderId) {
            fetched = await fetchTrackedOrderByToken(effectiveOrderId, parsed.value.token);
          } else {
            fetched = await fetchTrackedOrderByUniqueToken(parsed.value.token);
          }

          if (!fetched) {
            return {
              ok: false,
              error: 'No active order was found for that token. Please double-check your receipt.',
            };
          }

          const tokenRef: TrackedTokenRef = {
            orderId: fetched.id,
            trackingToken: parsed.value.token,
            restaurantId: fetched.restaurantId,
          };
          setTrackedTokenRef(tokenRef);
          setCloudTrackedOrder(fetched);
          setLastTrackedOrderId(fetched.id);
          try {
            window.sessionStorage.setItem(TRACKED_ORDER_KEY, JSON.stringify(tokenRef));
          } catch {
            // Ignore sessionStorage errors
          }
          return { ok: true, order: fetched };
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : 'Could not reach the database to fetch order status.';
          return { ok: false, error: message };
        }
      }

      // Local / Demo Mode lookup using exact unique token matching
      const matched = findLocalOrderByToken(stateRef.current.orders, {
        ...parsed.value,
        orderId: effectiveOrderId,
      });

      if (!matched) {
        return {
          ok: false,
          error: 'No active order was found for that token. Please double-check your receipt.',
        };
      }

      const tokenRef: TrackedTokenRef = {
        orderId: matched.id,
        trackingToken: matched.trackingToken || parsed.value.token,
        restaurantId: matched.restaurantId,
      };
      setTrackedTokenRef(tokenRef);
      setLastTrackedOrderId(matched.id);
      try {
        window.sessionStorage.setItem(TRACKED_ORDER_KEY, JSON.stringify(tokenRef));
      } catch {
        // Ignore sessionStorage errors
      }
      return { ok: true, order: matched };
    },
    []
  );

  // Keep cart item prices synchronized automatically if owner edits menu prices live!
  useEffect(() => {
    setCart((prev) => {
      if (prev.length === 0) return prev;
      let changed = false;
      const updated = prev
        .map((line) => {
          const liveDish = tenantMenuItems.find((m) => m.id === line.menuItemId);
          if (!liveDish) return line;
          if (liveDish.price !== line.basePrice || liveDish.name !== line.itemName) {
            changed = true;
            return { ...line, basePrice: liveDish.price, itemName: liveDish.name };
          }
          return line;
        })
        .filter((line) => {
          const liveDish = tenantMenuItems.find((m) => m.id === line.menuItemId);
          return liveDish ? liveDish.isAvailable : true;
        });
      return changed || updated.length !== prev.length ? updated : prev;
    });
  }, [tenantMenuItems]);

  // Cart operations
  const addToCart = useCallback(
    (
      item: MenuItem,
      quantity: number,
      variant: ItemVariant | null,
      addons: ItemAddon[],
      specialInstructions: string
    ) => {
      if (!item.isAvailable) {
        notify(`${item.name} is currently unavailable.`, 'error');
        return;
      }
      const addonKey = addons
        .map((a) => a.id)
        .sort()
        .join(',');
      const noteKey = specialInstructions.trim().toLowerCase();
      const cartLineId = `${item.id}::${variant?.id || 'std'}::${addonKey}::${noteKey}`;

      setCart((prev) => {
        const existing = prev.find((c) => c.cartLineId === cartLineId);
        if (existing) {
          return prev.map((c) =>
            c.cartLineId === cartLineId ? { ...c, quantity: c.quantity + quantity } : c
          );
        }
        return [
          ...prev,
          {
            cartLineId,
            menuItemId: item.id,
            itemName: item.name,
            basePrice: item.price,
            quantity,
            variant,
            addons,
            specialInstructions: specialInstructions.trim(),
            isVeg: item.isVeg,
          },
        ];
      });
      notify(`Added ${quantity} × ${item.name} to cart`, 'success');
    },
    [notify]
  );

  const updateCartQuantity = useCallback((cartLineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.cartLineId === cartLineId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  }, []);

  const removeFromCart = useCallback((cartLineId: string) => {
    setCart((prev) => prev.filter((c) => c.cartLineId !== cartLineId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const placeOrder = useCallback(
    async (input: PlaceOrderInput): Promise<Order | null> => {
      if (cart.length === 0) {
        notify('Your cart is empty.', 'error');
        return null;
      }
      if (!activeRestaurant.isActive || activeRestaurant.id === 'unconfigured') {
        notify('This restaurant is currently not accepting orders.', 'error');
        return null;
      }
      const customerName = input.customerName.trim();
      if (!customerName) {
        notify('Please enter your name before placing the order.', 'error');
        return null;
      }

      // Real Supabase Cloud path (Server-side priced RPC + secure tracking token)
      if (isSupabaseConfigured) {
        try {
          const result = await placeCloudOrder({
            restaurantId: activeRestaurant.id,
            orderType: input.orderType,
            tableNumber: input.orderType === 'DINE_IN' ? input.tableNumber : null,
            customerName,
            customerPhone: input.customerPhone.trim(),
            paymentMethod: input.paymentMethod,
            notes: input.notes.trim(),
            cart,
          });

          const tokenRef: TrackedTokenRef = {
            orderId: result.orderId,
            trackingToken: result.trackingToken,
            restaurantId: activeRestaurant.id,
          };
          setTrackedTokenRef(tokenRef);
          try {
            window.sessionStorage.setItem(TRACKED_ORDER_KEY, JSON.stringify(tokenRef));
          } catch {
            // Ignore storage errors
          }

          const fullOrder = await fetchTrackedOrderByToken(result.orderId, result.trackingToken);
          if (fullOrder) {
            setCloudTrackedOrder(fullOrder);
          }
          setCart([]);
          setLastTrackedOrderId(result.orderId);
          notify(`Order ${result.orderCode} sent to kitchen!`, 'success');
          void refreshCloudState({ silent: true });
          return fullOrder;
        } catch (err) {
          notify(err instanceof Error ? err.message : 'Failed to place order.', 'error');
          return null;
        }
      }

      // Demo Mode path
      const totals = calculateCartTotals(cart, activeRestaurant.settings);
      const nowIso = new Date().toISOString();
      const seqNum = 1005 + state.orders.length;
      const orderId = `ord-${Date.now()}`;
      const orderCode = `TT-${seqNum}`;
      const trackingToken = generateUniqueOrderToken();

      const matchedTable =
        input.orderType === 'DINE_IN' && input.tableNumber
          ? tenantTables.find((t) => t.tableNumber === input.tableNumber) || null
          : null;

      const newOrder: Order = {
        id: orderId,
        orderCode,
        trackingToken,
        restaurantId: activeRestaurant.id,
        tableId: matchedTable?.id || null,
        tableNumber: input.orderType === 'DINE_IN' ? input.tableNumber : null,
        orderType: input.orderType,
        customerName,
        customerPhone: input.customerPhone.trim(),
        status: 'RECEIVED',
        paymentMethod: input.paymentMethod,
        paymentStatus: 'PENDING',
        subtotal: totals.subtotal,
        taxAmount: totals.taxAmount,
        serviceCharge: totals.serviceCharge,
        totalAmount: totals.grandTotal,
        notes: input.notes.trim(),
        items: cart.map((c, idx) => ({
          id: `oi-${Date.now()}-${idx}`,
          menuItemId: c.menuItemId,
          itemName: c.itemName,
          quantity: c.quantity,
          unitPrice: calculateCartItemUnitPrice(c),
          lineTotal: calculateCartItemLineTotal(c),
          variantName: c.variant?.name || null,
          addons: c.addons.map((a) => ({ name: a.name, price: a.price })),
          specialInstructions: c.specialInstructions,
        })),
        history: [
          {
            id: `hist-${Date.now()}`,
            status: 'RECEIVED',
            changedBy:
              input.orderType === 'DINE_IN' && input.tableNumber
                ? `Table ${input.tableNumber} QR`
                : 'Takeaway QR',
            note: 'Order submitted by customer',
            createdAt: nowIso,
          },
        ],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      commitDemoState((prev) => ({
        ...prev,
        orders: [newOrder, ...prev.orders],
        tables: matchedTable
          ? prev.tables.map((t) =>
              t.id === matchedTable.id ? { ...t, status: 'OCCUPIED' } : t
            )
          : prev.tables,
      }));

      const tokenRef: TrackedTokenRef = {
        orderId,
        trackingToken,
        restaurantId: activeRestaurant.id,
      };
      setTrackedTokenRef(tokenRef);
      try {
        window.sessionStorage.setItem(TRACKED_ORDER_KEY, JSON.stringify(tokenRef));
      } catch {
        // Ignore sessionStorage errors
      }

      setCart([]);
      setLastTrackedOrderId(orderId);
      notify(`Order ${orderCode} sent to kitchen!`, 'success');
      return newOrder;
    },
    [
      cart,
      activeRestaurant,
      state.orders.length,
      tenantTables,
      commitDemoState,
      notify,
      refreshCloudState,
    ]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, nextStatus: OrderStatus, reason?: string) => {
      const target = state.orders.find(
        (o) => o.id === orderId && o.restaurantId === activeRestaurant.id
      );
      if (!target) return;
      if (!canTransitionOrderStatus(target.status, nextStatus)) return;

      const nowIso = new Date().toISOString();
      commitDemoState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId && o.restaurantId === activeRestaurant.id
            ? {
                ...o,
                status: nextStatus,
                rejectionReason: isOrderCancelled(nextStatus)
                  ? reason || 'Cancelled by kitchen'
                  : o.rejectionReason,
                updatedAt: nowIso,
                history: [
                  ...o.history,
                  {
                    id: `hist-${Date.now()}`,
                    status: nextStatus,
                    changedBy: sessionUser.fullName,
                    note: reason,
                    createdAt: nowIso,
                  },
                ],
              }
            : o
        ),
      }));

      if (isSupabaseConfigured) {
        void updateCloudOrderStatus(
          activeRestaurant.id,
          orderId,
          nextStatus,
          sessionUser.fullName,
          reason
        )
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Failed to update order status.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify(`Order ${target.orderCode} marked as ${ORDER_STATUS_LABELS[nextStatus]}`, 'success');
    },
    [state.orders, activeRestaurant.id, sessionUser.fullName, commitDemoState, notify, refreshCloudState]
  );

  const updateOrderPaymentStatus = useCallback(
    (orderId: string, paymentStatus: PaymentStatus) => {
      commitDemoState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId && o.restaurantId === activeRestaurant.id
            ? { ...o, paymentStatus, updatedAt: new Date().toISOString() }
            : o
        ),
      }));

      if (isSupabaseConfigured) {
        void updateCloudOrderPayment(activeRestaurant.id, orderId, paymentStatus)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Payment update failed.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify(`Payment status updated to ${paymentStatus}`, 'success');
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  const updateTableStatus = useCallback(
    (tableId: string, status: TableStatus) => {
      commitDemoState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === tableId && t.restaurantId === activeRestaurant.id ? { ...t, status } : t
        ),
      }));

      if (isSupabaseConfigured) {
        void updateCloudTableStatus(activeRestaurant.id, tableId, status)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Table update failed.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify(`Table status updated to ${status.replace('_', ' ')}`, 'info');
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  // Admin Menu CRUD
  const saveMenuItem = useCallback(
    (input: Omit<MenuItem, 'id' | 'restaurantId'> & { id?: string }) => {
      const safeImg = sanitizeImageUrl(input.imageUrl) || DISH_IMAGES.mains;

      if (isSupabaseConfigured) {
        void saveCloudMenuItem(activeRestaurant.id, { ...input, imageUrl: safeImg })
          .then(() => {
            notify(input.id ? `Updated "${input.name}"` : `Added "${input.name}" to live menu`, 'success');
            return refreshCloudState({ silent: true });
          })
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not save menu item.', 'error');
          });
        return;
      }

      if (input.id) {
        commitDemoState((prev) => ({
          ...prev,
          menuItems: prev.menuItems.map((m) =>
            m.id === input.id && m.restaurantId === activeRestaurant.id
              ? { ...input, id: m.id, restaurantId: activeRestaurant.id, imageUrl: safeImg }
              : m
          ),
        }));
        notify(`Updated "${input.name}"`, 'success');
      } else {
        const newItem: MenuItem = {
          ...input,
          id: `item-${Date.now()}`,
          restaurantId: activeRestaurant.id,
          imageUrl: safeImg,
        };
        commitDemoState((prev) => ({
          ...prev,
          menuItems: [newItem, ...prev.menuItems],
        }));
        notify(`Added "${input.name}" to menu`, 'success');
      }
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  const quickUpdateMenuItemPrice = useCallback(
    (itemId: string, newPrice: number) => {
      const cleanPrice = roundCurrency(Math.max(0, newPrice));
      const target = tenantMenuItems.find((m) => m.id === itemId);
      if (!target || target.price === cleanPrice) return;

      commitDemoState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === itemId && m.restaurantId === activeRestaurant.id
            ? { ...m, price: cleanPrice }
            : m
        ),
      }));

      if (isSupabaseConfigured) {
        void updateCloudMenuItemPrice(activeRestaurant.id, itemId, cleanPrice)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Price update failed.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify(
        `Updated "${target.name}" price to ${activeRestaurant.settings.currencySymbol}${cleanPrice} (live on QR menu)`,
        'success'
      );
    },
    [
      tenantMenuItems,
      activeRestaurant.id,
      activeRestaurant.settings.currencySymbol,
      commitDemoState,
      notify,
      refreshCloudState,
    ]
  );

  const deleteMenuItem = useCallback(
    (itemId: string) => {
      commitDemoState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.filter(
          (m) => !(m.id === itemId && m.restaurantId === activeRestaurant.id)
        ),
      }));

      if (isSupabaseConfigured) {
        void deleteCloudMenuItem(activeRestaurant.id, itemId)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Menu item deleted', 'info');
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  const toggleMenuItemAvailability = useCallback(
    (itemId: string) => {
      const target = tenantMenuItems.find((m) => m.id === itemId);
      if (!target) return;
      const nextAvailable = !target.isAvailable;

      commitDemoState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === itemId && m.restaurantId === activeRestaurant.id
            ? { ...m, isAvailable: nextAvailable }
            : m
        ),
      }));

      if (isSupabaseConfigured) {
        void toggleCloudMenuItemAvailability(activeRestaurant.id, itemId, nextAvailable)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Availability update failed.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify(
        `"${target.name}" marked ${nextAvailable ? 'Available' : 'Unavailable'} on live menu`,
        'info'
      );
    },
    [tenantMenuItems, activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  const addCategory = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;

      if (isSupabaseConfigured) {
        void addCloudCategory(activeRestaurant.id, trimmed, tenantCategories.length + 1)
          .then(() => {
            notify(`Category "${trimmed}" added`, 'success');
            return refreshCloudState({ silent: true });
          })
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not add category.', 'error');
          });
        return;
      }

      const newCat: Category = {
        id: `cat-${Date.now()}`,
        restaurantId: activeRestaurant.id,
        name: trimmed,
        sortOrder: tenantCategories.length + 1,
        isActive: true,
      };
      commitDemoState((prev) => ({
        ...prev,
        categories: [...prev.categories, newCat],
      }));
      notify(`Category "${trimmed}" added`, 'success');
    },
    [activeRestaurant.id, tenantCategories.length, commitDemoState, notify, refreshCloudState]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      const hasItems = tenantMenuItems.some((m) => m.categoryId === categoryId);
      if (hasItems) {
        notify('Move or delete dishes in this category first.', 'error');
        return;
      }
      commitDemoState((prev) => ({
        ...prev,
        categories: prev.categories.filter(
          (c) => !(c.id === categoryId && c.restaurantId === activeRestaurant.id)
        ),
      }));

      if (isSupabaseConfigured) {
        void deleteCloudCategory(activeRestaurant.id, categoryId)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not delete category.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Category deleted', 'info');
    },
    [activeRestaurant.id, tenantMenuItems, commitDemoState, notify, refreshCloudState]
  );

  // Admin Table CRUD
  const saveTable = useCallback(
    (input: { id?: string; tableNumber: string; label: string; seats: number }) => {
      const cleanNumber = input.tableNumber.trim();
      if (!cleanNumber) return { ok: false, message: 'Table number is required.' };
      const duplicate = tenantTables.find(
        (t) => t.tableNumber.toLowerCase() === cleanNumber.toLowerCase() && t.id !== input.id
      );
      if (duplicate) {
        return { ok: false, message: `Table ${cleanNumber} already exists.` };
      }

      if (isSupabaseConfigured) {
        void saveCloudTable(activeRestaurant.id, {
          id: input.id,
          tableNumber: cleanNumber,
          label: input.label.trim() || 'Main Dining',
          seats: Math.max(1, input.seats),
        })
          .then(() => {
            notify(`Table ${cleanNumber} saved with QR link`, 'success');
            return refreshCloudState({ silent: true });
          })
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not save table.', 'error');
          });
        return { ok: true };
      }

      if (input.id) {
        commitDemoState((prev) => ({
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === input.id && t.restaurantId === activeRestaurant.id
              ? {
                  ...t,
                  tableNumber: cleanNumber,
                  label: input.label.trim() || 'Dining Area',
                  seats: Math.max(1, input.seats),
                }
              : t
          ),
        }));
        notify(`Table ${cleanNumber} updated`, 'success');
      } else {
        const newTable: RestaurantTable = {
          id: `tbl-${Date.now()}`,
          restaurantId: activeRestaurant.id,
          tableNumber: cleanNumber,
          label: input.label.trim() || 'Main Dining',
          seats: Math.max(1, input.seats),
          status: 'AVAILABLE',
          isActive: true,
        };
        commitDemoState((prev) => ({
          ...prev,
          tables: [...prev.tables, newTable],
        }));
        notify(`Table ${cleanNumber} created with QR link`, 'success');
      }
      return { ok: true };
    },
    [activeRestaurant.id, tenantTables, commitDemoState, notify, refreshCloudState]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      commitDemoState((prev) => ({
        ...prev,
        tables: prev.tables.filter(
          (t) => !(t.id === tableId && t.restaurantId === activeRestaurant.id)
        ),
      }));

      if (isSupabaseConfigured) {
        void deleteCloudTable(activeRestaurant.id, tableId)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not delete table.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Table deleted', 'info');
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  // Staff CRUD
  const addStaffMember = useCallback(
    (input: { fullName: string; email: string; phone: string; role: StaffRole }) => {
      const email = input.email.trim().toLowerCase();
      if (!input.fullName.trim() || !email.includes('@')) {
        return { ok: false, message: 'Valid name and email are required.' };
      }
      if (tenantStaff.some((s) => s.email.toLowerCase() === email)) {
        return { ok: false, message: 'A staff member with this email already exists.' };
      }

      if (isSupabaseConfigured) {
        void addCloudStaff(activeRestaurant.id, {
          fullName: input.fullName.trim(),
          email,
          phone: input.phone.trim(),
          role: input.role,
        })
          .then(() => {
            notify(`${input.fullName.trim()} added as ${input.role}`, 'success');
            return refreshCloudState({ silent: true });
          })
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not add staff.', 'error');
          });
        return { ok: true };
      }

      const member: StaffMember = {
        id: `stf-${Date.now()}`,
        restaurantId: activeRestaurant.id,
        fullName: input.fullName.trim(),
        email,
        phone: input.phone.trim(),
        role: input.role,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      commitDemoState((prev) => ({
        ...prev,
        staff: [member, ...prev.staff],
      }));
      notify(`${member.fullName} added as ${member.role}`, 'success');
      return { ok: true };
    },
    [activeRestaurant.id, tenantStaff, commitDemoState, notify, refreshCloudState]
  );

  const toggleStaffActive = useCallback(
    (staffId: string) => {
      const target = tenantStaff.find((s) => s.id === staffId);
      if (!target) return;
      const nextActive = !target.isActive;

      commitDemoState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId && s.restaurantId === activeRestaurant.id
            ? { ...s, isActive: nextActive }
            : s
        ),
      }));

      if (isSupabaseConfigured) {
        void toggleCloudStaffActive(activeRestaurant.id, staffId, nextActive)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not update staff.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Staff access updated', 'info');
    },
    [tenantStaff, activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  const updateStaffRole = useCallback(
    (staffId: string, role: StaffRole) => {
      commitDemoState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId && s.restaurantId === activeRestaurant.id ? { ...s, role } : s
        ),
      }));

      if (isSupabaseConfigured) {
        void updateCloudStaffRole(activeRestaurant.id, staffId, role)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not change staff role.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify(`Staff role changed to ${role}`, 'success');
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  // Profile & Settings
  const updateRestaurantProfile = useCallback(
    (
      patch: Partial<
        Pick<Restaurant, 'name' | 'tagline' | 'logoUrl' | 'address' | 'city' | 'phone' | 'email'>
      >
    ) => {
      const cleanPatch = {
        ...patch,
        ...(patch.logoUrl !== undefined
          ? { logoUrl: patch.logoUrl ? sanitizeImageUrl(patch.logoUrl) : undefined }
          : {}),
      };

      commitDemoState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === activeRestaurant.id ? { ...r, ...cleanPatch } : r
        ),
      }));

      if (isSupabaseConfigured) {
        void updateCloudRestaurantProfile(activeRestaurant.id, cleanPatch)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not save profile.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Restaurant profile & branding saved', 'success');
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  const updateRestaurantSettings = useCallback(
    (patch: Partial<RestaurantSettings>) => {
      commitDemoState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === activeRestaurant.id
            ? { ...r, settings: { ...r.settings, ...patch } }
            : r
        ),
      }));

      if (isSupabaseConfigured) {
        void updateCloudRestaurantSettings(activeRestaurant.id, patch)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not save settings.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Tax & operational settings saved', 'success');
    },
    [activeRestaurant.id, commitDemoState, notify, refreshCloudState]
  );

  // Super Admin
  const toggleRestaurantActive = useCallback(
    (restaurantId: string) => {
      const target = state.restaurants.find((r) => r.id === restaurantId);
      if (!target) return;
      const nextActive = !target.isActive;

      commitDemoState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === restaurantId ? { ...r, isActive: nextActive } : r
        ),
      }));

      if (isSupabaseConfigured) {
        void toggleCloudRestaurantActive(restaurantId, nextActive)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not update tenant status.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Restaurant account status updated', 'info');
    },
    [state.restaurants, commitDemoState, notify, refreshCloudState]
  );

  const updateRestaurantPlan = useCallback(
    (restaurantId: string, planCode: string) => {
      const matchedPlan = state.plans.find((p) => p.code === planCode);
      commitDemoState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === restaurantId ? { ...r, planCode } : r
        ),
      }));

      if (isSupabaseConfigured && matchedPlan) {
        void updateCloudRestaurantPlan(restaurantId, matchedPlan.id)
          .then(() => refreshCloudState({ silent: true }))
          .catch((err: unknown) => {
            notify(err instanceof Error ? err.message : 'Could not update plan.', 'error');
            void refreshCloudState({ silent: true });
          });
      }

      notify('Subscription tier updated', 'success');
    },
    [state.plans, commitDemoState, notify, refreshCloudState]
  );

  const resetDemoData = useCallback(() => {
    if (isSupabaseConfigured) {
      notify('Reset Demo Data is disabled when connected to Supabase Cloud.', 'info');
      return;
    }
    const fresh = createSeedState();
    window.localStorage.removeItem(STORAGE_KEY);
    setState(fresh);
    setActiveRestaurantId(fresh.restaurants[0].id);
    setCart([]);
    setLastTrackedOrderId(null);
    notify('Sample demo data restored', 'info');
  }, [notify]);

  // Auth & Multi-Tenant Onboarding
  const switchDemoRole = useCallback(
    (role: SessionUser['role'], restaurantId?: string) => {
      if (isSupabaseConfigured) {
        notify('Role presets are only available in Demo Mode. Please sign in with your account.', 'info');
        return;
      }
      const targetRest =
        state.restaurants.find((r) => r.id === (restaurantId || activeRestaurant.id)) ||
        activeRestaurant;
      if (restaurantId && restaurantId !== activeRestaurant.id) {
        setActiveRestaurantById(restaurantId);
      }

      const roleNames: Record<SessionUser['role'], string> = {
        super_admin: 'Platform Super Admin',
        owner: targetRest.ownerName,
        manager: 'Floor Manager',
        kitchen: 'Head Kitchen Chef',
        waiter: 'Floor Waiter',
        customer: 'Dining Guest',
      };

      setSessionUser({
        id: `demo-${role}`,
        fullName: roleNames[role],
        email: role === 'super_admin' ? 'superadmin@tabletap.demo' : targetRest.email,
        role,
        restaurantId: role === 'super_admin' ? null : targetRest.id,
        isCloudSession: false,
      });

      const nextWs = getDefaultWorkspaceForRole(role);
      setIsQrModeState(false);
      setWorkspaceState(nextWs);
      syncUrl(nextWs, targetRest.slug, activeTableNumber, false);
      notify(`Switched active workspace to ${roleNames[role]}`, 'info');
    },
    [state.restaurants, activeRestaurant, activeTableNumber, setActiveRestaurantById, syncUrl, notify]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        return { ok: false, message: 'Email and password are required.' };
      }

      const client = getSupabaseClient();
      if (client) {
        const { error } = await client.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) return { ok: false, message: error.message };

        const resolved = await resolveCloudSession();
        if (!resolved) {
          return { ok: false, message: 'Signed in, but could not hydrate user profile.' };
        }
        await refreshCloudState({ userOverride: resolved });
        setIsQrModeState(false);
        const targetWs = getDefaultWorkspaceForRole(resolved.role);
        setWorkspaceState(targetWs);
        notify(`Signed in as ${resolved.fullName} (${resolved.role})`, 'success');
        return { ok: true, message: 'Signed in successfully.' };
      }

      // Demo Mode lookup across staff accounts
      const matchedStaff = state.staff.find(
        (s) => s.email.toLowerCase() === cleanEmail && s.isActive
      );
      if (matchedStaff) {
        setActiveRestaurantById(matchedStaff.restaurantId);
        setSessionUser({
          id: matchedStaff.id,
          fullName: matchedStaff.fullName,
          email: matchedStaff.email,
          role: matchedStaff.role,
          restaurantId: matchedStaff.restaurantId,
          isCloudSession: false,
        });
        const nextWs = getDefaultWorkspaceForRole(matchedStaff.role);
        setIsQrModeState(false);
        setWorkspaceState(nextWs);
        notify(`Welcome back, ${matchedStaff.fullName} (Demo Mode)`, 'success');
        return { ok: true, message: 'Signed in (Demo Mode).' };
      }

      if (cleanEmail === 'superadmin@tabletap.demo') {
        switchDemoRole('super_admin');
        return { ok: true, message: 'Signed in as Super Admin (Demo Mode).' };
      }

      return {
        ok: false,
        message: 'Account not found in Demo Mode. Use a quick role preset below or register a new restaurant.',
      };
    },
    [state.staff, setActiveRestaurantById, switchDemoRole, notify, refreshCloudState]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      return { ok: false, message: 'Please enter a valid email address.' };
    }
    const client = getSupabaseClient();
    if (client) {
      const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${window.location.origin}/?view=auth`,
      });
      if (error) return { ok: false, message: error.message };
      return { ok: true, message: 'Password reset link sent via Supabase Auth.' };
    }
    return {
      ok: true,
      message: `Demo Mode: Password reset flow verified for ${cleanEmail}. Connect Supabase to send live reset emails.`,
    };
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) {
      await client.auth.signOut();
    }
    const guestUser: SessionUser = {
      id: 'guest',
      fullName: 'Dining Guest',
      email: '',
      role: 'customer',
      restaurantId: null,
      isCloudSession: false,
    };
    setSessionUser(guestUser);
    setIsQrModeState(false);
    setWorkspaceState('auth');
    syncUrl('auth', activeRestaurant.slug, activeTableNumber, false);
    if (isSupabaseConfigured) {
      void refreshCloudState({ userOverride: guestUser, silent: true });
    }
    notify('Signed out', 'info');
  }, [activeRestaurant.slug, activeTableNumber, syncUrl, refreshCloudState, notify]);

  const registerRestaurant = useCallback(
    async (input: RegisterRestaurantInput) => {
      if (
        !input.ownerName.trim() ||
        !input.email.trim().includes('@') ||
        input.password.length < 6 ||
        !input.restaurantName.trim() ||
        !input.city.trim()
      ) {
        return {
          ok: false,
          message: 'Please fill owner name, valid email, password (6+ chars), restaurant name, and city.',
        };
      }

      const baseSlug = slugifyRestaurantName(input.restaurantName);
      const uniqueSlug = state.restaurants.some((r) => r.slug === baseSlug)
        ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`
        : baseSlug;

      // Real Supabase Cloud onboarding via Auth + SECURITY DEFINER RPC
      const client = getSupabaseClient();
      if (client) {
        const { data: signUpData, error: signUpErr } = await client.auth.signUp({
          email: input.email.trim(),
          password: input.password,
          options: { data: { full_name: input.ownerName.trim() } },
        });
        if (signUpErr) return { ok: false, message: signUpErr.message };

        if (!signUpData.session) {
          return {
            ok: true,
            message:
              'Account created! Please confirm your email address, then sign in to finish creating your restaurant workspace.',
          };
        }

        try {
          await createCloudRestaurantWorkspace({
            ownerName: input.ownerName.trim(),
            restaurantName: input.restaurantName.trim(),
            slug: uniqueSlug,
            city: input.city.trim(),
            address: input.address.trim(),
            phone: input.phone.trim(),
          });
          await refreshCloudState({ preferredSlug: uniqueSlug });
          setIsQrModeState(false);
          setAdminTab('overview');
          setWorkspaceState('admin');
          syncUrl('admin', uniqueSlug, '1', false);
          notify(`Cloud workspace created for ${input.restaurantName.trim()}!`, 'success');
          return { ok: true, message: 'Restaurant workspace created in Supabase.' };
        } catch (err) {
          return {
            ok: false,
            message: err instanceof Error ? err.message : 'Workspace creation failed.',
          };
        }
      }

      // Demo Mode registration
      const newId = `rest-${Date.now()}`;
      const nowIso = new Date().toISOString();

      const newRestaurant: Restaurant = {
        id: newId,
        slug: uniqueSlug,
        name: input.restaurantName.trim(),
        tagline: `Freshly prepared dining in ${input.city.trim()}`,
        address: input.address.trim() || 'Main Market Road',
        city: input.city.trim(),
        phone: input.phone.trim() || '+91 90000 00000',
        email: input.email.trim().toLowerCase(),
        ownerName: input.ownerName.trim(),
        planCode: 'starter_free',
        isActive: true,
        createdAt: nowIso,
        settings: {
          restaurantId: newId,
          currencySymbol: '₹',
          gstPercent: 5,
          serviceChargePercent: 0,
          acceptDineIn: true,
          acceptTakeaway: true,
          cashPaymentEnabled: true,
          upiConfigured: false,
          gatewayConfigured: false,
          whatsappConfigured: false,
        },
      };

      const defaultCategoryNames = [
        'Starters',
        'Main Course',
        'Indian Breads',
        'Rice and Biryani',
        'Beverages',
        'Desserts',
      ];
      const newCategories: Category[] = defaultCategoryNames.map((name, index) => ({
        id: `cat-${newId}-${index + 1}`,
        restaurantId: newId,
        name,
        sortOrder: index + 1,
        isActive: true,
      }));

      const starterDishes: MenuItem[] = [
        {
          id: `item-${newId}-1`,
          restaurantId: newId,
          categoryId: newCategories[0].id,
          name: 'House Paneer Tikka',
          description: 'Editable sample starter dish — update description, price and photo from Menu Management.',
          price: 220,
          imageUrl: DISH_IMAGES.starters,
          isVeg: true,
          isAvailable: true,
          prepTimeMins: 14,
          variants: [{ id: `v-${newId}-1`, name: 'Regular', priceDelta: 0, isDefault: true }],
          addons: [{ id: `a-${newId}-1`, name: 'Mint Chutney', price: 20 }],
        },
        {
          id: `item-${newId}-2`,
          restaurantId: newId,
          categoryId: newCategories[1].id,
          name: 'Signature Masala Curry',
          description: 'Editable sample main course — customize prices, variants and add-ons anytime.',
          price: 260,
          imageUrl: DISH_IMAGES.mains,
          isVeg: true,
          isAvailable: true,
          prepTimeMins: 16,
          variants: [{ id: `v-${newId}-2`, name: 'Regular', priceDelta: 0, isDefault: true }],
          addons: [],
        },
      ];

      const starterTables: RestaurantTable[] = ['1', '2', '3', '4'].map((num) => ({
        id: `tbl-${newId}-${num}`,
        restaurantId: newId,
        tableNumber: num,
        label: 'Main Hall',
        seats: 4,
        status: 'AVAILABLE',
        isActive: true,
      }));

      const ownerStaff: StaffMember = {
        id: `stf-${newId}-owner`,
        restaurantId: newId,
        fullName: input.ownerName.trim(),
        email: input.email.trim().toLowerCase(),
        phone: input.phone.trim(),
        role: 'owner',
        isActive: true,
        createdAt: nowIso,
      };

      commitDemoState((prev) => ({
        ...prev,
        restaurants: [newRestaurant, ...prev.restaurants],
        categories: [...prev.categories, ...newCategories],
        menuItems: [...prev.menuItems, ...starterDishes],
        tables: [...prev.tables, ...starterTables],
        staff: [ownerStaff, ...prev.staff],
      }));

      setActiveRestaurantId(newId);
      setActiveTableNumber('1');
      setCart([]);
      setSessionUser({
        id: ownerStaff.id,
        fullName: ownerStaff.fullName,
        email: ownerStaff.email,
        role: 'owner',
        restaurantId: newId,
        isCloudSession: false,
      });
      setIsQrModeState(false);
      setAdminTab('overview');
      setWorkspaceState('admin');
      syncUrl('admin', uniqueSlug, '1', false);
      notify(`Workspace created for ${newRestaurant.name}!`, 'success');
      return { ok: true, message: 'Restaurant workspace created.' };
    },
    [state.restaurants, commitDemoState, syncUrl, notify, refreshCloudState]
  );

  const value: TableTapContextValue = {
    state,
    isCloudConnected: isSupabaseConfigured,
    loadingCloud,
    cloudError,
    hasAnyRestaurants,
    isQrMode,
    setIsQrMode,
    openQrPreviewForTable,
    workspace,
    setWorkspace,
    adminTab,
    setAdminTab,
    activeRestaurant,
    setActiveRestaurantById,
    activeTableNumber,
    setActiveTableNumber: handleSetTableNumber,
    sessionUser,
    switchDemoRole,
    signInWithEmail,
    requestPasswordReset,
    signOut,
    registerRestaurant,
    tenantCategories,
    tenantMenuItems,
    tenantTables,
    tenantStaff,
    tenantOrders,
    cart,
    addToCart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    lastTrackedOrderId,
    setLastTrackedOrderId,
    trackedOrder,
    initialTrackToken: initialRoute.trackToken,
    fetchOrderStatusByToken,
    placeOrder,
    updateOrderStatus,
    updateOrderPaymentStatus,
    updateTableStatus,
    saveMenuItem,
    quickUpdateMenuItemPrice,
    deleteMenuItem,
    toggleMenuItemAvailability,
    addCategory,
    deleteCategory,
    saveTable,
    deleteTable,
    addStaffMember,
    toggleStaffActive,
    updateStaffRole,
    updateRestaurantProfile,
    updateRestaurantSettings,
    toggleRestaurantActive,
    updateRestaurantPlan,
    resetDemoData,
    toasts,
    notify,
    dismissToast,
  };

  return <TableTapContext.Provider value={value}>{children}</TableTapContext.Provider>;
};

export function useTableTap(): TableTapContextValue {
  const ctx = useContext(TableTapContext);
  if (!ctx) {
    throw new Error('useTableTap must be used inside TableTapProvider');
  }
  return ctx;
}
