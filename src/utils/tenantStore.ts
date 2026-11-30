import type {
  AppWorkspace,
  Category,
  MenuItem,
  Order,
  Restaurant,
  RestaurantTable,
  StaffMember,
  SubscriptionPlan,
  TableTapState,
} from '../types/tabletap';

export const DISH_IMAGES = {
  starters: '/src/assets/images/dish_starter_tikka_1795789922776.jpg',
  mains: '/src/assets/images/dish_main_curry_1795789922331.jpg',
  breads: '/src/assets/images/dish_indian_breads_1795789927162.jpg',
  biryani: '/src/assets/images/dish_dum_biryani_1795789929679.jpg',
  beverages: '/src/assets/images/dish_beverage_lassi_1795789926986.jpg',
  desserts: '/src/assets/images/dish_dessert_gulab_1795789927517.jpg',
} as const;

export function sanitizeImageUrl(url: string | undefined | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

export function slugifyRestaurantName(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'restaurant'
  );
}

export interface ParsedRoute {
  workspace: AppWorkspace;
  restaurantSlug: string | null;
  tableNumber: string | null;
  isQrMode: boolean;
  trackToken: string | null;
}

export function parseRouteFromSearch(search: string): ParsedRoute {
  const params = new URLSearchParams(search);
  const viewParam = params.get('view');
  const restaurantSlug = params.get('r');
  const tableNumber = params.get('table');
  const modeParam = params.get('mode');
  const trackParam = params.get('track')?.trim() || null;
  const orderParam = params.get('order')?.trim() || null;
  const tokenParam = params.get('token')?.trim() || null;
  const trackToken =
    orderParam && tokenParam ? `${orderParam}:${tokenParam}` : trackParam || tokenParam || null;

  const validWorkspaces: AppWorkspace[] = [
    'customer',
    'kitchen',
    'waiter',
    'admin',
    'super_admin',
    'auth',
  ];

  let workspace: AppWorkspace = 'customer';
  if (viewParam && validWorkspaces.includes(viewParam as AppWorkspace)) {
    workspace = viewParam as AppWorkspace;
  } else if (tableNumber || trackToken) {
    workspace = 'customer';
  }

  return {
    workspace,
    restaurantSlug,
    tableNumber,
    isQrMode: modeParam === 'qr',
    trackToken,
  };
}

export function buildTableQrUrl(
  origin: string,
  restaurantSlug: string,
  tableNumber: string
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const params = new URLSearchParams({
    view: 'customer',
    r: restaurantSlug,
    table: tableNumber,
    mode: 'qr',
  });
  return `${cleanOrigin}/?${params.toString()}`;
}

