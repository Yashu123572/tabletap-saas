-- ============================================================================
-- TABLETAP — Multi-Restaurant Management & QR Ordering SaaS
-- Complete PostgreSQL / Supabase Schema + Multi-Tenant RLS + Secure RPCs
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
-- 11. ORDERS (with secure customer tracking_token & CANCELLED status support)
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_code text not null,
  tracking_token uuid not null default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_id uuid references public.restaurant_tables(id) on delete set null,
  table_number text,
  order_type text not null default 'DINE_IN' check (order_type in ('DINE_IN', 'TAKEAWAY')),
  customer_name text not null,
  customer_phone text,
  status text not null default 'RECEIVED' check (status in ('RECEIVED', 'ACCEPTED', 'PREPARING', 'READY', 'SERVED', 'CANCELLED', 'REJECTED')),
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

-- Safe idempotent upgrade if orders table already existed without tracking_token
alter table public.orders add column if not exists tracking_token uuid not null default gen_random_uuid();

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
create index if not exists idx_orders_tracking_token on public.orders (id, tracking_token);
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
-- AUTO-LINK INVITED STAFF ACCOUNTS WHEN THEY SIGN UP VIA SUPABASE AUTH
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    lower(new.email)
  )
  on conflict (id) do nothing;

  update public.restaurant_members
  set user_id = new.id
  where lower(email) = lower(new.email)
    and user_id is null;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 1: ONBOARD NEW RESTAURANT WORKSPACE (Resolves RLS Bootstrap)
