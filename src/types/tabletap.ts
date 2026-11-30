export type UserRole = 'super_admin' | 'owner' | 'manager' | 'kitchen' | 'waiter' | 'customer';

export type StaffRole = 'owner' | 'manager' | 'kitchen' | 'waiter';

export type OrderStatus =
  | 'RECEIVED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'CANCELLED'
  | 'REJECTED';

export type OrderType = 'DINE_IN' | 'TAKEAWAY';

export type PaymentMethod = 'CASH' | 'UPI_PENDING' | 'ONLINE_PENDING';

export type PaymentStatus = 'PENDING' | 'PAID';

export type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'BILL_REQUESTED';

export type AppWorkspace =
  | 'customer'
  | 'kitchen'
  | 'waiter'
  | 'admin'
  | 'super_admin'
  | 'auth';

export type AdminTab =
  | 'overview'
  | 'menu'
  | 'tables'
  | 'orders'
  | 'staff'
  | 'reports'
  | 'settings';

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  monthlyPriceInr: number;
  maxTables: number;
  maxStaff: number;
  features: string[];
  isActive: boolean;
}

export interface RestaurantSettings {
  restaurantId: string;
  currencySymbol: string;
  gstPercent: number;
  serviceChargePercent: number;
  acceptDineIn: boolean;
  acceptTakeaway: boolean;
  cashPaymentEnabled: boolean;
  upiConfigured: boolean;
  gatewayConfigured: boolean;
  whatsappConfigured: boolean;
}

export interface Restaurant {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  logoUrl?: string;
  address: string;
  city: string;
  phone: string;
  email: string;
  ownerName: string;
  planCode: string;
  isActive: boolean;
  createdAt: string;
  settings: RestaurantSettings;
}

export interface Category {
  id: string;
  restaurantId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}

export interface ItemVariant {
  id: string;
  name: string;
  priceDelta: number;
  isDefault?: boolean;
}

export interface ItemAddon {
  id: string;
  name: string;
  price: number;
}

export interface MenuItem {
  id: string;
  restaurantId: string;
  categoryId: string;
  name: string;
  description: string;
  price: number;
  imageUrl: string;
  isVeg: boolean;
  isAvailable: boolean;
  prepTimeMins: number;
  variants: ItemVariant[];
  addons: ItemAddon[];
}

export interface RestaurantTable {
  id: string;
  restaurantId: string;
  tableNumber: string;
  label: string;
  seats: number;
  status: TableStatus;
  isActive: boolean;
}

export interface StaffMember {
  id: string;
  restaurantId: string;
  fullName: string;
  email: string;
  phone: string;
  role: StaffRole;
  isActive: boolean;
  createdAt: string;
}

export interface CartItem {
  cartLineId: string;
  menuItemId: string;
  itemName: string;
  basePrice: number;
  quantity: number;
  variant: ItemVariant | null;
  addons: ItemAddon[];
  specialInstructions: string;
  isVeg: boolean;
}

export interface OrderItem {
  id: string;
  menuItemId: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  variantName: string | null;
  addons: { name: string; price: number }[];
  specialInstructions: string;
}

export interface OrderStatusHistoryEntry {
  id: string;
  status: OrderStatus;
  changedBy: string;
  note?: string;
  createdAt: string;
}

export interface Order {
  id: string;
  orderCode: string;
  trackingToken?: string;
  restaurantId: string;
  tableId: string | null;
  tableNumber: string | null;
  orderType: OrderType;
  customerName: string;
  customerPhone: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotal: number;
  taxAmount: number;
  serviceCharge: number;
  totalAmount: number;
  notes: string;
  rejectionReason?: string;
  items: OrderItem[];
  history: OrderStatusHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface SessionUser {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  restaurantId: string | null;
  isCloudSession: boolean;
}

export interface TableTapState {
  restaurants: Restaurant[];
  categories: Category[];
  menuItems: MenuItem[];
  tables: RestaurantTable[];
  staff: StaffMember[];
  orders: Order[];
  plans: SubscriptionPlan[];
}
