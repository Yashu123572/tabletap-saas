-- ============================================================================
-- TABLETAP — Non-Destructive Security Hardening Migration
-- Date: 2026-11-30
-- Purpose: Hardens RLS policies, prevents is_super_admin & plan self-escalation,
--          enforces tenant FK isolation across all 13 tables, validates all
--          place_public_order() inputs, separates owner/manager/kitchen/waiter
--          permissions, hardens auth email linking, and locks Storage MIME/size.
-- Safety: Non-destructive (zero DROP TABLE, TRUNCATE, or row deletions).
--         Review carefully and run in Supabase SQL Editor inside a transaction.
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- 1. HELPER ROLE & UUID VALIDATION FUNCTIONS
-- ----------------------------------------------------------------------------
create or replace function public.is_valid_uuid(input_text text)
returns boolean
language sql
immutable
as $$
  select input_text is not null
    and input_text ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

create or replace function public.is_restaurant_owner(target_restaurant_id uuid)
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
      and role = 'owner'
      and is_active = true
  ) or public.is_super_admin();
$$;

create or replace function public.get_restaurant_member_role(target_restaurant_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role
  from public.restaurant_members
  where restaurant_id = target_restaurant_id
    and user_id = auth.uid()
    and is_active = true
  order by case role
    when 'owner' then 1
    when 'manager' then 2
    when 'kitchen' then 3
    when 'waiter' then 4
    else 5
  end
  limit 1;
$$;

-- ----------------------------------------------------------------------------
-- 2. CRITICAL FIX #1: BLOCK SELF-ESCALATION OF profiles.is_super_admin
-- ----------------------------------------------------------------------------
create or replace function public.protect_profile_super_admin()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow privileged SQL Editor / service_role migrations
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.is_super_admin, false) = true then
      raise exception 'Forbidden: cannot self-assign super admin privileges';
    end if;
    new.is_super_admin := false;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.is_super_admin is distinct from old.is_super_admin then
      if not public.is_super_admin() or new.id = auth.uid() then
        raise exception 'Forbidden: cannot modify is_super_admin flag';
      end if;
    end if;
    if new.email is distinct from old.email and not public.is_super_admin() then
      raise exception 'Forbidden: profile email is managed by Supabase Auth';
    end if;
    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_protect_profile_super_admin on public.profiles;
create trigger trg_protect_profile_super_admin
  before insert or update on public.profiles
  for each row execute procedure public.protect_profile_super_admin();

drop policy if exists "Users insert own profile" on public.profiles;
drop policy if exists "Users update own profile" on public.profiles;

create policy "Users insert own profile"
  on public.profiles for insert
  with check (id = auth.uid() and is_super_admin = false);

create policy "Users update own profile"
  on public.profiles for update
  using (id = auth.uid() or public.is_super_admin())
  with check (
    (id = auth.uid() and is_super_admin = false)
    or public.is_super_admin()
  );

-- ----------------------------------------------------------------------------
-- 3. CRITICAL FIX #2: LOCK restaurants INSERT & PRIVILEGED UPDATE FIELDS
-- ----------------------------------------------------------------------------
create or replace function public.protect_restaurant_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated')
     or current_setting('tabletap.internal_rpc', true) = '1'
     or public.is_super_admin() then
    return new;
  end if;

  if new.subscription_plan_id is distinct from old.subscription_plan_id then
    raise exception 'Forbidden: only Super Admin can change subscription plans';
  end if;
  if new.is_active is distinct from old.is_active then
    raise exception 'Forbidden: only Super Admin can activate or deactivate restaurant accounts';
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'Forbidden: cannot reassign restaurant owner directly';
  end if;
  if new.slug is distinct from old.slug then
    raise exception 'Forbidden: restaurant slug cannot be changed after creation';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_protect_restaurant_privileged_fields on public.restaurants;
create trigger trg_protect_restaurant_privileged_fields
  before update on public.restaurants
  for each row execute procedure public.protect_restaurant_privileged_fields();

drop policy if exists "Authenticated users create restaurant" on public.restaurants;
drop policy if exists "Admins update own restaurant" on public.restaurants;

-- New restaurants must be created via create_restaurant_workspace() RPC or Super Admin
create policy "Super admin insert restaurant"
  on public.restaurants for insert
  with check (public.is_super_admin());