-- ----------------------------------------------------------------------------
create or replace function public.create_restaurant_workspace(
  p_owner_name text,
  p_restaurant_name text,
  p_slug text,
  p_city text,
  p_address text default '',
  p_phone text default ''
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_plan_id uuid;
  v_rest_id uuid;
  v_cat_starters uuid;
  v_cat_mains uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required to create a restaurant workspace';
  end if;

  select email into v_email from auth.users where id = v_uid;

  insert into public.profiles (id, full_name, email, phone)
  values (v_uid, p_owner_name, lower(v_email), nullif(p_phone, ''))
  on conflict (id) do update
    set full_name = excluded.full_name,
        phone = coalesce(excluded.phone, public.profiles.phone),
        updated_at = now();

  select id into v_plan_id from public.subscription_plans where code = 'starter_free' limit 1;

  insert into public.restaurants (slug, name, tagline, address, city, phone, email, owner_id, subscription_plan_id, is_active)
  values (
    p_slug,
    p_restaurant_name,
    'Freshly prepared dining in ' || p_city,
    nullif(p_address, ''),
    p_city,
    nullif(p_phone, ''),
    lower(v_email),
    v_uid,
    v_plan_id,
    true
  )
  returning id into v_rest_id;

  insert into public.restaurant_members (restaurant_id, user_id, full_name, email, phone, role, is_active)
  values (v_rest_id, v_uid, p_owner_name, lower(v_email), nullif(p_phone, ''), 'owner', true);

  insert into public.restaurant_settings (restaurant_id)
  values (v_rest_id);

  insert into public.categories (restaurant_id, name, sort_order) values (v_rest_id, 'Starters', 1) returning id into v_cat_starters;
  insert into public.categories (restaurant_id, name, sort_order) values (v_rest_id, 'Main Course', 2) returning id into v_cat_mains;
  insert into public.categories (restaurant_id, name, sort_order) values
    (v_rest_id, 'Indian Breads', 3),
    (v_rest_id, 'Rice and Biryani', 4),
    (v_rest_id, 'Beverages', 5),
    (v_rest_id, 'Desserts', 6);

  insert into public.menu_items (restaurant_id, category_id, name, description, price, is_veg, is_available, prep_time_mins)
  values
    (v_rest_id, v_cat_starters, 'House Paneer Tikka', 'Sample starter dish — edit name, photo and price anytime.', 220, true, true, 14),
    (v_rest_id, v_cat_mains, 'Signature Masala Curry', 'Sample main course — edit name, photo and price anytime.', 260, true, true, 16);

  insert into public.restaurant_tables (restaurant_id, table_number, label, seats)
  values
    (v_rest_id, '1', 'Main Hall', 4),
    (v_rest_id, '2', 'Main Hall', 4),
    (v_rest_id, '3', 'Window View', 4),
    (v_rest_id, '4', 'Family Booth', 6);

  return v_rest_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 2: SERVER-PRICED PUBLIC ORDER CREATION (Prevents Price Tampering)
-- ----------------------------------------------------------------------------
create or replace function public.place_public_order(
  p_restaurant_id uuid,
  p_order_type text,
  p_table_number text,
  p_customer_name text,
  p_customer_phone text,
  p_payment_method text,
  p_notes text,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rest record;
  v_settings record;
  v_table_id uuid;
  v_order_id uuid;
  v_order_code text;
  v_token uuid := gen_random_uuid();
  v_subtotal numeric(10,2) := 0;
  v_tax numeric(10,2) := 0;
  v_service numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_menu record;
  v_variant_name text;
  v_variant_delta numeric(10,2);
  v_addons_total numeric(10,2);
  v_addons_out jsonb;
  v_addon_id uuid;
  v_addon record;
  v_unit_price numeric(10,2);
  v_qty integer;
  v_line_total numeric(10,2);
begin
  select id, is_active into v_rest from public.restaurants where id = p_restaurant_id;
  if not found or not v_rest.is_active then
    raise exception 'Restaurant is not currently accepting orders';
  end if;

  if coalesce(trim(p_customer_name), '') = '' then
    raise exception 'Customer name is required';
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must include at least one menu item';
  end if;

  select * into v_settings from public.restaurant_settings where restaurant_id = p_restaurant_id;

  if p_order_type = 'DINE_IN' and nullif(trim(p_table_number), '') is not null then
    select id into v_table_id
    from public.restaurant_tables
    where restaurant_id = p_restaurant_id and table_number = trim(p_table_number)
    limit 1;
  end if;

  v_order_code := 'TT-' || lpad((floor(random() * 9000 + 1000))::int::text, 4, '0');

  insert into public.orders (
    order_code, tracking_token, restaurant_id, table_id, table_number,
    order_type, customer_name, customer_phone, status, payment_method,
    payment_status, notes
  )
  values (
    v_order_code, v_token, p_restaurant_id, v_table_id,
    case when p_order_type = 'DINE_IN' then nullif(trim(p_table_number), '') else null end,
    case when p_order_type = 'TAKEAWAY' then 'TAKEAWAY' else 'DINE_IN' end,
    trim(p_customer_name),
    nullif(trim(p_customer_phone), ''),
    'RECEIVED',
    'CASH',
    'PENDING',
    nullif(trim(p_notes), '')
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := greatest(1, coalesce((v_item->>'quantity')::integer, 1));
    select id, name, price, is_available into v_menu
    from public.menu_items
    where id = (v_item->>'menuItemId')::uuid and restaurant_id = p_restaurant_id;

    if not found or not v_menu.is_available then
      raise exception 'One or more dishes are unavailable';
    end if;

    v_variant_name := null;
    v_variant_delta := 0;
    if nullif(v_item->>'variantId', '') is not null then
      select name, price_delta into v_variant_name, v_variant_delta
      from public.item_variants
      where id = (v_item->>'variantId')::uuid and menu_item_id = v_menu.id;
      v_variant_delta := coalesce(v_variant_delta, 0);
    end if;

    v_addons_total := 0;
    v_addons_out := '[]'::jsonb;
    if jsonb_typeof(v_item->'addonIds') = 'array' then
      for v_addon_id in select (value::text)::uuid from jsonb_array_elements_text(v_item->'addonIds')
      loop
        select name, price into v_addon
        from public.item_addons
        where id = v_addon_id and menu_item_id = v_menu.id;
        if found then
          v_addons_total := v_addons_total + v_addon.price;
          v_addons_out := v_addons_out || jsonb_build_array(jsonb_build_object('name', v_addon.name, 'price', v_addon.price));
        end if;
      end loop;
    end if;

    v_unit_price := round(greatest(0, v_menu.price + v_variant_delta + v_addons_total), 2);
    v_line_total := round(v_unit_price * v_qty, 2);
    v_subtotal := round(v_subtotal + v_line_total, 2);

    insert into public.order_items (
      restaurant_id, order_id, menu_item_id, item_name, quantity,
      unit_price, line_total, variant_name, addons_json, special_instructions
    )
    values (
      p_restaurant_id, v_order_id, v_menu.id, v_menu.name, v_qty,
      v_unit_price, v_line_total, v_variant_name, v_addons_out,
      nullif(trim(v_item->>'specialInstructions'), '')
    );
  end loop;

  v_tax := round(v_subtotal * coalesce(v_settings.gst_percent, 5) / 100.0, 2);
  v_service := round(v_subtotal * coalesce(v_settings.service_charge_percent, 0) / 100.0, 2);
  v_total := round(v_subtotal + v_tax + v_service, 2);

  update public.orders
  set subtotal = v_subtotal,
      tax_amount = v_tax,
      service_charge = v_service,
      total_amount = v_total,
      updated_at = now()
  where id = v_order_id;

  insert into public.order_status_history (restaurant_id, order_id, status, changed_by, note)
  values (
    p_restaurant_id,
    v_order_id,
    'RECEIVED',
    case when p_order_type = 'DINE_IN' and nullif(trim(p_table_number), '') is not null
         then 'Table ' || trim(p_table_number) || ' QR'
         else 'Takeaway QR' end,
    'Order submitted via QR menu'
  );

  if v_table_id is not null then
    update public.restaurant_tables set status = 'OCCUPIED' where id = v_table_id;
  end if;

  return jsonb_build_object(
    'orderId', v_order_id,
    'orderCode', v_order_code,
    'trackingToken', v_token,
    'subtotal', v_subtotal,
    'taxAmount', v_tax,
    'serviceCharge', v_service,
    'totalAmount', v_total
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- ATOMIC RPC 3: SECURE CUSTOMER ORDER TRACKING BY TOKEN (No Cross-Guest Leak)
-- ----------------------------------------------------------------------------
create or replace function public.get_order_by_token(p_order_id uuid, p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_items jsonb;
  v_history jsonb;
begin
  select * into v_order
  from public.orders
  where id = p_order_id and tracking_token = p_token;

  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'menuItemId', menu_item_id,
    'itemName', item_name,
    'quantity', quantity,
    'unitPrice', unit_price,
    'lineTotal', line_total,
    'variantName', variant_name,
    'addons', addons_json,
    'specialInstructions', coalesce(special_instructions, '')
  )), '[]'::jsonb)
  into v_items
  from public.order_items
  where order_id = v_order.id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id,
    'status', status,
    'changedBy', coalesce(changed_by, ''),
    'note', note,
    'createdAt', created_at
  ) order by created_at asc), '[]'::jsonb)
  into v_history
  from public.order_status_history
  where order_id = v_order.id;

  return jsonb_build_object(
    'id', v_order.id,
    'orderCode', v_order.order_code,
    'trackingToken', v_order.tracking_token,
    'restaurantId', v_order.restaurant_id,
    'tableId', v_order.table_id,
    'tableNumber', v_order.table_number,
    'orderType', v_order.order_type,
    'customerName', v_order.customer_name,
    'customerPhone', coalesce(v_order.customer_phone, ''),
    'status', v_order.status,
    'paymentMethod', v_order.payment_method,
    'paymentStatus', v_order.payment_status,
    'subtotal', v_order.subtotal,
    'taxAmount', v_order.tax_amount,
    'serviceCharge', v_order.service_charge,
    'totalAmount', v_order.total_amount,
    'notes', coalesce(v_order.notes, ''),
    'rejectionReason', v_order.rejection_reason,
    'items', v_items,
    'history', v_history,
    'createdAt', v_order.created_at,
    'updatedAt', v_order.updated_at
  );
