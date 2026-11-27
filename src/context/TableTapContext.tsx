import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

const STORAGE_KEY = 'tabletap_saas_state_v1';
const CHANNEL_NAME = 'tabletap-live-sync';

export interface ToastNotice {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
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
  placeOrder: (input: PlaceOrderInput) => Order | null;

  // Order & Floor mutations
  updateOrderStatus: (orderId: string, nextStatus: OrderStatus, reason?: string) => void;
  updateOrderPaymentStatus: (orderId: string, paymentStatus: PaymentStatus) => void;
  updateTableStatus: (tableId: string, status: TableStatus) => void;

  // Admin Menu CRUD
  saveMenuItem: (item: Omit<MenuItem, 'id' | 'restaurantId'> & { id?: string }) => void;
  deleteMenuItem: (itemId: string) => void;
  toggleMenuItemAvailability: (itemId: string) => void;
  addCategory: (name: string) => void;
  deleteCategory: (categoryId: string) => void;

  // Admin Table CRUD
  saveTable: (input: { id?: string; tableNumber: string; label: string; seats: number }) => { ok: boolean; message?: string };
  deleteTable: (tableId: string) => void;

  // Admin Staff CRUD
  addStaffMember: (input: { fullName: string; email: string; phone: string; role: StaffRole }) => { ok: boolean; message?: string };
  toggleStaffActive: (staffId: string) => void;
  updateStaffRole: (staffId: string, role: StaffRole) => void;

  // Settings & Super Admin
  updateRestaurantProfile: (
    patch: Partial<Pick<Restaurant, 'name' | 'tagline' | 'address' | 'city' | 'phone' | 'email'>>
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

function loadPersistedState(): TableTapState {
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
        return parsed;
      }
    }
  } catch {
    // Ignore storage errors and seed cleanly
  }
  return createSeedState();
}