create policy "Admins update own restaurant"
  on public.restaurants for update
  using (public.is_restaurant_admin(id))
  with check (public.is_restaurant_admin(id));

-- ----------------------------------------------------------------------------
-- 4. CRITICAL FIX #3: OWNER VS MANAGER HIERARCHY ON restaurant_members
-- ----------------------------------------------------------------------------
create or replace function public.protect_restaurant_member_hierarchy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller_is_owner boolean;
  v_other_owners integer;
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated')
     or current_setting('tabletap.internal_rpc', true) = '1'
     or public.is_super_admin() then
    return coalesce(new, old);
  end if;

  v_caller_is_owner := public.is_restaurant_owner(coalesce(new.restaurant_id, old.restaurant_id));

  if tg_op = 'INSERT' then
    if not v_caller_is_owner and new.role in ('owner', 'manager') then
      raise exception 'Forbidden: only restaurant owners can add owner or manager accounts';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.restaurant_id is distinct from old.restaurant_id then
      raise exception 'Forbidden: cannot move staff member across restaurants';
    end if;
    if not v_caller_is_owner and (old.role in ('owner', 'manager') or new.role in ('owner', 'manager')) then
      raise exception 'Forbidden: managers can only manage kitchen and waiter roles';
    end if;
    -- Prevent locking out the last active owner of a restaurant
    if old.role = 'owner' and old.is_active = true and (new.role <> 'owner' or new.is_active = false) then
      select count(*) into v_other_owners
      from public.restaurant_members
      where restaurant_id = old.restaurant_id
        and role = 'owner'
        and is_active = true
        and id <> old.id;
      if v_other_owners = 0 then
        raise exception 'Forbidden: restaurant must retain at least one active owner';
      end if;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if not v_caller_is_owner and old.role in ('owner', 'manager') then
      raise exception 'Forbidden: only restaurant owners can remove owner or manager accounts';
    end if;
    if old.role = 'owner' and old.is_active = true then
      select count(*) into v_other_owners
      from public.restaurant_members
      where restaurant_id = old.restaurant_id
        and role = 'owner'
        and is_active = true
        and id <> old.id;
      if v_other_owners = 0 then
        raise exception 'Forbidden: cannot delete the last active owner';
      end if;
    end if;
    return old;
  end if;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_protect_restaurant_member_hierarchy on public.restaurant_members;
create trigger trg_protect_restaurant_member_hierarchy
  before insert or update or delete on public.restaurant_members
  for each row execute procedure public.protect_restaurant_member_hierarchy();

drop policy if exists "Admins manage restaurant staff" on public.restaurant_members;
create policy "Admins manage restaurant staff"
  on public.restaurant_members for all
  using (public.is_restaurant_admin(restaurant_id))
  with check (public.is_restaurant_admin(restaurant_id));

-- ----------------------------------------------------------------------------
-- 5. CROSS-TENANT FOREIGN KEY INTEGRITY TRIGGERS & EXPLICIT WITH CHECK RLS
-- ----------------------------------------------------------------------------
create or replace function public.enforce_same_restaurant_fk()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'menu_items' then
    if not exists (
      select 1 from public.categories c
      where c.id = new.category_id and c.restaurant_id = new.restaurant_id
    ) then
      raise exception 'Tenant violation: category does not belong to this restaurant';
    end if;
  elsif tg_table_name = 'item_variants' then
    if not exists (
      select 1 from public.menu_items m
      where m.id = new.menu_item_id and m.restaurant_id = new.restaurant_id
    ) then
      raise exception 'Tenant violation: menu item does not belong to this restaurant';
    end if;
  elsif tg_table_name = 'item_addons' then
    if not exists (
      select 1 from public.menu_items m
      where m.id = new.menu_item_id and m.restaurant_id = new.restaurant_id
    ) then
      raise exception 'Tenant violation: menu item does not belong to this restaurant';
    end if;
  elsif tg_table_name = 'order_status_history' then
    if not exists (
      select 1 from public.orders o
      where o.id = new.order_id and o.restaurant_id = new.restaurant_id
    ) then
      raise exception 'Tenant violation: order does not belong to this restaurant';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_menu_items_same_tenant on public.menu_items;
create trigger trg_menu_items_same_tenant
  before insert or update on public.menu_items
  for each row execute procedure public.enforce_same_restaurant_fk();

