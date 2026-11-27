-- ============================================================================
-- TABLETAP — Multi-Restaurant Management & QR Ordering SaaS
-- Complete PostgreSQL / Supabase Schema + Row Level Security (RLS) Migration
-- Free-tier compatible (Supabase Auth + Postgres + Realtime + Storage)
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. SUBSCRIPTION PLANS (SaaS Catalog — billing gateway added later)
-- ----------------------------------------------------------------------------
create table if not exists public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  monthly_price_inr numeric(10,2) not null default 0,
  max_tables integer not null default 10,
  max_staff integer not null default 5,
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.subscription_plans (code, name, monthly_price_inr, max_tables, max_staff, features)
values
  ('starter_free', 'Starter Free', 0, 12, 5, '["QR Digital Menu", "Live Kitchen Display", "Cash/Manual Order Tracking", "Basic Sales CSV Export"]'::jsonb),
  ('growth', 'Growth Dining', 999, 40, 20, '["Unlimited Menu Items", "Waiter Floor Console", "Staff Role Permissions", "UPI & WhatsApp Ready"]'::jsonb),
  ('pro_chain', 'Multi-Outlet Pro', 2499, 150, 75, '["Multi-Outlet Isolation", "Priority Support", "Custom Branded QR Tents", "Advanced Reports"]'::jsonb)
on conflict (code) do nothing;

-- ----------------------------------------------------------------------------
-- 2. PROFILES (Linked 1-to-1 with auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  phone text,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 3. RESTAURANTS (Tenant Root Entity)
-- ----------------------------------------------------------------------------
create table if not exists public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  tagline text,
  logo_url text,
  address text,
  city text,
  phone text,
  email text,
  owner_id uuid references public.profiles(id) on delete set null,
  subscription_plan_id uuid references public.subscription_plans(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. RESTAURANT MEMBERS (Staff & Role-Based Access per Tenant)
-- ----------------------------------------------------------------------------
create table if not exists public.restaurant_members (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  role text not null check (role in ('owner', 'manager', 'kitchen', 'waiter')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, email)
);

-- ----------------------------------------------------------------------------
-- 5. RESTAURANT SETTINGS (Taxes, Charges, Future Payment/WhatsApp Flags)
-- ----------------------------------------------------------------------------
create table if not exists public.restaurant_settings (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null unique references public.restaurants(id) on delete cascade,
  currency_symbol text not null default '₹',
  gst_percent numeric(5,2) not null default 5.00,
  service_charge_percent numeric(5,2) not null default 0.00,
  accept_dine_in boolean not null default true,
  accept_takeaway boolean not null default true,
  cash_payment_enabled boolean not null default true,
  upi_configured boolean not null default false,
  gateway_configured boolean not null default false,
  whatsapp_configured boolean not null default false,
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 6. CATEGORIES
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 7. MENU ITEMS
-- ----------------------------------------------------------------------------
create table if not exists public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  name text not null,
  description text not null default '',
  price numeric(10,2) not null check (price >= 0),
  image_url text,
  is_veg boolean not null default true,
  is_available boolean not null default true,
  prep_time_mins integer not null default 15,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 8. ITEM VARIANTS
-- ----------------------------------------------------------------------------
create table if not exists public.item_variants (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  name text not null,
  price_delta numeric(10,2) not null default 0,
  is_default boolean not null default false
);

-- ----------------------------------------------------------------------------
-- 9. ITEM ADDONS
-- ----------------------------------------------------------------------------
create table if not exists public.item_addons (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  name text not null,
  price numeric(10,2) not null default 0 check (price >= 0)
);

-- ----------------------------------------------------------------------------
-- 10. RESTAURANT TABLES
-- ----------------------------------------------------------------------------
create table if not exists public.restaurant_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_number text not null,
  label text,
  seats integer not null default 4 check (seats > 0),
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'OCCUPIED', 'BILL_REQUESTED')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, table_number)
);

-- ----------------------------------------------------------------------------
-- 11. ORDERS
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null,
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid references public.restaurant_tables(id) on delete set null,
  table_number text,
  order_type text not null default 'DINE_IN' check (order_type in ('DINE_IN', 'TAKEAWAY')),
  customer_name text not null,
  customer_phone text,
  status text not null default 'RECEIVED' check (status in ('RECEIVED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'REJECTED')),
  payment_method text not null default 'CASH' check (payment_method in ('CASH', 'UPI_PENDING', 'ONLINE_PENDING')),
  payment_status text not null default 'PENDING' check (payment_status in ('PENDING', 'PAID')),
  subtotal numeric(10,2) not null default 0,
  tax_amount numeric(10,2) not null default 0,
  service_charge numeric(10,2) not null default 0,
  total_amount numeric(10,2) not null default 0,
  notes text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 12. ORDER ITEMS
-- ----------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10,2) not null,
  line_total numeric(10,2) not null,
  variant_name text,
  addons_json jsonb not null default '[]'::jsonb,
  special_instructions text
);

-- ----------------------------------------------------------------------------
-- 13. ORDER STATUS HISTORY
-- ----------------------------------------------------------------------------
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  status text not null,
  changed_by text,
  note text,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- INDEXES FOR TENANT ISOLATION PERFORMANCE
