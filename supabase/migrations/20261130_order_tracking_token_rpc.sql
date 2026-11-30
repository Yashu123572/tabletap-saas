-- ============================================================================
-- TABLETAP — Non-Destructive Unique Order Token Lookup RPC
-- Date: 2026-11-30
-- Purpose: Enables customers to fetch their live order status using only their
--          unique order tracking token (UUID) while keeping the `orders` table
--          strictly protected by RLS and masking customer phone PII.
-- ============================================================================

begin;

create unique index if not exists idx_orders_tracking_token_unique
  on public.orders (tracking_token);

create or replace function public.get_order_by_unique_token(p_token uuid)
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
  if p_token is null then
    return null;
  end if;

  select o.* into v_order
  from public.orders o
  join public.restaurants r on r.id = o.restaurant_id
  where o.tracking_token = p_token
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

revoke all on function public.get_order_by_unique_token(uuid) from public;
grant execute on function public.get_order_by_unique_token(uuid) to anon, authenticated;

commit;