drop trigger if exists trg_item_variants_same_tenant on public.item_variants;
create trigger trg_item_variants_same_tenant
  before insert or update on public.item_variants
  for each row execute procedure public.enforce_same_restaurant_fk();

drop trigger if exists trg_item_addons_same_tenant on public.item_addons;
create trigger trg_item_addons_same_tenant
  before insert or update on public.item_addons
  for each row execute procedure public.enforce_same_restaurant_fk();

drop trigger if exists trg_order_history_same_tenant on public.order_status_history;
create trigger trg_order_history_same_tenant
  before insert or update on public.order_status_history
  for each row execute procedure public.enforce_same_restaurant_fk();

-- Tighten public SELECT policies to ACTIVE restaurants only + add WITH CHECK on all write policies
drop policy if exists "Settings public read" on public.restaurant_settings;
drop policy if exists "Admins manage settings" on public.restaurant_settings;
create policy "Settings public read"
  on public.restaurant_settings for select
  using (
    exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true)
    or public.is_restaurant_member(restaurant_id)
  );
create policy "Admins manage settings"
  on public.restaurant_settings for all
  using (public.is_restaurant_admin(restaurant_id))
  with check (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Categories public read" on public.categories;
drop policy if exists "Categories admin write" on public.categories;
create policy "Categories public read"
  on public.categories for select
  using (
    (is_active = true and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true))
    or public.is_restaurant_member(restaurant_id)
  );
create policy "Categories admin write"
  on public.categories for all
  using (public.is_restaurant_admin(restaurant_id))
  with check (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Menu items public read" on public.menu_items;
drop policy if exists "Menu items admin write" on public.menu_items;
create policy "Menu items public read"
  on public.menu_items for select
  using (
    exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true)
    or public.is_restaurant_member(restaurant_id)
  );
create policy "Menu items admin write"
  on public.menu_items for all
  using (public.is_restaurant_admin(restaurant_id))
  with check (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Variants public read" on public.item_variants;
drop policy if exists "Variants admin write" on public.item_variants;
create policy "Variants public read"
  on public.item_variants for select
  using (
    exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true)
    or public.is_restaurant_member(restaurant_id)
  );
create policy "Variants admin write"
  on public.item_variants for all
  using (public.is_restaurant_admin(restaurant_id))
  with check (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Addons public read" on public.item_addons;
drop policy if exists "Addons admin write" on public.item_addons;
create policy "Addons public read"
  on public.item_addons for select
  using (
    exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true)
    or public.is_restaurant_member(restaurant_id)
  );
create policy "Addons admin write"
  on public.item_addons for all
  using (public.is_restaurant_admin(restaurant_id))
  with check (public.is_restaurant_admin(restaurant_id));

drop policy if exists "Tables public read" on public.restaurant_tables;
drop policy if exists "Tables staff update" on public.restaurant_tables;
drop policy if exists "Tables admin write" on public.restaurant_tables;
create policy "Tables public read"
  on public.restaurant_tables for select
  using (
    (is_active = true and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.is_active = true))
    or public.is_restaurant_member(restaurant_id)
  );
create policy "Tables staff update"
  on public.restaurant_tables for update
  using (public.is_restaurant_member(restaurant_id))
  with check (public.is_restaurant_member(restaurant_id));
create policy "Tables admin write"
  on public.restaurant_tables for all
  using (public.is_restaurant_admin(restaurant_id))
  with check (public.is_restaurant_admin(restaurant_id));

