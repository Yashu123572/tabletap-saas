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
  canTransitionOrderStatus,
  ORDER_STATUS_LABELS,
  roundCurrency,
} from '../utils/orderMath';
import {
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
import { parseOrderTokenInput } from '../utils/orderTracking';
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

const TRACKED_ORDER_KEY = 'tabletap_guest_tracked_order_v1';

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
  retryCloudConnection: () => Promise<void>;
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
  }) => Promise<{ ok: boolean; message?: string }>;
  deleteTable: (tableId: string) => void;

  // Admin Staff CRUD
  addStaffMember: (input: {
    fullName: string;
    email: string;
    phone: string;
    role: StaffRole;
  }) => Promise<{ ok: boolean; message?: string }>;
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

  // Notifications
  toasts: ToastNotice[];
  notify: (message: string, tone?: ToastNotice['tone']) => void;
  dismissToast: (id: string) => void;
}

const TableTapContext = createContext<TableTapContextValue | null>(null);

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

  const [state, setState] = useState<TableTapState>(EMPTY_CLOUD_STATE);
  const [loadingCloud, setLoadingCloud] = useState<boolean>(isSupabaseConfigured);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [isQrMode, setIsQrModeState] = useState<boolean>(initialRoute.isQrMode);
  const [workspace, setWorkspaceState] = useState<AppWorkspace>(
    initialRoute.isQrMode ? 'customer' : initialRoute.workspace
  );
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [activeRestaurantId, setActiveRestaurantId] = useState<string>('');
  const [activeTableNumber, setActiveTableNumber] = useState<string>(
    initialRoute.tableNumber || '1'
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

  const [sessionUser, setSessionUser] = useState<SessionUser>({
    id: 'guest',
    fullName: 'Dining Guest',
    email: '',
    role: 'customer',
    restaurantId: null,
    isCloudSession: false,
  });

  const sessionRef = useRef<SessionUser>(sessionUser);
  sessionRef.current = sessionUser;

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

  const retryCloudConnection = useCallback(async () => {
    await refreshCloudState({ preferredSlug: initialRoute.restaurantSlug });
  }, [initialRoute.restaurantSlug, refreshCloudState]);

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

      if (!isSupabaseConfigured) {
        return {
          ok: false,
          error: 'Supabase backend is not configured. Order tracking requires a live database connection.',
        };
      }

      const effectiveOrderId = parsed.value.orderId || orderIdHint || null;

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
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured. Orders cannot be placed offline.', 'error');
        return null;
      }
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
          // Ignore sessionStorage errors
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
    },
    [cart, activeRestaurant, notify, refreshCloudState]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, nextStatus: OrderStatus, reason?: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const target = state.orders.find(
        (o) => o.id === orderId && o.restaurantId === activeRestaurant.id
      );
      if (!target) return;
      if (!canTransitionOrderStatus(target.status, nextStatus)) return;

      void updateCloudOrderStatus(
        activeRestaurant.id,
        orderId,
        nextStatus,
        sessionUser.fullName,
        reason
      )
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(`Order ${target.orderCode} marked as ${ORDER_STATUS_LABELS[nextStatus]}`, 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Failed to update order status.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [state.orders, activeRestaurant.id, sessionUser.fullName, notify, refreshCloudState]
  );

  const updateOrderPaymentStatus = useCallback(
    (orderId: string, paymentStatus: PaymentStatus) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      void updateCloudOrderPayment(activeRestaurant.id, orderId, paymentStatus)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(`Payment status updated to ${paymentStatus}`, 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Payment update failed.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  const updateTableStatus = useCallback(
    (tableId: string, status: TableStatus) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      void updateCloudTableStatus(activeRestaurant.id, tableId, status)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(`Table status updated to ${status.replace('_', ' ')}`, 'info');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Table update failed.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  // Admin Menu CRUD
  const saveMenuItem = useCallback(
    (input: Omit<MenuItem, 'id' | 'restaurantId'> & { id?: string }) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const safeImg = sanitizeImageUrl(input.imageUrl) || DISH_IMAGES.mains;

      void saveCloudMenuItem(activeRestaurant.id, { ...input, imageUrl: safeImg })
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(input.id ? `Updated "${input.name}"` : `Added "${input.name}" to live menu`, 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not save menu item.', 'error');
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  const quickUpdateMenuItemPrice = useCallback(
    (itemId: string, newPrice: number) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const cleanPrice = roundCurrency(Math.max(0, newPrice));
      const target = tenantMenuItems.find((m) => m.id === itemId);
      if (!target || target.price === cleanPrice) return;

      void updateCloudMenuItemPrice(activeRestaurant.id, itemId, cleanPrice)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(
            `Updated "${target.name}" price to ${activeRestaurant.settings.currencySymbol}${cleanPrice} (live on QR menu)`,
            'success'
          );
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Price update failed.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [
      tenantMenuItems,
      activeRestaurant.id,
      activeRestaurant.settings.currencySymbol,
      notify,
      refreshCloudState,
    ]
  );

  const deleteMenuItem = useCallback(
    (itemId: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      void deleteCloudMenuItem(activeRestaurant.id, itemId)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Menu item deleted', 'info');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  const toggleMenuItemAvailability = useCallback(
    (itemId: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const target = tenantMenuItems.find((m) => m.id === itemId);
      if (!target) return;
      const nextAvailable = !target.isAvailable;

      void toggleCloudMenuItemAvailability(activeRestaurant.id, itemId, nextAvailable)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(
            `"${target.name}" marked ${nextAvailable ? 'Available' : 'Unavailable'} on live menu`,
            'info'
          );
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Availability update failed.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [tenantMenuItems, activeRestaurant.id, notify, refreshCloudState]
  );

  const addCategory = useCallback(
    (name: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const trimmed = name.trim();
      if (!trimmed) return;

      void addCloudCategory(activeRestaurant.id, trimmed, tenantCategories.length + 1)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(`Category "${trimmed}" added`, 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not add category.', 'error');
        });
    },
    [activeRestaurant.id, tenantCategories.length, notify, refreshCloudState]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const hasItems = tenantMenuItems.some((m) => m.categoryId === categoryId);
      if (hasItems) {
        notify('Move or delete dishes in this category first.', 'error');
        return;
      }

      void deleteCloudCategory(activeRestaurant.id, categoryId)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Category deleted', 'info');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not delete category.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, tenantMenuItems, notify, refreshCloudState]
  );

  // Admin Table CRUD
  const saveTable = useCallback(
    async (input: { id?: string; tableNumber: string; label: string; seats: number }) => {
      if (!isSupabaseConfigured) {
        return { ok: false, message: 'Supabase backend is not configured.' };
      }
      const cleanNumber = input.tableNumber.trim();
      if (!cleanNumber) return { ok: false, message: 'Table number is required.' };
      const duplicate = tenantTables.find(
        (t) => t.tableNumber.toLowerCase() === cleanNumber.toLowerCase() && t.id !== input.id
      );
      if (duplicate) {
        return { ok: false, message: `Table ${cleanNumber} already exists.` };
      }

      try {
        await saveCloudTable(activeRestaurant.id, {
          id: input.id,
          tableNumber: cleanNumber,
          label: input.label.trim() || 'Main Dining',
          seats: Math.max(1, input.seats),
        });
        await refreshCloudState({ silent: true });
        notify(`Table ${cleanNumber} saved with QR link`, 'success');
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not save table.';
        notify(message, 'error');
        return { ok: false, message };
      }
    },
    [activeRestaurant.id, tenantTables, notify, refreshCloudState]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      void deleteCloudTable(activeRestaurant.id, tableId)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Table deleted', 'info');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not delete table.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  // Staff CRUD
  const addStaffMember = useCallback(
    async (input: { fullName: string; email: string; phone: string; role: StaffRole }) => {
      if (!isSupabaseConfigured) {
        return { ok: false, message: 'Supabase backend is not configured.' };
      }
      const email = input.email.trim().toLowerCase();
      if (!input.fullName.trim() || !email.includes('@')) {
        return { ok: false, message: 'Valid name and email are required.' };
      }
      if (tenantStaff.some((s) => s.email.toLowerCase() === email)) {
        return { ok: false, message: 'A staff member with this email already exists.' };
      }

      try {
        await addCloudStaff(activeRestaurant.id, {
          fullName: input.fullName.trim(),
          email,
          phone: input.phone.trim(),
          role: input.role,
        });
        await refreshCloudState({ silent: true });
        notify(`${input.fullName.trim()} added as ${input.role}`, 'success');
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Could not add staff.';
        notify(message, 'error');
        return { ok: false, message };
      }
    },
    [activeRestaurant.id, tenantStaff, notify, refreshCloudState]
  );

  const toggleStaffActive = useCallback(
    (staffId: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const target = tenantStaff.find((s) => s.id === staffId);
      if (!target) return;
      const nextActive = !target.isActive;

      void toggleCloudStaffActive(activeRestaurant.id, staffId, nextActive)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Staff access updated', 'info');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not update staff.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [tenantStaff, activeRestaurant.id, notify, refreshCloudState]
  );

  const updateStaffRole = useCallback(
    (staffId: string, role: StaffRole) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      void updateCloudStaffRole(activeRestaurant.id, staffId, role)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify(`Staff role changed to ${role}`, 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not change staff role.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  // Profile & Settings
  const updateRestaurantProfile = useCallback(
    (
      patch: Partial<
        Pick<Restaurant, 'name' | 'tagline' | 'logoUrl' | 'address' | 'city' | 'phone' | 'email'>
      >
    ) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const cleanPatch = {
        ...patch,
        ...(patch.logoUrl !== undefined
          ? { logoUrl: patch.logoUrl ? sanitizeImageUrl(patch.logoUrl) : undefined }
          : {}),
      };

      void updateCloudRestaurantProfile(activeRestaurant.id, cleanPatch)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Restaurant profile & branding saved', 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not save profile.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  const updateRestaurantSettings = useCallback(
    (patch: Partial<RestaurantSettings>) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      void updateCloudRestaurantSettings(activeRestaurant.id, patch)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Tax & operational settings saved', 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not save settings.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [activeRestaurant.id, notify, refreshCloudState]
  );

  // Super Admin
  const toggleRestaurantActive = useCallback(
    (restaurantId: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const target = state.restaurants.find((r) => r.id === restaurantId);
      if (!target) return;
      const nextActive = !target.isActive;

      void toggleCloudRestaurantActive(restaurantId, nextActive)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Restaurant account status updated', 'info');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not update tenant status.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [state.restaurants, notify, refreshCloudState]
  );

  const updateRestaurantPlan = useCallback(
    (restaurantId: string, planCode: string) => {
      if (!isSupabaseConfigured) {
        notify('Supabase backend is not configured.', 'error');
        return;
      }
      const matchedPlan = state.plans.find((p) => p.code === planCode);
      if (!matchedPlan) {
        notify('Selected subscription plan was not found.', 'error');
        return;
      }

      void updateCloudRestaurantPlan(restaurantId, matchedPlan.id)
        .then(async () => {
          await refreshCloudState({ silent: true });
          notify('Subscription tier updated', 'success');
        })
        .catch((err: unknown) => {
          notify(err instanceof Error ? err.message : 'Could not update plan.', 'error');
          void refreshCloudState({ silent: true });
        });
    },
    [state.plans, notify, refreshCloudState]
  );

  // Auth & Multi-Tenant Onboarding (Supabase Auth Only)
  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        return { ok: false, message: 'Email and password are required.' };
      }

      const client = getSupabaseClient();
      if (!client) {
        return {
          ok: false,
          message: 'Supabase authentication is not configured. Check VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
        };
      }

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
    },
    [notify, refreshCloudState]
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes('@')) {
      return { ok: false, message: 'Please enter a valid email address.' };
    }
    const client = getSupabaseClient();
    if (!client) {
      return {
        ok: false,
        message: 'Supabase authentication is not configured. Password reset emails cannot be sent.',
      };
    }
    const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: `${window.location.origin}/?view=auth`,
    });
    if (error) return { ok: false, message: error.message };
    return { ok: true, message: 'Password reset link sent via Supabase Auth.' };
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

      const client = getSupabaseClient();
      if (!client) {
        return {
          ok: false,
          message: 'Supabase backend is not configured. Cannot register a restaurant without a live database.',
        };
      }

      const baseSlug = slugifyRestaurantName(input.restaurantName);
      const uniqueSlug = state.restaurants.some((r) => r.slug === baseSlug)
        ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`
        : baseSlug;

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
    },
    [state.restaurants, syncUrl, notify, refreshCloudState]
  );

  const value: TableTapContextValue = {
    state,
    isCloudConnected: isSupabaseConfigured,
    loadingCloud,
    cloudError,
    retryCloudConnection,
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