export const TableTapProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<TableTapState>(() => loadPersistedState());
  const initialRoute = useMemo(() => parseRouteFromSearch(window.location.search), []);

  const [workspace, setWorkspaceState] = useState<AppWorkspace>(initialRoute.workspace);
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [activeRestaurantId, setActiveRestaurantId] = useState<string>(() => {
    if (initialRoute.restaurantSlug) {
      const found = state.restaurants.find((r) => r.slug === initialRoute.restaurantSlug);
      if (found) return found.id;
    }
    return state.restaurants[0].id;
  });
  const [activeTableNumber, setActiveTableNumber] = useState<string>(
    initialRoute.tableNumber || '4'
  );
  const [cart, setCart] = useState<CartItem[]>([]);
  const [lastTrackedOrderId, setLastTrackedOrderId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const [sessionUser, setSessionUser] = useState<SessionUser>(() => ({
    id: 'demo-owner-1',
    fullName: state.restaurants[0].ownerName,
    email: state.restaurants[0].email,
    role: 'owner',
    restaurantId: state.restaurants[0].id,
    isCloudSession: false,
  }));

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

  // Persist state & broadcast cross-tab real-time updates
  const commitState = useCallback((updater: (prev: TableTapState) => TableTapState) => {
    setState((prev) => {
      const next = updater(prev);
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
      return next;
    });
  }, []);

  // Listen for cross-tab real-time order updates (Demo Mode Realtime)
  useEffect(() => {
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

  // Optional Supabase Realtime listener when cloud credentials are configured
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    const subscription = client
      .channel(`orders-tenant-${activeRestaurantId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          notify('Live order update received from Supabase Realtime', 'info');
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(subscription);
    };
  }, [activeRestaurantId, notify]);

  const activeRestaurant = useMemo(() => {
    return (
      state.restaurants.find((r) => r.id === activeRestaurantId) || state.restaurants[0]
    );
  }, [state.restaurants, activeRestaurantId]);

  // Keep browser URL query synchronized so direct page refresh works cleanly
  const syncUrl = useCallback(
    (ws: AppWorkspace, slug: string, tableNum: string) => {
      const params = new URLSearchParams();
      params.set('view', ws);
      params.set('r', slug);
      if (ws === 'customer' && tableNum) {
        params.set('table', tableNum);
      }
      const nextUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState({}, '', nextUrl);
    },
    []
  );

  const setWorkspace = useCallback(
    (ws: AppWorkspace) => {
      setWorkspaceState(ws);
      syncUrl(ws, activeRestaurant.slug, activeTableNumber);
    },
    [activeRestaurant.slug, activeTableNumber, syncUrl]
  );

  const setActiveRestaurantById = useCallback(
    (id: string) => {
      const found = state.restaurants.find((r) => r.id === id);
      if (!found) return;
      setActiveRestaurantId(id);
      setCart([]);
      setLastTrackedOrderId(null);
      const firstTable = state.tables.find((t) => t.restaurantId === id);
      const nextTable = firstTable ? firstTable.tableNumber : '1';
      setActiveTableNumber(nextTable);
      syncUrl(workspace, found.slug, nextTable);
    },
    [state.restaurants, state.tables, workspace, syncUrl]
  );

  const handleSetTableNumber = useCallback(
    (num: string) => {
      setActiveTableNumber(num);
      syncUrl(workspace, activeRestaurant.slug, num);
    },
    [workspace, activeRestaurant.slug, syncUrl]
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
    (input: PlaceOrderInput): Order | null => {
      if (cart.length === 0) {
        notify('Your cart is empty.', 'error');
        return null;
      }
      if (!activeRestaurant.isActive) {
        notify('This restaurant is currently paused and not accepting orders.', 'error');
        return null;
      }
      const customerName = input.customerName.trim();
      if (!customerName) {
        notify('Please enter your name before placing the order.', 'error');
        return null;
      }

      const totals = calculateCartTotals(cart, activeRestaurant.settings);
      const nowIso = new Date().toISOString();
      const seqNum = 1005 + state.orders.length;
      const orderId = `ord-${Date.now()}`;
      const orderCode = `TT-${seqNum}`;

      const matchedTable =
        input.orderType === 'DINE_IN' && input.tableNumber
          ? tenantTables.find((t) => t.tableNumber === input.tableNumber) || null
          : null;

      const newOrder: Order = {
        id: orderId,
        orderCode,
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

      commitState((prev) => ({
        ...prev,
        orders: [newOrder, ...prev.orders],
        tables: matchedTable
          ? prev.tables.map((t) =>
              t.id === matchedTable.id ? { ...t, status: 'OCCUPIED' } : t
            )
          : prev.tables,
      }));

      setCart([]);
      setLastTrackedOrderId(orderId);
      notify(`Order ${orderCode} sent to kitchen!`, 'success');
      return newOrder;
    },
    [cart, activeRestaurant, state.orders.length, tenantTables, commitState, notify]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, nextStatus: OrderStatus, reason?: string) => {
      const target = state.orders.find(
        (o) => o.id === orderId && o.restaurantId === activeRestaurant.id
      );
      if (!target) return;
      if (!canTransitionOrderStatus(target.status, nextStatus)) return;

      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId && o.restaurantId === activeRestaurant.id
            ? {
                ...o,
                status: nextStatus,
                rejectionReason: nextStatus === 'REJECTED' ? reason || 'Item unavailable' : o.rejectionReason,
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

      notify(`Order ${target.orderCode} marked as ${nextStatus}`, 'success');
    },
    [state.orders, activeRestaurant.id, sessionUser.fullName, commitState, notify]
  );

  const updateOrderPaymentStatus = useCallback(
    (orderId: string, paymentStatus: PaymentStatus) => {
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) =>
          o.id === orderId && o.restaurantId === activeRestaurant.id
            ? { ...o, paymentStatus, updatedAt: new Date().toISOString() }
            : o
        ),
      }));
      notify(`Payment status updated to ${paymentStatus}`, 'success');
    },
    [activeRestaurant.id, commitState, notify]
  );

  const updateTableStatus = useCallback(
    (tableId: string, status: TableStatus) => {
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.map((t) =>
          t.id === tableId && t.restaurantId === activeRestaurant.id ? { ...t, status } : t
        ),
      }));
      notify(`Table status updated to ${status.replace('_', ' ')}`, 'info');
    },
    [activeRestaurant.id, commitState, notify]
  );

  // Admin Menu CRUD
  const saveMenuItem = useCallback(
    (input: Omit<MenuItem, 'id' | 'restaurantId'> & { id?: string }) => {
      const safeImg = sanitizeImageUrl(input.imageUrl) || DISH_IMAGES.mains;
      if (input.id) {
        commitState((prev) => ({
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
        commitState((prev) => ({
          ...prev,
          menuItems: [newItem, ...prev.menuItems],
        }));
        notify(`Added "${input.name}" to menu`, 'success');
      }
    },
    [activeRestaurant.id, commitState, notify]
  );

  const deleteMenuItem = useCallback(
    (itemId: string) => {
      commitState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.filter(
          (m) => !(m.id === itemId && m.restaurantId === activeRestaurant.id)
        ),
      }));
      notify('Menu item deleted', 'info');
    },
    [activeRestaurant.id, commitState, notify]
  );

  const toggleMenuItemAvailability = useCallback(
    (itemId: string) => {
      commitState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) =>
          m.id === itemId && m.restaurantId === activeRestaurant.id
            ? { ...m, isAvailable: !m.isAvailable }
            : m
        ),
      }));
    },
    [activeRestaurant.id, commitState]
  );

  const addCategory = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newCat: Category = {
        id: `cat-${Date.now()}`,
        restaurantId: activeRestaurant.id,
        name: trimmed,
        sortOrder: tenantCategories.length + 1,
        isActive: true,
      };
      commitState((prev) => ({
        ...prev,
        categories: [...prev.categories, newCat],
      }));
      notify(`Category "${trimmed}" added`, 'success');
    },
    [activeRestaurant.id, tenantCategories.length, commitState, notify]
  );

  const deleteCategory = useCallback(
    (categoryId: string) => {
      const hasItems = tenantMenuItems.some((m) => m.categoryId === categoryId);
      if (hasItems) {
        notify('Move or delete dishes in this category first.', 'error');
        return;
      }
      commitState((prev) => ({
        ...prev,
        categories: prev.categories.filter(
          (c) => !(c.id === categoryId && c.restaurantId === activeRestaurant.id)
        ),
      }));
      notify('Category deleted', 'info');
    },
    [activeRestaurant.id, tenantMenuItems, commitState, notify]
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

      if (input.id) {
        commitState((prev) => ({
          ...prev,
          tables: prev.tables.map((t) =>
            t.id === input.id && t.restaurantId === activeRestaurant.id
              ? { ...t, tableNumber: cleanNumber, label: input.label.trim() || 'Dining Area', seats: Math.max(1, input.seats) }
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
        commitState((prev) => ({
          ...prev,
          tables: [...prev.tables, newTable],
        }));
        notify(`Table ${cleanNumber} created with QR link`, 'success');
      }
      return { ok: true };
    },
    [activeRestaurant.id, tenantTables, commitState, notify]
  );

  const deleteTable = useCallback(
    (tableId: string) => {
      commitState((prev) => ({
        ...prev,
        tables: prev.tables.filter(
          (t) => !(t.id === tableId && t.restaurantId === activeRestaurant.id)
        ),
      }));
      notify('Table deleted', 'info');
    },
    [activeRestaurant.id, commitState, notify]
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
      commitState((prev) => ({
        ...prev,
        staff: [member, ...prev.staff],
      }));
      notify(`${member.fullName} added as ${member.role}`, 'success');
      return { ok: true };
    },
    [activeRestaurant.id, tenantStaff, commitState, notify]
  );

  const toggleStaffActive = useCallback(
    (staffId: string) => {
      commitState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId && s.restaurantId === activeRestaurant.id
            ? { ...s, isActive: !s.isActive }
            : s
        ),
      }));
      notify('Staff access updated', 'info');
    },
    [activeRestaurant.id, commitState, notify]
  );

  const updateStaffRole = useCallback(
    (staffId: string, role: StaffRole) => {
      commitState((prev) => ({
        ...prev,
        staff: prev.staff.map((s) =>
          s.id === staffId && s.restaurantId === activeRestaurant.id ? { ...s, role } : s
        ),
      }));
      notify(`Staff role changed to ${role}`, 'success');
    },
    [activeRestaurant.id, commitState, notify]
  );

  // Profile & Settings
  const updateRestaurantProfile = useCallback(
    (patch: Partial<Pick<Restaurant, 'name' | 'tagline' | 'address' | 'city' | 'phone' | 'email'>>) => {
      commitState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === activeRestaurant.id ? { ...r, ...patch } : r
        ),
      }));
      notify('Restaurant profile saved', 'success');
    },
    [activeRestaurant.id, commitState, notify]
  );

  const updateRestaurantSettings = useCallback(
    (patch: Partial<RestaurantSettings>) => {
      commitState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === activeRestaurant.id
            ? { ...r, settings: { ...r.settings, ...patch } }
            : r
        ),
      }));
      notify('Tax & operational settings saved', 'success');
    },
    [activeRestaurant.id, commitState, notify]
  );

  // Super Admin
  const toggleRestaurantActive = useCallback(
    (restaurantId: string) => {
      commitState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === restaurantId ? { ...r, isActive: !r.isActive } : r
        ),
      }));
      notify('Restaurant account status updated', 'info');
    },
    [commitState, notify]
  );

  const updateRestaurantPlan = useCallback(
    (restaurantId: string, planCode: string) => {
      commitState((prev) => ({
        ...prev,
        restaurants: prev.restaurants.map((r) =>
          r.id === restaurantId ? { ...r, planCode } : r
        ),
      }));
      notify('Subscription tier updated', 'success');
    },
    [commitState, notify]
  );

  const resetDemoData = useCallback(() => {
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

      const targetWorkspace: Record<SessionUser['role'], AppWorkspace> = {
        super_admin: 'super_admin',
        owner: 'admin',
        manager: 'admin',
        kitchen: 'kitchen',
        waiter: 'waiter',
        customer: 'customer',
      };
      setWorkspace(targetWorkspace[role]);
      notify(`Switched active workspace to ${roleNames[role]}`, 'info');
    },
    [state.restaurants, activeRestaurant, setActiveRestaurantById, setWorkspace, notify]
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail || !password) {
        return { ok: false, message: 'Email and password are required.' };
      }

      const client = getSupabaseClient();
      if (client) {
        const { data, error } = await client.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) return { ok: false, message: error.message };
        setSessionUser({
          id: data.user.id,
          fullName: (data.user.user_metadata?.full_name as string) || cleanEmail,
          email: cleanEmail,
          role: 'owner',
          restaurantId: activeRestaurant.id,
          isCloudSession: true,
        });
        setWorkspace('admin');
        notify('Signed in via Supabase Auth', 'success');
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
        setWorkspace(
          matchedStaff.role === 'kitchen'
            ? 'kitchen'
            : matchedStaff.role === 'waiter'
              ? 'waiter'
              : 'admin'
        );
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
    [state.staff, activeRestaurant.id, setActiveRestaurantById, setWorkspace, switchDemoRole, notify]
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
    setSessionUser({
      id: 'guest',
      fullName: 'Dining Guest',
      email: '',
      role: 'customer',
      restaurantId: activeRestaurant.id,
      isCloudSession: false,
    });
    setWorkspace('auth');
    notify('Signed out', 'info');
  }, [activeRestaurant.id, setWorkspace, notify]);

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
      if (client) {
        const { error } = await client.auth.signUp({
          email: input.email.trim(),
          password: input.password,
          options: { data: { full_name: input.ownerName.trim() } },
        });
        if (error) return { ok: false, message: error.message };
      }

      const newId = `rest-${Date.now()}`;
      const baseSlug = slugifyRestaurantName(input.restaurantName);
      const uniqueSlug = state.restaurants.some((r) => r.slug === baseSlug)
        ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`
        : baseSlug;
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

      commitState((prev) => ({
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
        isCloudSession: isSupabaseConfigured,
      });
      setAdminTab('overview');
      setWorkspaceState('admin');
      syncUrl('admin', uniqueSlug, '1');
      notify(`Workspace created for ${newRestaurant.name}!`, 'success');
      return { ok: true, message: 'Restaurant workspace created.' };
    },
    [state.restaurants, commitState, syncUrl, notify]
  );

  const value: TableTapContextValue = {
    state,
    isCloudConnected: isSupabaseConfigured,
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
    placeOrder,
    updateOrderStatus,
    updateOrderPaymentStatus,
    updateTableStatus,
    saveMenuItem,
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