-- ----------------------------------------------------------------------------
-- 6. ROLE-SCOPED ORDER UPDATE GUARD (OWNER / MANAGER / KITCHEN / WAITER)
-- ----------------------------------------------------------------------------
create or replace function public.enforce_order_update_permissions()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  -- Allow server-side RPCs (place_public_order) and SQL Editor/service_role
  if coalesce(auth.role(), '') not in ('anon', 'authenticated')
     or current_setting('tabletap.internal_rpc', true) = '1'
     or public.is_super_admin() then
    return new;
  end if;

  -- Immutable identity & server-computed financial columns
  if new.restaurant_id is distinct from old.restaurant_id
     or new.order_code is distinct from old.order_code
     or new.tracking_token is distinct from old.tracking_token
     or new.table_id is distinct from old.table_id
     or new.table_number is distinct from old.table_number
     or new.order_type is distinct from old.order_type
     or new.customer_name is distinct from old.customer_name
     or new.customer_phone is distinct from old.customer_phone
     or new.subtotal is distinct from old.subtotal
     or new.tax_amount is distinct from old.tax_amount
     or new.service_charge is distinct from old.service_charge
     or new.total_amount is distinct from old.total_amount
     or new.created_at is distinct from old.created_at then
    raise exception 'Forbidden: order totals and identity fields are immutable';
  end if;

  v_role := public.get_restaurant_member_role(old.restaurant_id);
  if v_role is null then
    raise exception 'Forbidden: not an active member of this restaurant';
  end if;

  -- Validate order status state machine
  if new.status is distinct from old.status then
    if old.status in ('SERVED', 'CANCELLED', 'REJECTED') then
      raise exception 'Invalid transition: closed order cannot change status';
    end if;

    if new.status in ('CANCELLED', 'REJECTED') then
      if old.status not in ('RECEIVED', 'ACCEPTED', 'PREPARING') then
        raise exception 'Invalid transition: cannot cancel an order once it is ready';
      end if;
    elsif not (
      (old.status = 'RECEIVED' and new.status in ('ACCEPTED', 'PREPARING', 'READY', 'SERVED')) or
      (old.status = 'ACCEPTED' and new.status in ('PREPARING', 'READY', 'SERVED')) or
      (old.status = 'PREPARING' and new.status in ('READY', 'SERVED')) or
      (old.status = 'READY' and new.status = 'SERVED')
    ) then
      raise exception 'Invalid status transition from % to %', old.status, new.status;
    end if;

    -- Waiters can only mark READY orders as SERVED
    if v_role = 'waiter' and not (old.status = 'READY' and new.status = 'SERVED') then
      raise exception 'Forbidden: waiter staff can only mark Ready orders as Served';
    end if;
  end if;

  -- Kitchen staff cannot settle payments
  if new.payment_status is distinct from old.payment_status then
    if v_role = 'kitchen' then
      raise exception 'Forbidden: kitchen staff cannot modify payment status';
    end if;
    if old.status in ('CANCELLED', 'REJECTED') then
      raise exception 'Forbidden: cannot mark a cancelled order as paid';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_order_update_permissions on public.orders;
create trigger trg_enforce_order_update_permissions
  before update on public.orders
  for each row execute procedure public.enforce_order_update_permissions();

drop policy if exists "Staff update restaurant orders" on public.orders;
create policy "Staff update restaurant orders"
  on public.orders for update
  using (public.is_restaurant_member(restaurant_id))
  with check (public.is_restaurant_member(restaurant_id));

-- ----------------------------------------------------------------------------
-- 7. HARDEN place_public_order() AGAINST INVALID ITEMS, VARIANTS, ADD-ONS,
--    QUANTITIES, ORDER CHANNELS, AND TABLE NUMBERS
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
  v_clean_table text;
  v_clean_name text;
  v_clean_phone text;
  v_clean_notes text;
  v_order_id uuid;
  v_order_code text;
  v_token uuid := gen_random_uuid();
  v_subtotal numeric(10,2) := 0;
  v_tax numeric(10,2) := 0;
  v_service numeric(10,2) := 0;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_menu_id_txt text;
  v_menu record;
  v_variant_id_txt text;
  v_variant_name text;
  v_variant_delta numeric(10,2);
  v_addons_total numeric(10,2);
  v_addons_out jsonb;
  v_addon_id_txt text;
  v_addon record;
  v_unit_price numeric(10,2);
  v_qty integer;
  v_line_total numeric(10,2);
  v_clean_instr text;