-- ----------------------------------------------------------------------------
create index if not exists idx_categories_restaurant on public.categories (restaurant_id);
create index if not exists idx_menu_items_restaurant on public.menu_items (restaurant_id, category_id);
create index if not exists idx_tables_restaurant on public.restaurant_tables (restaurant_id);
create index if not exists idx_orders_restaurant_created on public.orders (restaurant_id, created_at desc);
create index if not exists idx_orders_restaurant_status on public.orders (restaurant_id, status);
create index if not exists idx_order_items_order on public.order_items (order_id);
create index if not exists idx_order_history_order on public.order_status_history (order_id);

-- ----------------------------------------------------------------------------
-- HELPER SECURITY FUNCTIONS FOR MULTI-TENANT RLS
-- ----------------------------------------------------------------------------
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_super_admin = true
  );
$$;

create or replace function public.is_restaurant_member(target_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.restaurant_members
    where restaurant_id = target_restaurant_id
      and user_id = auth.uid()
      and is_active = true
  ) or public.is_super_admin();
$$;

create or replace function public.is_restaurant_admin(target_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.restaurant_members
    where restaurant_id = target_restaurant_id
      and user_id = auth.uid()
      and role in ('owner', 'manager')
      and is_active = true
  ) or public.is_super_admin();
$$;

-- ----------------------------------------------------------------------------
-- ENABLE ROW LEVEL SECURITY (RLS) ON ALL 13 TABLES
-- ----------------------------------------------------------------------------
alter table public.subscription_plans enable row level security;
alter table public.profiles enable row level security;
alter table public.restaurants enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.restaurant_settings enable row level security;
alter table public.categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.item_variants enable row level security;
alter table public.item_addons enable row level security;
alter table public.restaurant_tables enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;

-- Subscription plans: readable by all, editable only by super admin
create policy "Plans readable publicly" on public.subscription_plans for select using (true);
create policy "Plans editable by super admin" on public.subscription_plans for all using (public.is_super_admin());

-- Profiles: users read/update own profile; super admins read all
create policy "Users view own profile" on public.profiles for select using (id = auth.uid() or public.is_super_admin());
create policy "Users update own profile" on public.profiles for update using (id = auth.uid());
create policy "Users insert own profile" on public.profiles for insert with check (id = auth.uid());

-- Restaurants: active restaurants publicly viewable for QR menu; edits restricted to owner/admin or super admin
create policy "Active restaurants public read" on public.restaurants for select using (is_active = true or public.is_restaurant_member(id));
create policy "Authenticated users create restaurant" on public.restaurants for insert with check (auth.uid() is not null);
create policy "Admins update own restaurant" on public.restaurants for update using (public.is_restaurant_admin(id));

-- Restaurant members: strictly isolated to restaurant members / admins
create policy "Members view own restaurant staff" on public.restaurant_members for select using (public.is_restaurant_member(restaurant_id));
create policy "Admins manage restaurant staff" on public.restaurant_members for all using (public.is_restaurant_admin(restaurant_id));

-- Settings: public read for GST calculation on QR menu; admin write
create policy "Settings public read" on public.restaurant_settings for select using (true);
create policy "Admins manage settings" on public.restaurant_settings for all using (public.is_restaurant_admin(restaurant_id));

-- Categories, Menu Items, Variants, Add-ons: public read for active QR menus, admin write
create policy "Categories public read" on public.categories for select using (true);
create policy "Categories admin write" on public.categories for all using (public.is_restaurant_admin(restaurant_id));

create policy "Menu items public read" on public.menu_items for select using (true);
create policy "Menu items admin write" on public.menu_items for all using (public.is_restaurant_admin(restaurant_id));

create policy "Variants public read" on public.item_variants for select using (true);
create policy "Variants admin write" on public.item_variants for all using (public.is_restaurant_admin(restaurant_id));

create policy "Addons public read" on public.item_addons for select using (true);
create policy "Addons admin write" on public.item_addons for all using (public.is_restaurant_admin(restaurant_id));

-- Tables: public read (so QR links resolve table_number), staff/admin update
create policy "Tables public read" on public.restaurant_tables for select using (true);
create policy "Tables staff update" on public.restaurant_tables for update using (public.is_restaurant_member(restaurant_id));
create policy "Tables admin write" on public.restaurant_tables for all using (public.is_restaurant_admin(restaurant_id));

-- Orders, Order Items, Status History:
-- Customers can place orders (insert) and track orders by ID; staff can view/manage ONLY their restaurant's orders.
create policy "Public create order for active restaurant" on public.orders for insert
  with check (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true));
create policy "Staff view restaurant orders" on public.orders for select
  using (public.is_restaurant_member(restaurant_id));
create policy "Staff update restaurant orders" on public.orders for update
  using (public.is_restaurant_member(restaurant_id));

create policy "Public insert order items" on public.order_items for insert
  with check (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true));
create policy "Staff view order items" on public.order_items for select
  using (public.is_restaurant_member(restaurant_id));

create policy "Public insert initial status history" on public.order_status_history for insert
  with check (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true));
create policy "Staff view order history" on public.order_status_history for select
  using (public.is_restaurant_member(restaurant_id));

-- ----------------------------------------------------------------------------
-- ENABLE SUPABASE REALTIME FOR LIVE KDS & ORDER TRACKING
-- ----------------------------------------------------------------------------
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.order_status_history;
alter publication supabase_realtime add table public.restaurant_tables;

-- ----------------------------------------------------------------------------
-- STORAGE BUCKET FOR MENU FOOD IMAGES (Free Tier: 1GB)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

create policy "Menu images public read" on storage.objects
  for select using (bucket_id = 'menu-images');
create policy "Authenticated staff upload menu images" on storage.objects
  for insert with check (bucket_id = 'menu-images' and auth.uid() is not null);