// Strict tenant-scoped selectors ensuring cross-restaurant isolation
export function getTenantCategories(state: TableTapState, restaurantId: string): Category[] {
  return state.categories
    .filter((c) => c.restaurantId === restaurantId)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getTenantMenuItems(state: TableTapState, restaurantId: string): MenuItem[] {
  return state.menuItems.filter((item) => item.restaurantId === restaurantId);
}

export function getTenantTables(state: TableTapState, restaurantId: string): RestaurantTable[] {
  return state.tables.filter((t) => t.restaurantId === restaurantId);
}

export function getTenantStaff(state: TableTapState, restaurantId: string): StaffMember[] {
  return state.staff.filter((s) => s.restaurantId === restaurantId);
}

export function getTenantOrders(state: TableTapState, restaurantId: string): Order[] {
  return state.orders
    .filter((o) => o.restaurantId === restaurantId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function createSeedState(now: Date = new Date()): TableTapState {
  const isoMinsAgo = (mins: number) => new Date(now.getTime() - mins * 60000).toISOString();
  const isoDaysAgo = (days: number, hrs = 13) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    d.setHours(hrs, 20, 0, 0);
    return d.toISOString();
  };

  const plans: SubscriptionPlan[] = [
    {
      id: 'plan-starter',
      code: 'starter_free',
      name: 'Starter Free',
      monthlyPriceInr: 0,
      maxTables: 12,
      maxStaff: 5,
      features: [
        'QR Digital Menu & Customization',
        'Live Kitchen Display System',
        'Cash / Counter Payment Tracking',
        'Daily Sales CSV Export',
      ],
      isActive: true,
    },
    {
      id: 'plan-growth',
      code: 'growth',
      name: 'Growth Dining',
      monthlyPriceInr: 999,
      maxTables: 40,
      maxStaff: 20,
      features: [
        'Unlimited Menu Categories & Dishes',
        'Waiter Floor Management Console',
        'Staff Role & Permission Controls',
        'UPI & WhatsApp Integration Ready',
      ],
      isActive: true,
    },
    {
      id: 'plan-pro',
      code: 'pro_chain',
      name: 'Multi-Outlet Pro',
      monthlyPriceInr: 2499,
      maxTables: 150,
      maxStaff: 75,
      features: [
        'Multi-Outlet Isolated Workspaces',
        'Printable Branded QR Table Tents',
        'Monthly Revenue & Dish Analytics',
        'Priority Onboarding Support',
      ],
      isActive: true,
    },
  ];

  const rest1Id = 'rest-kashi-spice';
  const rest2Id = 'rest-gomti-courtyard';

  const restaurants: Restaurant[] = [
    {
      id: rest1Id,
      slug: 'kashi-spice-house',
      name: 'Kashi Spice House (Demo)',
      tagline: 'Slow-cooked Banarasi & North Indian dining',
      address: '24 Assi Ghat Road, Lanka',
      city: 'Varanasi',
      phone: '+91 98390 11223',
      email: 'owner@kashispice.demo',
      ownerName: 'Raghavendra Mishra',
      planCode: 'growth',
      isActive: true,
      createdAt: isoDaysAgo(42),
      settings: {
        restaurantId: rest1Id,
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
    },
    {
      id: rest2Id,
      slug: 'gomti-courtyard',
      name: 'Gomti Courtyard Kitchen (Demo)',
      tagline: 'Family dining, tandoor & thalis',
      address: '12 Mahuabagh Main Road',
      city: 'Ghazipur',
      phone: '+91 97940 55661',
      email: 'owner@gomticourtyard.demo',
      ownerName: 'Ananya Verma',
      planCode: 'starter_free',
      isActive: true,
      createdAt: isoDaysAgo(18),
      settings: {
        restaurantId: rest2Id,
        currencySymbol: '₹',
        gstPercent: 5,
        serviceChargePercent: 5,
        acceptDineIn: true,
        acceptTakeaway: true,
        cashPaymentEnabled: true,
        upiConfigured: false,
        gatewayConfigured: false,
        whatsappConfigured: false,
      },
    },
  ];

  const categories: Category[] = [
    // Restaurant 1 — All 6 requested categories
    { id: 'cat-1-starters', restaurantId: rest1Id, name: 'Starters', sortOrder: 1, isActive: true },
    { id: 'cat-1-mains', restaurantId: rest1Id, name: 'Main Course', sortOrder: 2, isActive: true },
    { id: 'cat-1-breads', restaurantId: rest1Id, name: 'Indian Breads', sortOrder: 3, isActive: true },
    { id: 'cat-1-biryani', restaurantId: rest1Id, name: 'Rice and Biryani', sortOrder: 4, isActive: true },
    { id: 'cat-1-beverages', restaurantId: rest1Id, name: 'Beverages', sortOrder: 5, isActive: true },
    { id: 'cat-1-desserts', restaurantId: rest1Id, name: 'Desserts', sortOrder: 6, isActive: true },
    // Restaurant 2 — Isolated tenant categories
    { id: 'cat-2-starters', restaurantId: rest2Id, name: 'Starters', sortOrder: 1, isActive: true },
    { id: 'cat-2-mains', restaurantId: rest2Id, name: 'Main Course', sortOrder: 2, isActive: true },
    { id: 'cat-2-breads', restaurantId: rest2Id, name: 'Indian Breads', sortOrder: 3, isActive: true },
    { id: 'cat-2-biryani', restaurantId: rest2Id, name: 'Rice and Biryani', sortOrder: 4, isActive: true },
    { id: 'cat-2-beverages', restaurantId: rest2Id, name: 'Beverages', sortOrder: 5, isActive: true },
    { id: 'cat-2-desserts', restaurantId: rest2Id, name: 'Desserts', sortOrder: 6, isActive: true },
  ];

  const menuItems: MenuItem[] = [
    // Restaurant 1 Menu — First 6 lead with one signature dish per category for varied visual showcase
    {
      id: 'item-101',
      restaurantId: rest1Id,
      categoryId: 'cat-1-starters',
      name: 'Charcoal Paneer Tikka',
      description: 'Cottage cheese marinated in hung curd, Kashmiri chilli and ajwain, roasted over charcoal with bell peppers.',
      price: 260,
      imageUrl: DISH_IMAGES.starters,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 15,
      variants: [
        { id: 'v-101-half', name: 'Half (4 pcs)', priceDelta: 0, isDefault: true },
        { id: 'v-101-full', name: 'Full (8 pcs)', priceDelta: 170 },
      ],
      addons: [
        { id: 'a-101-chutney', name: 'Extra Mint Chutney', price: 25 },
        { id: 'a-101-butter', name: 'Charred Butter Glaze', price: 35 },
      ],
    },
    {
      id: 'item-103',
      restaurantId: rest1Id,
      categoryId: 'cat-1-mains',
      name: 'Paneer Makhani Handi',
      description: 'Velvety tomato and cashew gravy simmered with cultured butter, roasted kasuri methi and soft malai paneer.',
      price: 290,
      imageUrl: DISH_IMAGES.mains,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 16,
      variants: [
        { id: 'v-103-reg', name: 'Regular Bowl', priceDelta: 0, isDefault: true },
        { id: 'v-103-fam', name: 'Family Handi', priceDelta: 190 },
      ],
      addons: [
        { id: 'a-103-cream', name: 'Extra Fresh Cream', price: 30 },
        { id: 'a-103-paneer', name: 'Extra Paneer Cubes', price: 70 },
      ],
    },
    {
      id: 'item-109',
      restaurantId: rest1Id,
      categoryId: 'cat-1-biryani',
      name: 'Royal Chicken Dum Biryani',
      description: 'Fragrant saffron basmati rice slow-cooked on dum with tender spiced chicken, roasted cashews and kewra essence.',
      price: 340,
      imageUrl: DISH_IMAGES.biryani,
      isVeg: false,
      isAvailable: true,
      prepTimeMins: 22,
      variants: [
        { id: 'v-109-single', name: 'Single Handi', priceDelta: 0, isDefault: true },
        { id: 'v-109-share', name: 'Shareable Handi (Serves 2)', priceDelta: 250 },
      ],
      addons: [
        { id: 'a-109-egg', name: 'Boiled Masala Egg', price: 30 },
        { id: 'a-109-raita', name: 'Extra Cucumber Raita', price: 40 },
      ],
    },
    {
      id: 'item-106',
      restaurantId: rest1Id,
      categoryId: 'cat-1-breads',
      name: 'Roasted Garlic Butter Naan',
      description: 'Leavened refined-flour flatbread slapped onto clay tandoor walls, brushed with desi ghee and minced garlic.',
      price: 75,
      imageUrl: DISH_IMAGES.breads,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 8,
      variants: [
        { id: 'v-106-single', name: '1 Piece', priceDelta: 0, isDefault: true },
        { id: 'v-106-basket', name: 'Basket of 3', priceDelta: 135 },
      ],
      addons: [
        { id: 'a-106-cheese', name: 'Cheddar Chilli Stuffing', price: 45 },
      ],
    },
    {
      id: 'item-110',
      restaurantId: rest1Id,
      categoryId: 'cat-1-beverages',
      name: 'Banarasi Kesar Mango Lassi',
      description: 'Thick hand-churned curd blended with Alphonso mango pulp, Kashmiri saffron strands and roasted pistachio.',
      price: 130,
      imageUrl: DISH_IMAGES.beverages,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 5,
      variants: [
        { id: 'v-110-reg', name: 'Regular (300 ml)', priceDelta: 0, isDefault: true },
        { id: 'v-110-kulhad', name: 'Tall Kulhad (450 ml)', priceDelta: 45 },
      ],
      addons: [
        { id: 'a-110-rabri', name: 'Malai Rabri Top', price: 40 },
      ],
    },
    {
      id: 'item-111',
      restaurantId: rest1Id,
      categoryId: 'cat-1-desserts',
      name: 'Warm Pistachio Gulab Jamun',
      description: 'Soft khoya dumplings golden-fried and steeped in warm cardamom rosewater syrup, finished with slivered pistachios.',
      price: 120,
      imageUrl: DISH_IMAGES.desserts,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 6,
      variants: [
        { id: 'v-111-2', name: '2 Pieces', priceDelta: 0, isDefault: true },
        { id: 'v-111-4', name: '4 Pieces', priceDelta: 100 },
      ],
      addons: [
        { id: 'a-111-icecream', name: 'Vanilla Bean Ice Cream Scoop', price: 60 },
      ],
    },
    {
      id: 'item-102',
      restaurantId: rest1Id,
      categoryId: 'cat-1-starters',
      name: 'Tandoori Murgh Angara',
      description: 'Smoky bone-in chicken marinated in ginger-garlic, roasted cumin and mustard oil, finished in clay tandoor.',
      price: 320,
      imageUrl: DISH_IMAGES.starters,
      isVeg: false,
      isAvailable: true,
      prepTimeMins: 18,
      variants: [
        { id: 'v-102-half', name: 'Half (4 pcs)', priceDelta: 0, isDefault: true },
        { id: 'v-102-full', name: 'Full (8 pcs)', priceDelta: 240 },
      ],
      addons: [
        { id: 'a-102-onion', name: 'Masala Laccha Onion', price: 30 },
        { id: 'a-102-dip', name: 'Garlic Yogurt Dip', price: 35 },
      ],
    },
    {
      id: 'item-104',
      restaurantId: rest1Id,
      categoryId: 'cat-1-mains',
      name: 'Old Delhi Butter Chicken',
      description: 'Tandoor-charred chicken tikka folded into a rich spiced tomato makhani sauce with toasted fenugreek.',
      price: 350,
      imageUrl: DISH_IMAGES.mains,
      isVeg: false,
      isAvailable: true,
      prepTimeMins: 18,
      variants: [
        { id: 'v-104-boneless', name: 'Boneless Regular', priceDelta: 0, isDefault: true },
        { id: 'v-104-family', name: 'Family Handi', priceDelta: 250 },
      ],
      addons: [
        { id: 'a-104-butter', name: 'White Makhan Scoop', price: 40 },
      ],
    },
    {
      id: 'item-108',
      restaurantId: rest1Id,
      categoryId: 'cat-1-biryani',
      name: 'Awadhi Subz Dum Biryani',
      description: 'Aged saffron basmati rice layered with spiced seasonal vegetables, caramelized onions and mint, sealed in clay handi.',
      price: 280,
      imageUrl: DISH_IMAGES.biryani,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 20,
      variants: [
        { id: 'v-108-single', name: 'Single Handi', priceDelta: 0, isDefault: true },
        { id: 'v-108-share', name: 'Shareable Handi (Serves 2)', priceDelta: 210 },
      ],
      addons: [
        { id: 'a-108-raita', name: 'Extra Burani Raita', price: 45 },
        { id: 'a-108-salan', name: 'Mirchi Ka Salan', price: 50 },
      ],
    },
    {
      id: 'item-107',
      restaurantId: rest1Id,
      categoryId: 'cat-1-breads',
      name: 'Whole-Wheat Tandoori Roti',
      description: 'Crisp whole-wheat atta flatbread baked fresh in the tandoor.',
      price: 35,
      imageUrl: DISH_IMAGES.breads,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 6,
      variants: [
        { id: 'v-107-plain', name: 'Plain', priceDelta: 0, isDefault: true },
        { id: 'v-107-butter', name: 'With Desi Butter', priceDelta: 10 },
      ],
      addons: [],
    },
    {
      id: 'item-105',
      restaurantId: rest1Id,
      categoryId: 'cat-1-mains',
      name: '24-Hour Dal Kashi',
      description: 'Whole black urad lentils slow-simmered overnight with tomatoes, ginger juliennes and desi ghee.',
      price: 240,
      imageUrl: DISH_IMAGES.mains,
      isVeg: true,
      isAvailable: false,
      prepTimeMins: 12,
      variants: [{ id: 'v-105-reg', name: 'Regular Bowl', priceDelta: 0, isDefault: true }],
      addons: [{ id: 'a-105-ghee', name: 'Desi Ghee Tadka', price: 35 }],
    },

    // Restaurant 2 Menu (Isolated Tenant — Ghazipur)
    {
      id: 'item-201',
      restaurantId: rest2Id,
      categoryId: 'cat-2-starters',
      name: 'Ghazipur Hara Bhara Kebab',
      description: 'Crisp spinach, green pea and roasted chana patties stuffed with spiced paneer and served with coriander dip.',
      price: 195,
      imageUrl: DISH_IMAGES.starters,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 12,
      variants: [{ id: 'v-201-std', name: '6 Pieces', priceDelta: 0, isDefault: true }],
      addons: [{ id: 'a-201-chutney', name: 'Tamarind Date Chutney', price: 20 }],
    },
    {
      id: 'item-202',
      restaurantId: rest2Id,
      categoryId: 'cat-2-mains',
      name: 'Kadhai Paneer Courtyard',
      description: 'Cottage cheese tossed with freshly pounded coriander seeds, dried red chillies and crisp capsicum.',
      price: 265,
      imageUrl: DISH_IMAGES.mains,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 15,
      variants: [{ id: 'v-202-reg', name: 'Regular', priceDelta: 0, isDefault: true }],
      addons: [],
    },
    {
      id: 'item-203',
      restaurantId: rest2Id,
      categoryId: 'cat-2-breads',
      name: 'Lachha Paratha',
      description: 'Flaky multi-layered whole-wheat flatbread brushed with clarified butter.',
      price: 60,
      imageUrl: DISH_IMAGES.breads,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 7,
      variants: [{ id: 'v-203-1', name: '1 Piece', priceDelta: 0, isDefault: true }],
      addons: [],
    },
    {
      id: 'item-204',
      restaurantId: rest2Id,
      categoryId: 'cat-2-biryani',
      name: 'Handi Jeera Pulao',
      description: 'Fragrant long-grain basmati rice tempered with cumin seeds and whole garam masala.',
      price: 160,
      imageUrl: DISH_IMAGES.biryani,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 10,
      variants: [{ id: 'v-204-reg', name: 'Regular Bowl', priceDelta: 0, isDefault: true }],
      addons: [],
    },
    {
      id: 'item-205',
      restaurantId: rest2Id,
      categoryId: 'cat-2-beverages',
      name: 'Sweet Rose Lassi',
      description: 'Chilled creamy curd whisked with organic rose petals and cardamom.',
      price: 110,
      imageUrl: DISH_IMAGES.beverages,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 5,
      variants: [{ id: 'v-205-reg', name: 'Regular Glass', priceDelta: 0, isDefault: true }],
      addons: [],
    },
    {
      id: 'item-206',
      restaurantId: rest2Id,
      categoryId: 'cat-2-desserts',
      name: 'Shahi Gulab Jamun',
      description: 'Warm khoya dumplings steeped in saffron cardamom syrup.',
      price: 105,
      imageUrl: DISH_IMAGES.desserts,
      isVeg: true,
      isAvailable: true,
      prepTimeMins: 5,
      variants: [{ id: 'v-206-2', name: '2 Pieces', priceDelta: 0, isDefault: true }],
      addons: [],
    },
  ];

  const tables: RestaurantTable[] = [
    { id: 'tbl-1-1', restaurantId: rest1Id, tableNumber: '1', label: 'Window Courtyard', seats: 2, status: 'AVAILABLE', isActive: true },
    { id: 'tbl-1-2', restaurantId: rest1Id, tableNumber: '2', label: 'Main Hall', seats: 4, status: 'OCCUPIED', isActive: true },
    { id: 'tbl-1-3', restaurantId: rest1Id, tableNumber: '3', label: 'Main Hall', seats: 4, status: 'OCCUPIED', isActive: true },
    { id: 'tbl-1-4', restaurantId: rest1Id, tableNumber: '4', label: 'Garden Alcove', seats: 4, status: 'AVAILABLE', isActive: true },
    { id: 'tbl-1-5', restaurantId: rest1Id, tableNumber: '5', label: 'Family Booth', seats: 6, status: 'OCCUPIED', isActive: true },
    { id: 'tbl-1-6', restaurantId: rest1Id, tableNumber: '6', label: 'Terrace View', seats: 4, status: 'AVAILABLE', isActive: true },
    // Restaurant 2 tables
    { id: 'tbl-2-1', restaurantId: rest2Id, tableNumber: '1', label: 'Patio 1', seats: 4, status: 'OCCUPIED', isActive: true },
    { id: 'tbl-2-2', restaurantId: rest2Id, tableNumber: '2', label: 'Patio 2', seats: 4, status: 'AVAILABLE', isActive: true },
    { id: 'tbl-2-3', restaurantId: rest2Id, tableNumber: '3', label: 'Family Hall', seats: 6, status: 'AVAILABLE', isActive: true },
  ];

  const staff: StaffMember[] = [
    {
      id: 'stf-1',
      restaurantId: rest1Id,
      fullName: 'Raghavendra Mishra',
      email: 'owner@kashispice.demo',
      phone: '+91 98390 11223',
      role: 'owner',
      isActive: true,
      createdAt: isoDaysAgo(42),
    },
    {
      id: 'stf-2',
      restaurantId: rest1Id,
      fullName: 'Chef Suresh Yadav',
      email: 'kitchen@kashispice.demo',
      phone: '+91 98390 44112',
      role: 'kitchen',
      isActive: true,
      createdAt: isoDaysAgo(40),
    },
    {
      id: 'stf-3',
      restaurantId: rest1Id,
      fullName: 'Priya Tiwari',
      email: 'waiter@kashispice.demo',
      phone: '+91 98390 66221',
      role: 'waiter',
      isActive: true,
      createdAt: isoDaysAgo(35),
    },
    {
      id: 'stf-4',
      restaurantId: rest1Id,
      fullName: 'Vikram Singh',
      email: 'manager@kashispice.demo',
      phone: '+91 98390 77889',
      role: 'manager',
      isActive: true,
      createdAt: isoDaysAgo(28),
    },
    // Restaurant 2 staff
    {
      id: 'stf-5',
      restaurantId: rest2Id,
      fullName: 'Ananya Verma',
      email: 'owner@gomticourtyard.demo',
      phone: '+91 97940 55661',
      role: 'owner',
      isActive: true,
      createdAt: isoDaysAgo(18),
    },
  ];

  const orders: Order[] = [
    {
      id: 'ord-1004',
      orderCode: 'TT-1004',
      trackingToken: 'a1b2c3d4-1004-4a5b-8c9d-000000001004',
      restaurantId: rest1Id,
      tableId: 'tbl-1-2',
      tableNumber: '2',
      orderType: 'DINE_IN',
      customerName: 'Siddharth Gupta',
      customerPhone: '9839123456',
      status: 'RECEIVED',
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      subtotal: 675,
      taxAmount: 33.75,
      serviceCharge: 0,
      totalAmount: 708.75,
      notes: '',
      items: [
        {
          id: 'oi-1',
          menuItemId: 'item-101',
          itemName: 'Charcoal Paneer Tikka',
          quantity: 1,
          unitPrice: 285,
          lineTotal: 285,
          variantName: 'Half (4 pcs)',
          addons: [{ name: 'Extra Mint Chutney', price: 25 }],
          specialInstructions: 'Less spicy please, extra charred peppers',
        },
        {
          id: 'oi-2',
          menuItemId: 'item-103',
          itemName: 'Paneer Makhani Handi',
          quantity: 1,
          unitPrice: 290,
          lineTotal: 290,
          variantName: 'Regular Bowl',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-3',
          menuItemId: 'item-106',
          itemName: 'Roasted Garlic Butter Naan',
          quantity: 2,
          unitPrice: 75,
          lineTotal: 150,
          variantName: '1 Piece',
          addons: [],
          specialInstructions: 'Serve piping hot',
        },
      ],
      history: [
        {
          id: 'h-1',
          status: 'RECEIVED',
          changedBy: 'Table 2 QR',
          note: 'Order placed via QR menu',
          createdAt: isoMinsAgo(4),
        },
      ],
      createdAt: isoMinsAgo(4),
      updatedAt: isoMinsAgo(4),
    },
    {
      id: 'ord-1003',
      orderCode: 'TT-1003',
      trackingToken: 'a1b2c3d4-1003-4a5b-8c9d-000000001003',
      restaurantId: rest1Id,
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
      items: [
        {
          id: 'oi-4',
          menuItemId: 'item-109',
          itemName: 'Royal Chicken Dum Biryani',
          quantity: 1,
          unitPrice: 380,
          lineTotal: 380,
          variantName: 'Single Handi',
          addons: [{ name: 'Extra Cucumber Raita', price: 40 }],
          specialInstructions: 'Medium spice level',
        },
        {
          id: 'oi-5',
          menuItemId: 'item-104',
          itemName: 'Old Delhi Butter Chicken',
          quantity: 1,
          unitPrice: 350,
          lineTotal: 350,
          variantName: 'Boneless Regular',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-6',
          menuItemId: 'item-107',
          itemName: 'Whole-Wheat Tandoori Roti',
          quantity: 2,
          unitPrice: 40,
          lineTotal: 80,
          variantName: 'With Desi Butter',
          addons: [],
          specialInstructions: '',
        },
      ],
      history: [
        {
          id: 'h-2',
          status: 'RECEIVED',
          changedBy: 'Table 3 QR',
          createdAt: isoMinsAgo(19),
        },
        {
          id: 'h-3',
          status: 'ACCEPTED',
          changedBy: 'Chef Suresh Yadav',
          createdAt: isoMinsAgo(17),
        },
        {
          id: 'h-4',
          status: 'PREPARING',
          changedBy: 'Chef Suresh Yadav',
          createdAt: isoMinsAgo(14),
        },
      ],
      createdAt: isoMinsAgo(19),
      updatedAt: isoMinsAgo(14),
    },
    {
      id: 'ord-1002',
      orderCode: 'TT-1002',
      trackingToken: 'a1b2c3d4-1002-4a5b-8c9d-000000001002',
      restaurantId: rest1Id,
      tableId: 'tbl-1-5',
      tableNumber: '5',
      orderType: 'DINE_IN',
      customerName: 'Arjun Pandey',
      customerPhone: '9935112233',
      status: 'READY',
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      subtotal: 530,
      taxAmount: 26.5,
      serviceCharge: 0,
      totalAmount: 556.5,
      notes: '',
      items: [
        {
          id: 'oi-7',
          menuItemId: 'item-108',
          itemName: 'Awadhi Subz Dum Biryani',
          quantity: 1,
          unitPrice: 280,
          lineTotal: 280,
          variantName: 'Single Handi',
          addons: [],
          specialInstructions: 'No cashews (allergy)',
        },
        {
          id: 'oi-8',
          menuItemId: 'item-110',
          itemName: 'Banarasi Kesar Mango Lassi',
          quantity: 1,
          unitPrice: 130,
          lineTotal: 130,
          variantName: 'Regular (300 ml)',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-9',
          menuItemId: 'item-111',
          itemName: 'Warm Pistachio Gulab Jamun',
          quantity: 1,
          unitPrice: 120,
          lineTotal: 120,
          variantName: '2 Pieces',
          addons: [],
          specialInstructions: 'Serve warm after main course',
        },
      ],
      history: [
        { id: 'h-5', status: 'RECEIVED', changedBy: 'Table 5 QR', createdAt: isoMinsAgo(32) },
        { id: 'h-6', status: 'ACCEPTED', changedBy: 'Chef Suresh Yadav', createdAt: isoMinsAgo(30) },
        { id: 'h-7', status: 'PREPARING', changedBy: 'Chef Suresh Yadav', createdAt: isoMinsAgo(25) },
        { id: 'h-8', status: 'READY', changedBy: 'Chef Suresh Yadav', createdAt: isoMinsAgo(2) },
      ],
      createdAt: isoMinsAgo(32),
      updatedAt: isoMinsAgo(2),
    },
    {
      id: 'ord-1001',
      orderCode: 'TT-1001',
      trackingToken: 'a1b2c3d4-1001-4a5b-8c9d-000000001001',
      restaurantId: rest1Id,
      tableId: null,
      tableNumber: null,
      orderType: 'TAKEAWAY',
      customerName: 'Neha Srivastava',
      customerPhone: '9889001122',
      status: 'SERVED',
      paymentMethod: 'CASH',
      paymentStatus: 'PAID',
      subtotal: 560,
      taxAmount: 28,
      serviceCharge: 0,
      totalAmount: 588,
      notes: 'Pack chutney separately',
      items: [
        {
          id: 'oi-10',
          menuItemId: 'item-103',
          itemName: 'Paneer Makhani Handi',
          quantity: 1,
          unitPrice: 290,
          lineTotal: 290,
          variantName: 'Regular Bowl',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-11',
          menuItemId: 'item-106',
          itemName: 'Roasted Garlic Butter Naan',
          quantity: 1,
          unitPrice: 210,
          lineTotal: 210,
          variantName: 'Basket of 3',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-12',
          menuItemId: 'item-111',
          itemName: 'Warm Pistachio Gulab Jamun',
          quantity: 1,
          unitPrice: 60,
          lineTotal: 60,
          variantName: '2 Pieces',
          addons: [],
          specialInstructions: '',
        },
      ],
      history: [
        { id: 'h-9', status: 'RECEIVED', changedBy: 'Takeaway QR', createdAt: isoMinsAgo(95) },
        { id: 'h-10', status: 'SERVED', changedBy: 'Priya Tiwari', createdAt: isoMinsAgo(68) },
      ],
      createdAt: isoMinsAgo(95),
      updatedAt: isoMinsAgo(68),
    },
    // Historical orders for Restaurant 1 analytics charts
    {
      id: 'ord-0998',
      orderCode: 'TT-0998',
      trackingToken: 'a1b2c3d4-0998-4a5b-8c9d-000000000998',
      restaurantId: rest1Id,
      tableId: 'tbl-1-4',
      tableNumber: '4',
      orderType: 'DINE_IN',
      customerName: 'Deepak Jaiswal',
      customerPhone: '9415111222',
      status: 'SERVED',
      paymentMethod: 'CASH',
      paymentStatus: 'PAID',
      subtotal: 1120,
      taxAmount: 56,
      serviceCharge: 0,
      totalAmount: 1176,
      notes: '',
      items: [
        {
          id: 'oi-13',
          menuItemId: 'item-109',
          itemName: 'Royal Chicken Dum Biryani',
          quantity: 2,
          unitPrice: 340,
          lineTotal: 680,
          variantName: 'Single Handi',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-14',
          menuItemId: 'item-101',
          itemName: 'Charcoal Paneer Tikka',
          quantity: 1,
          unitPrice: 440,
          lineTotal: 440,
          variantName: 'Full (8 pcs)',
          addons: [],
          specialInstructions: '',
        },
      ],
      history: [{ id: 'h-11', status: 'SERVED', changedBy: 'Priya Tiwari', createdAt: isoDaysAgo(1) }],
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
    },
    {
      id: 'ord-0995',
      orderCode: 'TT-0995',
      trackingToken: 'a1b2c3d4-0995-4a5b-8c9d-000000000995',
      restaurantId: rest1Id,
      tableId: 'tbl-1-1',
      tableNumber: '1',
      orderType: 'DINE_IN',
      customerName: 'Kavita Rai',
      customerPhone: '9450123400',
      status: 'SERVED',
      paymentMethod: 'CASH',
      paymentStatus: 'PAID',
      subtotal: 860,
      taxAmount: 43,
      serviceCharge: 0,
      totalAmount: 903,
      notes: '',
      items: [
        {
          id: 'oi-15',
          menuItemId: 'item-103',
          itemName: 'Paneer Makhani Handi',
          quantity: 2,
          unitPrice: 290,
          lineTotal: 580,
          variantName: 'Regular Bowl',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-16',
          menuItemId: 'item-108',
          itemName: 'Awadhi Subz Dum Biryani',
          quantity: 1,
          unitPrice: 280,
          lineTotal: 280,
          variantName: 'Single Handi',
          addons: [],
          specialInstructions: '',
        },
      ],
      history: [{ id: 'h-12', status: 'SERVED', changedBy: 'Priya Tiwari', createdAt: isoDaysAgo(2) }],
      createdAt: isoDaysAgo(2),
      updatedAt: isoDaysAgo(2),
    },
    // Restaurant 2 Order (Strictly Isolated Tenant)
    {
      id: 'ord-2001',
      orderCode: 'TT-2001',
      trackingToken: 'a1b2c3d4-2001-4a5b-8c9d-000000002001',
      restaurantId: rest2Id,
      tableId: 'tbl-2-1',
      tableNumber: '1',
      orderType: 'DINE_IN',
      customerName: 'Rohit Kushwaha',
      customerPhone: '9794001122',
      status: 'PREPARING',
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      subtotal: 460,
      taxAmount: 23,
      serviceCharge: 23,
      totalAmount: 506,
      notes: '',
      items: [
        {
          id: 'oi-201',
          menuItemId: 'item-201',
          itemName: 'Ghazipur Hara Bhara Kebab',
          quantity: 1,
          unitPrice: 195,
          lineTotal: 195,
          variantName: '6 Pieces',
          addons: [],
          specialInstructions: '',
        },
        {
          id: 'oi-202',
          menuItemId: 'item-202',
          itemName: 'Kadhai Paneer Courtyard',
          quantity: 1,
          unitPrice: 265,
          lineTotal: 265,
          variantName: 'Regular',
          addons: [],
          specialInstructions: '',
        },
      ],
      history: [
        { id: 'h-201', status: 'RECEIVED', changedBy: 'Table 1 QR', createdAt: isoMinsAgo(12) },
        { id: 'h-202', status: 'PREPARING', changedBy: 'Ananya Verma', createdAt: isoMinsAgo(7) },
      ],
      createdAt: isoMinsAgo(12),
      updatedAt: isoMinsAgo(7),
    },
  ];

  return {
    restaurants,
    categories,
    menuItems,
    tables,
    staff,
    orders,
    plans,
  };
}