end;
$$;

grant execute on function public.place_public_order(uuid, text, text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.get_order_by_token(uuid, uuid) to anon, authenticated;
grant execute on function public.create_restaurant_workspace(text, text, text, text, text, text) to authenticated;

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

-- Subscription plans
drop policy if exists "Plans readable publicly" on public.subscription_plans;
drop policy if exists "Plans editable by super admin" on public.subscription_plans;
create policy "Plans readable publicly" on public.subscription_plans for select using (true);
create policy "Plans editable by super admin" on public.subscription_plans for all using (public.is_super_admin());

-- Profiles
drop policy if exists "Users view own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;
drop policy if exists "Users insert own profile" on public.profiles;
create policy "Users view own profile" on public.profiles for select using (id = auth.uid() or public.is_super_admin());
create policy "Users update own profile" on public.profiles for update using (id = auth.uid());
create policy "Users insert own profile" on public.profiles for insert with check (id = auth.uid());

-- Restaurants
drop policy if exists "Active restaurants public read" on public.restaurants;
drop policy if exists "Authenticated users create restaurant" on public.restaurants;
drop policy if exists "Admins update own restaurant" on public.restaurants;
create policy "Active restaurants public read" on public.restaurants for select using (is_active = true or public.is_restaurant_member(id));
create policy "Authenticated users create restaurant" on public.restaurants for insert with check (auth.uid() is not null);
create policy "Admins update own restaurant" on public.restaurants for update using (public.is_restaurant_admin(id));

-- Restaurant members
drop policy if exists "Members view own restaurant staff" on public.restaurant_members;
drop policy if exists "Admins manage restaurant staff" on public.restaurant_members;
create policy "Members view own restaurant staff" on public.restaurant_members for select using (user_id = auth.uid() or public.is_restaurant_member(restaurant_id));
create policy "Admins manage restaurant staff" on public.restaurant_members for all using (public.is_restaurant_admin(restaurant_id));

-- Settings
drop policy if exists "Settings public read" on public.restaurant_settings;
drop policy if exists "Admins manage settings" on public.restaurant_settings;
create policy "Settings public read" on public.restaurant_settings for select using (true);
create policy "Admins manage settings" on public.restaurant_settings for all using (public.is_restaurant_admin(restaurant_id));

-- Categories, Menu Items, Variants, Add-ons (public read for live QR menu; admin write)
drop policy if exists "Categories public read" on public.categories;
drop policy if exists "Categories admin write" on public.categories;
create policy "Categories public read" on public.categories for select using (true);
create policy "Categories admin write" on public.categories for all using (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Menu items public read" on public.menu_items;
drop policy if exists "Menu items admin write" on public.menu_items;
create policy "Menu items public read" on public.menu_items for select using (true);
create policy "Menu items admin write" on public.menu_items for all using (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Variants public read" on public.item_variants;
drop policy if exists "Variants admin write" on public.item_variants;
create policy "Variants public read" on public.item_variants for select using (true);
create policy "Variants admin write" on public.item_variants for all using (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Addons public read" on public.item_addons;
drop policy if exists "Addons admin write" on public.item_addons;
create policy "Addons public read" on public.item_addons for select using (true);
create policy "Addons admin write" on public.item_addons for all using (public.is_restaurant_admin(restaurant_id));

-- Tables
drop policy if exists "Tables public read" on public.restaurant_tables;
drop policy if exists "Tables staff update" on public.restaurant_tables;
drop policy if exists "Tables admin write" on public.restaurant_tables;
create policy "Tables public read" on public.restaurant_tables for select using (true);
create policy "Tables staff update" on public.restaurant_tables for update using (public.is_restaurant_member(restaurant_id));
create policy "Tables admin write" on public.restaurant_tables for all using (public.is_restaurant_admin(restaurant_id));

-- Orders, Order Items, Status History:
-- Guests place orders via place_public_order RPC and track via get_order_by_token RPC.
-- Restaurant staff strictly access ONLY their own restaurant's rows.
drop policy if exists "Public create order for active restaurant" on public.orders;
drop policy if exists "Staff view restaurant orders" on public.orders;
drop policy if exists "Staff update restaurant orders" on public.orders;
create policy "Staff view restaurant orders" on public.orders for select using (public.is_restaurant_member(restaurant_id));
create policy "Staff update restaurant orders" on public.orders for update using (public.is_restaurant_member(restaurant_id));

drop policy if exists "Public insert order items" on public.order_items;
drop policy if exists "Staff view order items" on public.order_items;
create policy "Staff view order items" on public.order_items for select using (public.is_restaurant_member(restaurant_id));

drop policy if exists "Public insert initial status history" on public.order_status_history;
drop policy if exists "Staff view order history" on public.order_status_history;
drop policy if exists "Staff insert order history" on public.order_status_history;
create policy "Staff view order history" on public.order_status_history for select using (public.is_restaurant_member(restaurant_id));
create policy "Staff insert order history" on public.order_status_history for insert with check (public.is_restaurant_member(restaurant_id));

-- ----------------------------------------------------------------------------
-- ENABLE SUPABASE REALTIME FOR LIVE MENU + LIVE KDS + FLOOR SYNC
-- ----------------------------------------------------------------------------
do $$
begin
  begin alter publication supabase_realtime add table public.orders; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.order_status_history; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.restaurant_tables; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.menu_items; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.categories; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.item_variants; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.item_addons; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.restaurants; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.restaurant_settings; exception when duplicate_object then null; end;
end $$;

-- ----------------------------------------------------------------------------
-- STORAGE BUCKET FOR MENU FOOD IMAGES & LOGOS (Tenant-Scoped Folder RLS)
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

drop policy if exists "Menu images public read" on storage.objects;
drop policy if exists "Authenticated staff upload menu images" on storage.objects;
create policy "Menu images public read" on storage.objects
  for select using (bucket_id = 'menu-images');
create policy "Restaurant admins upload own images" on storage.objects
  for insert with check (
    bucket_id = 'menu-images'
    and auth.uid() is not null
    and public.is_restaurant_admin((storage.foldername(name))[1]::uuid)
  );