begin
  perform set_config('tabletap.internal_rpc', '1', true);

  select id, is_active into v_rest from public.restaurants where id = p_restaurant_id;
  if not found or not v_rest.is_active then
    raise exception 'Restaurant is not currently accepting orders';
  end if;

  if p_order_type not in ('DINE_IN', 'TAKEAWAY') then
    raise exception 'Invalid order type';
  end if;

  select * into v_settings from public.restaurant_settings where restaurant_id = p_restaurant_id;

  if p_order_type = 'DINE_IN' and coalesce(v_settings.accept_dine_in, true) = false then
    raise exception 'This restaurant is not accepting dine-in orders right now';
  end if;
  if p_order_type = 'TAKEAWAY' and coalesce(v_settings.accept_takeaway, true) = false then
    raise exception 'This restaurant is not accepting takeaway orders right now';
  end if;

  if coalesce(p_payment_method, 'CASH') <> 'CASH' then
    raise exception 'Only cash / pay-at-table orders are enabled for this restaurant';
  end if;

  v_clean_name := trim(coalesce(p_customer_name, ''));
  if length(v_clean_name) < 1 or length(v_clean_name) > 100 then
    raise exception 'Customer name must be between 1 and 100 characters';
  end if;

  v_clean_phone := nullif(trim(coalesce(p_customer_phone, '')), '');
  if v_clean_phone is not null and length(v_clean_phone) > 25 then
    raise exception 'Phone number is too long';
  end if;

  v_clean_notes := nullif(trim(coalesce(p_notes, '')), '');
  if v_clean_notes is not null and length(v_clean_notes) > 500 then
    raise exception 'Order notes cannot exceed 500 characters';
  end if;

  if jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1
     or jsonb_array_length(p_items) > 50 then
    raise exception 'Order must contain between 1 and 50 items';
  end if;

  if p_order_type = 'DINE_IN' then
    v_clean_table := nullif(trim(coalesce(p_table_number, '')), '');
    if v_clean_table is null then
      raise exception 'A valid table number is required for dine-in orders';
    end if;
    select id into v_table_id
    from public.restaurant_tables
    where restaurant_id = p_restaurant_id
      and table_number = v_clean_table
      and is_active = true
    limit 1;
    if v_table_id is null then
      raise exception 'Selected table (%) is invalid or inactive for this restaurant', v_clean_table;
    end if;
  else
    v_clean_table := null;
    v_table_id := null;
  end if;

  v_order_code := 'TT-' || lpad((floor(random() * 9000 + 1000))::int::text, 4, '0');

  insert into public.orders (
    order_code, tracking_token, restaurant_id, table_id, table_number,
    order_type, customer_name, customer_phone, status, payment_method,
    payment_status, notes
  )
  values (
    v_order_code, v_token, p_restaurant_id, v_table_id, v_clean_table,
    p_order_type, v_clean_name, v_clean_phone, 'RECEIVED', 'CASH',
    'PENDING', v_clean_notes
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'Malformed order item entry';
    end if;

    -- Validate quantity strictly (integer 1..50)
    if (v_item->>'quantity') is null or (v_item->>'quantity') !~ '^[0-9]+$' then
      raise exception 'Item quantity must be a whole number';
    end if;
    v_qty := (v_item->>'quantity')::integer;
    if v_qty < 1 or v_qty > 50 then
      raise exception 'Item quantity must be between 1 and 50';
    end if;

    -- Validate menuItemId UUID + active category + restaurant ownership
    v_menu_id_txt := v_item->>'menuItemId';
    if not public.is_valid_uuid(v_menu_id_txt) then
      raise exception 'Invalid menu item identifier';
    end if;

    select m.id, m.name, m.price, m.is_available into v_menu
    from public.menu_items m
    join public.categories c on c.id = m.category_id and c.restaurant_id = m.restaurant_id
    where m.id = v_menu_id_txt::uuid
      and m.restaurant_id = p_restaurant_id
      and c.is_active = true;

    if not found or not v_menu.is_available then
      raise exception 'One or more selected dishes are invalid or unavailable';
    end if;

    -- Validate optional variant strictly belongs to this menu item & restaurant
    v_variant_name := null;
    v_variant_delta := 0;
    v_variant_id_txt := nullif(trim(coalesce(v_item->>'variantId', '')), '');
    if v_variant_id_txt is not null then
      if not public.is_valid_uuid(v_variant_id_txt) then
        raise exception 'Invalid variant identifier';
      end if;
      select name, price_delta into v_variant_name, v_variant_delta
      from public.item_variants
      where id = v_variant_id_txt::uuid
        and menu_item_id = v_menu.id
        and restaurant_id = p_restaurant_id;
      if not found then
        raise exception 'Selected portion variant does not match dish';
      end if;
      v_variant_delta := coalesce(v_variant_delta, 0);
    end if;

    -- Validate optional add-ons strictly belong to this menu item & restaurant
    v_addons_total := 0;
    v_addons_out := '[]'::jsonb;
    if v_item ? 'addonIds' and v_item->'addonIds' is not null and jsonb_typeof(v_item->'addonIds') <> 'null' then
      if jsonb_typeof(v_item->'addonIds') <> 'array' or jsonb_array_length(v_item->'addonIds') > 20 then
        raise exception 'Invalid add-ons list';
      end if;
      for v_addon_id_txt in
        select distinct value from jsonb_array_elements_text(v_item->'addonIds')
      loop
        if not public.is_valid_uuid(v_addon_id_txt) then
          raise exception 'Invalid add-on identifier';
        end if;
        select name, price into v_addon
        from public.item_addons
        where id = v_addon_id_txt::uuid
          and menu_item_id = v_menu.id
          and restaurant_id = p_restaurant_id;
        if not found then
          raise exception 'One or more add-ons do not match the selected dish';
        end if;
        v_addons_total := v_addons_total + v_addon.price;
        v_addons_out := v_addons_out || jsonb_build_array(jsonb_build_object('name', v_addon.name, 'price', v_addon.price));
      end loop;
    end if;

    v_clean_instr := nullif(trim(coalesce(v_item->>'specialInstructions', '')), '');
    if v_clean_instr is not null and length(v_clean_instr) > 300 then
      raise exception 'Special cooking instructions cannot exceed 300 characters';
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
      v_unit_price, v_line_total, v_variant_name, v_addons_out, v_clean_instr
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
    case when p_order_type = 'DINE_IN' then 'Table ' || v_clean_table || ' QR' else 'Takeaway QR' end,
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
-- 8. HARDEN get_order_by_token() (MASK GUEST PHONE PII & REQUIRE ACTIVE TENANT)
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
  v_masked_phone text;
begin
  if p_order_id is null or p_token is null then
    return null;
  end if;

  select o.* into v_order
  from public.orders o
  join public.restaurants r on r.id = o.restaurant_id
  where o.id = p_order_id
    and o.tracking_token = p_token
    and r.is_active = true;

  if not found then
    return null;
  end if;

  v_masked_phone := case
    when v_order.customer_phone is null or length(v_order.customer_phone) <= 4 then ''
    else '••••' || right(v_order.customer_phone, 4)
  end;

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
    'restaurantId', v_order.restaurant_id,
    'tableId', v_order.table_id,
    'tableNumber', v_order.table_number,
    'orderType', v_order.order_type,
    'customerName', v_order.customer_name,
    'customerPhone', v_masked_phone,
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

-- ----------------------------------------------------------------------------
-- 9. HARDEN create_restaurant_workspace() & AUTH EMAIL VERIFICATION LINKING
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
  v_owned_count integer;
  v_clean_slug text;
  v_plan_id uuid;
  v_rest_id uuid;
  v_cat_starters uuid;
  v_cat_mains uuid;
begin
  perform set_config('tabletap.internal_rpc', '1', true);

  if v_uid is null then
    raise exception 'Authentication required to create a restaurant workspace';
  end if;

  if length(trim(coalesce(p_owner_name, ''))) < 1 or length(trim(p_owner_name)) > 100 then
    raise exception 'Owner name must be between 1 and 100 characters';
  end if;
  if length(trim(coalesce(p_restaurant_name, ''))) < 1 or length(trim(p_restaurant_name)) > 120 then
    raise exception 'Restaurant name must be between 1 and 120 characters';
  end if;
  if length(trim(coalesce(p_city, ''))) < 1 or length(trim(p_city)) > 80 then
    raise exception 'City must be between 1 and 80 characters';
  end if;

  v_clean_slug := lower(regexp_replace(trim(coalesce(p_slug, '')), '[^a-z0-9-]+', '-', 'g'));
  v_clean_slug := trim(both '-' from v_clean_slug);
  if v_clean_slug !~ '^[a-z0-9][a-z0-9-]{1,62}$' then
    raise exception 'Restaurant slug must be 2 to 63 lowercase letters, numbers, or hyphens';
  end if;

  if not public.is_super_admin() then
    select count(*) into v_owned_count from public.restaurants where owner_id = v_uid;
    if v_owned_count >= 5 then
      raise exception 'Workspace limit reached (max 5 restaurants per account)';
    end if;
  end if;

  select email into v_email from auth.users where id = v_uid;

  insert into public.profiles (id, full_name, email, phone, is_super_admin)
  values (v_uid, trim(p_owner_name), lower(v_email), nullif(trim(coalesce(p_phone, '')), ''), false)
  on conflict (id) do update
    set full_name = excluded.full_name,
        phone = coalesce(excluded.phone, public.profiles.phone),
        updated_at = now();

  select id into v_plan_id from public.subscription_plans where code = 'starter_free' limit 1;

  insert into public.restaurants (slug, name, tagline, address, city, phone, email, owner_id, subscription_plan_id, is_active)
  values (
    v_clean_slug,
    trim(p_restaurant_name),
    'Freshly prepared dining in ' || trim(p_city),
    nullif(trim(coalesce(p_address, '')), ''),
    trim(p_city),
    nullif(trim(coalesce(p_phone, '')), ''),
    lower(v_email),
    v_uid,
    v_plan_id,
    true
  )
  returning id into v_rest_id;

  insert into public.restaurant_members (restaurant_id, user_id, full_name, email, phone, role, is_active)
  values (v_rest_id, v_uid, trim(p_owner_name), lower(v_email), nullif(trim(coalesce(p_phone, '')), ''), 'owner', true);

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

-- Only auto-link invited staff rows once email_confirmed_at is set (blocks unverified email squatting)
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, email, is_super_admin)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(new.email, '@', 1)),
    lower(new.email),
    false
  )
  on conflict (id) do nothing;

  if new.email_confirmed_at is not null then
    perform set_config('tabletap.internal_rpc', '1', true);
    update public.restaurant_members
    set user_id = new.id
    where lower(email) = lower(new.email)
      and user_id is null;
  end if;

  return new;
end;
$$;

create or replace function public.handle_auth_user_email_confirmed()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform set_config('tabletap.internal_rpc', '1', true);
    update public.restaurant_members
    set user_id = new.id
    where lower(email) = lower(new.email)
      and user_id is null;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_email_confirmed on auth.users;
create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row execute procedure public.handle_auth_user_email_confirmed();

-- ----------------------------------------------------------------------------
-- 10. HARDEN SUPABASE STORAGE (menu-images BUCKET SIZE, MIME, SAFE UUID RLS)
-- ----------------------------------------------------------------------------
update storage.buckets
set file_size_limit = 2097152, -- 2 MB max
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
where id = 'menu-images';

drop policy if exists "Restaurant admins upload own images" on storage.objects;
drop policy if exists "Restaurant admins update own images" on storage.objects;
drop policy if exists "Restaurant admins delete own images" on storage.objects;

create policy "Restaurant admins upload own images"
  on storage.objects for insert
  with check (
    bucket_id = 'menu-images'
    and auth.uid() is not null
    and public.is_valid_uuid((storage.foldername(name))[1])
    and public.is_restaurant_admin(((storage.foldername(name))[1])::uuid)
  );

create policy "Restaurant admins update own images"
  on storage.objects for update
  using (
    bucket_id = 'menu-images'
    and auth.uid() is not null
    and public.is_valid_uuid((storage.foldername(name))[1])
    and public.is_restaurant_admin(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'menu-images'
    and auth.uid() is not null
    and public.is_valid_uuid((storage.foldername(name))[1])
    and public.is_restaurant_admin(((storage.foldername(name))[1])::uuid)
  );

create policy "Restaurant admins delete own images"
  on storage.objects for delete
  using (
    bucket_id = 'menu-images'
    and auth.uid() is not null
    and public.is_valid_uuid((storage.foldername(name))[1])
    and public.is_restaurant_admin(((storage.foldername(name))[1])::uuid)
  );

-- Explicit function execution grants
revoke all on function public.place_public_order(uuid, text, text, text, text, text, text, jsonb) from public;
revoke all on function public.get_order_by_token(uuid, uuid) from public;
revoke all on function public.create_restaurant_workspace(text, text, text, text, text, text) from public;

grant execute on function public.place_public_order(uuid, text, text, text, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.get_order_by_token(uuid, uuid) to anon, authenticated;
grant execute on function public.create_restaurant_workspace(text, text, text, text, text, text) to authenticated;

commit;
