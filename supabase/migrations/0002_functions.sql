-- =====================================================================
-- Business logic. Every write that moves stock or money goes through
-- one of these functions so it runs in a single transaction with row
-- locks (no double deductions) and permission checks in the database.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------
create or replace function public._require_owner()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_owner() then
    raise exception 'Only the owner can do this' using errcode = '42501';
  end if;
end $$;

create or replace function public._require_active()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_active_user() then
    raise exception 'Your account is not active' using errcode = '42501';
  end if;
end $$;

-- Locks and returns a session the caller may act on
create or replace function public._lock_session(p_session uuid)
returns public.daily_sessions language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions;
begin
  perform public._require_active();
  select * into s from public.daily_sessions where id = p_session for update;
  if not found then
    raise exception 'Session not found' using errcode = 'P0002';
  end if;
  if not public.is_owner() and s.employee_id <> auth.uid() then
    raise exception 'You can only work on your own session' using errcode = '42501';
  end if;
  return s;
end $$;

create or replace function public._set_reason(p_reason text)
returns void language sql as $$
  select set_config('app.audit_reason', coalesce(p_reason, ''), true);
$$;

-- Adds stock back into the owner's store, blending its cost into the
-- weighted average cost.
create or replace function public._blend_into_store(p_product uuid, p_qty numeric, p_cost numeric)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_qty <= 0 then return; end if;
  update public.products
     set avg_cost = case when stock_qty + p_qty > 0
                         then round((stock_qty * avg_cost + p_qty * p_cost) / (stock_qty + p_qty), 4)
                         else p_cost end,
         stock_qty = stock_qty + p_qty
   where id = p_product;
end $$;

-- Moves stock from the store to an employee's session
create or replace function public._assign_item(
  p_session uuid, p_dept smallint, p_product uuid, p_qty numeric, p_is_addition boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_p public.products;
  v_item public.session_items;
  v_total numeric;
begin
  if p_qty is null or p_qty <= 0 then
    raise exception 'Quantity must be greater than zero' using errcode = '22023';
  end if;
  select * into v_p from public.products where id = p_product for update;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;
  if v_p.department_id <> p_dept then
    raise exception '% does not belong to this department', v_p.name using errcode = '22023';
  end if;
  if not v_p.active then
    raise exception '% is inactive', v_p.name using errcode = '22023';
  end if;
  perform public.assert_valid_qty(p_product, p_qty);
  if v_p.stock_qty < p_qty then
    raise exception 'Not enough % in stock: % available, % requested',
      v_p.name, trim_scale(v_p.stock_qty), trim_scale(p_qty) using errcode = 'P0001';
  end if;

  update public.products set stock_qty = stock_qty - p_qty where id = p_product;

  select * into v_item from public.session_items
   where session_id = p_session and product_id = p_product for update;
  if not found then
    insert into public.session_items (session_id, product_id, unit_price, unit_cost, opening_qty, added_qty)
    values (p_session, p_product, v_p.selling_price, v_p.avg_cost,
            case when p_is_addition then 0 else p_qty end,
            case when p_is_addition then p_qty else 0 end);
  else
    v_total := v_item.opening_qty + v_item.added_qty;
    update public.session_items set
      unit_cost   = round((v_total * unit_cost + p_qty * v_p.avg_cost) / (v_total + p_qty), 4),
      opening_qty = opening_qty + case when p_is_addition then 0 else p_qty end,
      added_qty   = added_qty   + case when p_is_addition then p_qty else 0 end
    where id = v_item.id;
  end if;

  insert into public.stock_movements
    (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, created_by)
  values (p_product, p_session,
          case when p_is_addition then 'add'::public.movement_type else 'assign'::public.movement_type end,
          'store', 'employee', p_qty, v_p.avg_cost, auth.uid());
end $$;

-- Recomputes inferred sales and discrepancies for one item
create or replace function public._recompute_item(p_item uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  i public.session_items;
  d public.stock_discrepancies;
  v_avail numeric; v_inferred numeric; v_decl numeric; v_disc numeric;
  v_flag boolean; v_extra numeric := 0;
begin
  select * into i from public.session_items where id = p_item for update;
  if i.remaining_qty is null then
    update public.session_items
       set sold_qty = null, discrepancy_qty = 0, sold_is_inferred = false
     where id = p_item;
    return;
  end if;

  v_avail    := i.opening_qty + i.added_qty - i.returned_qty;
  v_inferred := v_avail - i.removed_qty - i.remaining_qty;

  if i.declared_sold_qty is not null then
    v_decl := i.declared_sold_qty;  v_flag := false;
  elsif i.recorded_sales_qty > 0 then
    v_decl := i.recorded_sales_qty; v_flag := false;
  else
    v_decl := greatest(v_inferred, 0); v_flag := true;
  end if;

  v_disc := v_inferred - v_decl;

  select * into d from public.stock_discrepancies where session_item_id = p_item for update;
  if v_disc = 0 then
    if found and d.status <> 'corrected' then
      update public.stock_discrepancies
         set quantity = 0, status = 'corrected', resolution_note = 'Counts corrected',
             resolved_by = auth.uid(), resolved_at = now()
       where id = d.id;
    end if;
  elsif not found then
    insert into public.stock_discrepancies
      (session_id, session_item_id, product_id, quantity, unit_cost, unit_price)
    values (i.session_id, i.id, i.product_id, v_disc, i.unit_cost, i.unit_price);
  elsif d.quantity <> v_disc or d.status = 'corrected' then
    update public.stock_discrepancies
       set quantity = v_disc, status = 'open', unit_cost = i.unit_cost, unit_price = i.unit_price,
           resolution_note = null, resolved_by = null, resolved_at = null
     where id = d.id;
  elsif d.status = 'charged_as_sale' then
    v_extra := v_disc;
  end if;

  update public.session_items
     set sold_qty = v_decl + v_extra, discrepancy_qty = v_disc, sold_is_inferred = v_flag
   where id = p_item;
end $$;

-- Recomputes revenue, expected handover and payment status
create or replace function public._recompute_session(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.daily_sessions;
  v_rev numeric; v_cogs numeric; v_inferred boolean;
  v_direct numeric; v_credit numeric; v_exp numeric; v_due numeric;
  v_lines int; v_disputed int; v_submitted int; v_confirmed numeric;
  v_status public.payment_status;
begin
  select * into s from public.daily_sessions where id = p_session for update;

  select coalesce(sum(round(coalesce(sold_qty, 0) * unit_price, 2)), 0),
         coalesce(sum(round(coalesce(sold_qty, 0) * unit_cost, 2)), 0),
         coalesce(bool_or(sold_is_inferred), false)
    into v_rev, v_cogs, v_inferred
    from public.session_items where session_id = p_session;

  select coalesce(sum(coalesce(confirmed_amount, amount)), 0) into v_direct
    from public.payments
   where session_id = p_session and kind = 'direct_to_owner' and status <> 'disputed';

  select coalesce(sum(amount), 0) into v_credit
    from public.credit_sales where session_id = p_session and status <> 'rejected';

  select coalesce(sum(amount), 0) into v_exp
    from public.expenses where session_id = p_session and status = 'approved';

  v_due := v_rev + s.opening_float - v_direct - v_credit - v_exp - s.float_retained;

  select count(*) filter (where kind <> 'direct_to_owner'),
         count(*) filter (where status = 'disputed'),
         count(*) filter (where status = 'submitted'),
         coalesce(sum(confirmed_amount) filter (where status = 'confirmed' and kind <> 'direct_to_owner'), 0)
    into v_lines, v_disputed, v_submitted, v_confirmed
    from public.payments where session_id = p_session;

  if v_lines = 0 then
    v_status := 'pending';
  elsif v_disputed > 0 then
    v_status := 'discrepancy';
  elsif v_submitted > 0 then
    v_status := 'submitted';
  elsif abs(v_confirmed - v_due) < 0.01 then
    v_status := case when s.status = 'closed' then 'closed'::public.payment_status
                     else 'confirmed'::public.payment_status end;
  elsif v_confirmed < v_due then
    v_status := 'partially_paid';
  else
    v_status := 'discrepancy';
  end if;

  update public.daily_sessions
     set revenue = v_rev, cogs = v_cogs, has_inferred_sales = v_inferred,
         expected_momo = s.momo_received,
         expected_cash = v_due - s.momo_received,
         payment_status = v_status
   where id = p_session;
end $$;

-- ---------------------------------------------------------------------
-- Owner: purchases and store adjustments
-- ---------------------------------------------------------------------
create or replace function public.record_purchase(
  p_product uuid, p_quantity numeric, p_unit_cost numeric,
  p_supplier text default null, p_batch_ref text default null,
  p_purchase_date date default null, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public._require_owner();
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero' using errcode = '22023';
  end if;
  if p_unit_cost is null or p_unit_cost < 0 then
    raise exception 'Cost cannot be negative' using errcode = '22023';
  end if;
  perform public.assert_valid_qty(p_product, p_quantity);
  perform 1 from public.products where id = p_product for update;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;

  insert into public.inventory_batches
    (product_id, quantity, unit_cost, supplier, batch_ref, purchase_date, notes, created_by)
  values (p_product, p_quantity, p_unit_cost, nullif(trim(p_supplier), ''), nullif(trim(p_batch_ref), ''),
          coalesce(p_purchase_date, public.kigali_today()), nullif(trim(p_notes), ''), auth.uid())
  returning id into v_id;

  perform public._blend_into_store(p_product, p_quantity, p_unit_cost);

  insert into public.stock_movements
    (product_id, movement_type, from_location, to_location, quantity, unit_cost, reference_id, note, created_by)
  values (p_product, 'purchase', 'supplier', 'store', p_quantity, p_unit_cost, v_id, p_supplier, auth.uid());
  return v_id;
end $$;

create or replace function public.store_adjustment(
  p_product uuid, p_type public.adjustment_type, p_quantity numeric, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_p public.products; v_id uuid;
begin
  perform public._require_owner();
  if p_type = 'return_to_owner' then
    raise exception 'Use a stock return for this' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than zero' using errcode = '22023';
  end if;
  perform public.assert_valid_qty(p_product, p_quantity);
  select * into v_p from public.products where id = p_product for update;
  if v_p.stock_qty < p_quantity then
    raise exception 'Only % of % in the store', trim_scale(v_p.stock_qty), v_p.name using errcode = 'P0001';
  end if;
  update public.products set stock_qty = stock_qty - p_quantity where id = p_product;
  insert into public.stock_adjustments
    (product_id, adjustment_type, quantity, unit_cost, reason, status, reported_by, reviewed_by, reviewed_at)
  values (p_product, p_type, p_quantity, v_p.avg_cost, p_reason, 'approved', auth.uid(), auth.uid(), now())
  returning id into v_id;
  insert into public.stock_movements
    (product_id, movement_type, from_location, to_location, quantity, unit_cost, reference_id, note, created_by)
  values (p_product, 'store_adjustment', 'store', 'loss', p_quantity, v_p.avg_cost, v_id,
          p_type::text || ': ' || p_reason, auth.uid());
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Owner: sessions and stock assignment
-- ---------------------------------------------------------------------
create or replace function public.open_session(
  p_employee uuid, p_items jsonb, p_business_date date default null,
  p_opening_float numeric default 0, p_notes text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  e public.profiles; v_id uuid; r record;
begin
  perform public._require_owner();
  select * into e from public.profiles where id = p_employee;
  if not found or e.role <> 'employee' or not e.active then
    raise exception 'Choose an active employee' using errcode = '22023';
  end if;
  if exists (select 1 from public.daily_sessions where employee_id = p_employee and status <> 'closed') then
    raise exception '% already has a session that is not closed', e.full_name using errcode = '23505';
  end if;
  if coalesce(p_opening_float, 0) < 0 then
    raise exception 'Opening float cannot be negative' using errcode = '22023';
  end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Add at least one product' using errcode = '22023';
  end if;

  insert into public.daily_sessions
    (department_id, employee_id, business_date, opening_float, opened_by, notes)
  values (e.department_id, p_employee, coalesce(p_business_date, public.kigali_today()),
          coalesce(p_opening_float, 0), auth.uid(), nullif(trim(p_notes), ''))
  returning id into v_id;

  for r in select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity numeric) loop
    perform public._assign_item(v_id, e.department_id, r.product_id, r.quantity, false);
  end loop;
  return v_id;
end $$;

create or replace function public.assign_stock(p_session uuid, p_items jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; r record;
begin
  perform public._require_owner();
  s := public._lock_session(p_session);
  if s.status <> 'open' then
    raise exception 'Stock can only be added to an open session' using errcode = '22023';
  end if;
  for r in select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity numeric) loop
    perform public._assign_item(p_session, s.department_id, r.product_id, r.quantity, true);
  end loop;
end $$;

create or replace function public._return_item(p_item uuid, p_qty numeric, p_ref uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare i public.session_items;
begin
  select * into i from public.session_items where id = p_item for update;
  perform public.assert_valid_qty(i.product_id, p_qty);
  if p_qty <= 0 then raise exception 'Quantity must be greater than zero' using errcode = '22023'; end if;
  if i.returned_qty + i.removed_qty + i.recorded_sales_qty + p_qty > i.opening_qty + i.added_qty then
    raise exception 'Cannot return more than the employee still holds' using errcode = 'P0001';
  end if;
  update public.session_items set returned_qty = returned_qty + p_qty where id = p_item;
  perform public._blend_into_store(i.product_id, p_qty, i.unit_cost);
  insert into public.stock_movements
    (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, reference_id, note, created_by)
  values (i.product_id, i.session_id, 'return', 'employee', 'store', p_qty, i.unit_cost, p_ref, p_note, auth.uid());
  perform public._recompute_item(p_item);
end $$;

create or replace function public.return_stock(p_session uuid, p_product uuid, p_quantity numeric, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; v_item uuid;
begin
  perform public._require_owner();
  s := public._lock_session(p_session);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  select id into v_item from public.session_items where session_id = p_session and product_id = p_product;
  if v_item is null then raise exception 'Product is not in this session' using errcode = 'P0002'; end if;
  perform public._return_item(v_item, p_quantity, null, p_note);
  perform public._recompute_session(p_session);
end $$;

create or replace function public.update_session_money(
  p_session uuid, p_opening_float numeric, p_float_retained numeric, p_momo_received numeric, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions;
begin
  perform public._require_owner();
  s := public._lock_session(p_session);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  if least(p_opening_float, p_float_retained, p_momo_received) < 0 then
    raise exception 'Amounts cannot be negative' using errcode = '22023';
  end if;
  perform public._set_reason(p_reason);
  update public.daily_sessions
     set opening_float = p_opening_float, float_retained = p_float_retained, momo_received = p_momo_received
   where id = p_session;
  perform public._recompute_session(p_session);
end $$;

-- ---------------------------------------------------------------------
-- Employee (or owner): daily operations
-- ---------------------------------------------------------------------
create or replace function public.confirm_receipt(p_session uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions;
begin
  s := public._lock_session(p_session);
  if s.status <> 'open' then raise exception 'Session is not open' using errcode = '22023'; end if;
  update public.session_items set received_confirmed = true where session_id = p_session and not received_confirmed;
  update public.daily_sessions set received_confirmed_at = now() where id = p_session;
end $$;

create or replace function public.record_sale(
  p_session uuid, p_product uuid, p_quantity numeric, p_method public.payment_method default 'cash')
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; i public.session_items; v_id uuid;
begin
  s := public._lock_session(p_session);
  if s.status <> 'open' then raise exception 'Sales can only be recorded in an open session' using errcode = '22023'; end if;
  select * into i from public.session_items where session_id = p_session and product_id = p_product for update;
  if not found then raise exception 'This product was not assigned to you' using errcode = 'P0002'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantity must be greater than zero' using errcode = '22023'; end if;
  perform public.assert_valid_qty(p_product, p_quantity);
  if i.recorded_sales_qty + i.removed_qty + i.returned_qty + p_quantity > i.opening_qty + i.added_qty then
    raise exception 'That is more than you have left' using errcode = 'P0001';
  end if;
  insert into public.sales (session_id, session_item_id, product_id, quantity, unit_price, payment_method, recorded_by)
  values (p_session, i.id, p_product, p_quantity, i.unit_price, p_method, auth.uid())
  returning id into v_id;
  update public.session_items set recorded_sales_qty = recorded_sales_qty + p_quantity where id = i.id;
  perform public._recompute_item(i.id);
  return v_id;
end $$;

create or replace function public.void_sale(p_sale uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare v public.sales; s public.daily_sessions;
begin
  select * into v from public.sales where id = p_sale for update;
  if not found or v.voided then raise exception 'Sale not found' using errcode = 'P0002'; end if;
  s := public._lock_session(v.session_id);
  if s.status <> 'open' then raise exception 'Session is not open' using errcode = '22023'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '22023'; end if;
  update public.sales set voided = true, voided_reason = p_reason where id = p_sale;
  update public.session_items set recorded_sales_qty = recorded_sales_qty - v.quantity where id = v.session_item_id;
  perform public._recompute_item(v.session_item_id);
end $$;

create or replace function public.review_adjustment(p_adjustment uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.stock_adjustments; i public.session_items; s public.daily_sessions;
begin
  perform public._require_owner();
  select * into a from public.stock_adjustments where id = p_adjustment for update;
  if not found then raise exception 'Adjustment not found' using errcode = 'P0002'; end if;
  if a.status <> 'pending' then raise exception 'Already reviewed' using errcode = '22023'; end if;
  s := public._lock_session(a.session_id);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;

  if not p_approve then
    update public.stock_adjustments
       set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
     where id = p_adjustment;
    return;
  end if;

  select * into i from public.session_items where id = a.session_item_id for update;
  if a.adjustment_type = 'return_to_owner' then
    perform public._return_item(i.id, a.quantity, a.id, a.reason);
  else
    if i.returned_qty + i.removed_qty + i.recorded_sales_qty + a.quantity > i.opening_qty + i.added_qty then
      raise exception 'Adjustment is more than the employee holds' using errcode = 'P0001';
    end if;
    update public.session_items set removed_qty = removed_qty + a.quantity where id = i.id;
    insert into public.stock_movements
      (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, reference_id, note, created_by)
    values (i.product_id, i.session_id, 'loss', 'employee', 'loss', a.quantity, i.unit_cost, a.id,
            a.adjustment_type::text || ': ' || a.reason, auth.uid());
    perform public._recompute_item(i.id);
  end if;
  update public.stock_adjustments
     set status = 'approved', unit_cost = i.unit_cost, reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
   where id = p_adjustment;
  perform public._recompute_session(s.id);
end $$;

create or replace function public.report_adjustment(
  p_session uuid, p_product uuid, p_type public.adjustment_type, p_quantity numeric, p_reason text)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; i public.session_items; v_id uuid;
begin
  s := public._lock_session(p_session);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  select * into i from public.session_items where session_id = p_session and product_id = p_product;
  if not found then raise exception 'This product is not in the session' using errcode = 'P0002'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'Quantity must be greater than zero' using errcode = '22023'; end if;
  perform public.assert_valid_qty(p_product, p_quantity);
  if coalesce(trim(p_reason), '') = '' then raise exception 'Explain what happened' using errcode = '22023'; end if;
  insert into public.stock_adjustments
    (session_id, session_item_id, product_id, adjustment_type, quantity, unit_cost, reason, reported_by, business_date)
  values (p_session, i.id, p_product, p_type, p_quantity, i.unit_cost, trim(p_reason), auth.uid(), s.business_date)
  returning id into v_id;
  if public.is_owner() then
    perform public.review_adjustment(v_id, true, 'Recorded by owner');
  end if;
  return v_id;
end $$;

-- p_items: [{product_id, remaining_qty, declared_sold_qty|null}]
create or replace function public.submit_closing(p_session uuid, p_items jsonb, p_notes text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; r record; v_item uuid; v_count int; v_given int;
begin
  s := public._lock_session(p_session);
  if s.status <> 'open' then
    raise exception 'Closing stock was already submitted' using errcode = '22023';
  end if;
  select count(*) into v_count from public.session_items where session_id = p_session;
  select count(distinct x.product_id) into v_given
    from jsonb_to_recordset(p_items) as x(product_id uuid)
    join public.session_items si on si.session_id = p_session and si.product_id = x.product_id;
  if v_given <> v_count then
    raise exception 'Enter the remaining quantity for every product' using errcode = '22023';
  end if;

  for r in select * from jsonb_to_recordset(p_items)
           as x(product_id uuid, remaining_qty numeric, declared_sold_qty numeric) loop
    if r.remaining_qty is null or r.remaining_qty < 0 then
      raise exception 'Remaining quantities must be zero or more' using errcode = '22023';
    end if;
    update public.session_items
       set remaining_qty = r.remaining_qty, declared_sold_qty = r.declared_sold_qty
     where session_id = p_session and product_id = r.product_id
     returning id into v_item;
    perform public._recompute_item(v_item);
  end loop;

  update public.daily_sessions
     set status = 'submitted', submitted_at = now(),
         employee_notes = coalesce(nullif(trim(p_notes), ''), employee_notes),
         received_confirmed_at = coalesce(received_confirmed_at, now())
   where id = p_session;
  perform public._recompute_session(p_session);
end $$;

-- Employee hand-over declaration. Replaces earlier unconfirmed lines.
create or replace function public.submit_payment(
  p_session uuid,
  p_cash numeric,
  p_momo_received numeric default 0,
  p_momo_transferred numeric default 0,
  p_bank numeric default 0,
  p_direct_to_owner numeric default 0,
  p_float_retained numeric default 0,
  p_reference text default null,
  p_credit jsonb default '[]'::jsonb,
  p_expenses jsonb default '[]'::jsonb,
  p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; r record; v_allow_credit boolean;
begin
  s := public._lock_session(p_session);
  if s.status <> 'submitted' then
    raise exception 'Submit closing stock before the payment' using errcode = '22023';
  end if;
  if least(p_cash, p_momo_received, p_momo_transferred, p_bank, p_direct_to_owner, p_float_retained) < 0 then
    raise exception 'Amounts cannot be negative' using errcode = '22023';
  end if;
  select allow_credit_sales into v_allow_credit from public.business_settings;

  delete from public.payments  where session_id = p_session and status = 'submitted';
  delete from public.credit_sales where session_id = p_session and status = 'pending';
  delete from public.expenses where session_id = p_session and status = 'pending';

  insert into public.payments (session_id, kind, method, amount, reference, note, submitted_by)
  values (p_session, 'cash_handover', 'cash', coalesce(p_cash, 0), null, nullif(trim(p_note), ''), auth.uid());
  if p_momo_transferred > 0 then
    insert into public.payments (session_id, kind, method, amount, reference, submitted_by)
    values (p_session, 'momo_transfer', 'momo', p_momo_transferred, nullif(trim(p_reference), ''), auth.uid());
  end if;
  if p_bank > 0 then
    insert into public.payments (session_id, kind, method, amount, reference, submitted_by)
    values (p_session, 'bank_transfer', 'bank', p_bank, nullif(trim(p_reference), ''), auth.uid());
  end if;
  if p_direct_to_owner > 0 then
    insert into public.payments (session_id, kind, method, amount, note, submitted_by)
    values (p_session, 'direct_to_owner', 'momo', p_direct_to_owner, 'Customers paid the owner directly', auth.uid());
  end if;

  for r in select * from jsonb_to_recordset(coalesce(p_credit, '[]'::jsonb))
           as x(customer_name text, customer_phone text, amount numeric) loop
    if not v_allow_credit then
      raise exception 'Credit sales are not allowed' using errcode = '42501';
    end if;
    insert into public.credit_sales (session_id, department_id, customer_name, customer_phone, amount, business_date, created_by)
    values (p_session, s.department_id, r.customer_name, nullif(trim(r.customer_phone), ''), r.amount, s.business_date, auth.uid());
  end loop;

  for r in select * from jsonb_to_recordset(coalesce(p_expenses, '[]'::jsonb))
           as x(category public.expense_category, description text, amount numeric) loop
    insert into public.expenses
      (expense_date, department_id, category, description, amount, payment_method, session_id, status, recorded_by)
    values (s.business_date, s.department_id, coalesce(r.category, 'other'), r.description, r.amount,
            'cash', p_session, 'pending', auth.uid());
  end loop;

  update public.daily_sessions
     set momo_received = coalesce(p_momo_received, 0), float_retained = coalesce(p_float_retained, 0)
   where id = p_session;
  perform public._recompute_session(p_session);
end $$;

create or replace function public.request_correction(p_session uuid, p_description text)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; v_id uuid;
begin
  s := public._lock_session(p_session);
  insert into public.correction_requests (session_id, requested_by, description)
  values (p_session, auth.uid(), p_description) returning id into v_id;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Owner: review, payment confirmation and closing
-- ---------------------------------------------------------------------
create or replace function public.return_session_to_employee(p_session uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions;
begin
  perform public._require_owner();
  s := public._lock_session(p_session);
  if s.status <> 'submitted' then raise exception 'Only submitted sessions can be reopened' using errcode = '22023'; end if;
  perform public._set_reason(p_reason);
  update public.daily_sessions set status = 'open', submitted_at = null where id = p_session;
end $$;

create or replace function public.owner_edit_closing_item(
  p_item uuid, p_remaining numeric, p_declared numeric, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare i public.session_items; s public.daily_sessions;
begin
  perform public._require_owner();
  select * into i from public.session_items where id = p_item;
  s := public._lock_session(i.session_id);
  if s.status <> 'submitted' then raise exception 'Session must be submitted' using errcode = '22023'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason for the change' using errcode = '22023'; end if;
  perform public._set_reason(p_reason);
  update public.session_items set remaining_qty = p_remaining, declared_sold_qty = p_declared where id = p_item;
  perform public._recompute_item(p_item);
  perform public._recompute_session(s.id);
end $$;

create or replace function public.resolve_discrepancy(
  p_discrepancy uuid, p_resolution public.discrepancy_status, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare d public.stock_discrepancies; s public.daily_sessions;
begin
  perform public._require_owner();
  select * into d from public.stock_discrepancies where id = p_discrepancy for update;
  if not found then raise exception 'Discrepancy not found' using errcode = 'P0002'; end if;
  s := public._lock_session(d.session_id);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  if p_resolution not in ('charged_as_sale', 'recorded_as_loss') then
    raise exception 'Choose charge as sale or record as loss' using errcode = '22023';
  end if;
  if d.quantity <= 0 then
    raise exception 'Surplus stock must be fixed by correcting the counts' using errcode = '22023';
  end if;
  update public.stock_discrepancies
     set status = p_resolution, resolution_note = p_note, resolved_by = auth.uid(), resolved_at = now()
   where id = p_discrepancy;
  perform public._recompute_item(d.session_item_id);
  perform public._recompute_session(s.id);
end $$;

create or replace function public.record_owner_payment(
  p_session uuid, p_kind public.payment_kind, p_method public.payment_method,
  p_amount numeric, p_reference text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.daily_sessions; v_id uuid;
begin
  perform public._require_owner();
  s := public._lock_session(p_session);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  if p_amount is null or p_amount < 0 then raise exception 'Amount cannot be negative' using errcode = '22023'; end if;
  if p_method = 'credit' then raise exception 'Record credit as a credit sale' using errcode = '22023'; end if;
  insert into public.payments
    (session_id, kind, method, amount, confirmed_amount, reference, status, note, submitted_by, confirmed_by, confirmed_at)
  values (p_session, p_kind, p_method, p_amount, p_amount, nullif(trim(p_reference), ''), 'confirmed',
          nullif(trim(p_note), ''), auth.uid(), auth.uid(), now())
  returning id into v_id;
  perform public._recompute_session(p_session);
  return v_id;
end $$;

create or replace function public.confirm_payment(p_payment uuid, p_received numeric, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare p public.payments; s public.daily_sessions;
begin
  perform public._require_owner();
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Payment not found' using errcode = 'P0002'; end if;
  s := public._lock_session(p.session_id);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  if p_received is null or p_received < 0 then raise exception 'Amount cannot be negative' using errcode = '22023'; end if;
  update public.payments
     set status = 'confirmed', confirmed_amount = p_received, confirmed_by = auth.uid(), confirmed_at = now(),
         note = coalesce(nullif(trim(p_note), ''), note)
   where id = p_payment;
  perform public._recompute_session(p.session_id);
end $$;

create or replace function public.dispute_payment(p_payment uuid, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.payments; s public.daily_sessions;
begin
  perform public._require_owner();
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Payment not found' using errcode = 'P0002'; end if;
  s := public._lock_session(p.session_id);
  if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Explain the dispute' using errcode = '22023'; end if;
  update public.payments
     set status = 'disputed', confirmed_amount = null, confirmed_by = auth.uid(), confirmed_at = now(), note = p_note
   where id = p_payment;
  perform public._recompute_session(p.session_id);
end $$;

create or replace function public.review_credit_sale(p_credit uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare c public.credit_sales; s public.daily_sessions;
begin
  perform public._require_owner();
  select * into c from public.credit_sales where id = p_credit for update;
  if not found then raise exception 'Credit sale not found' using errcode = 'P0002'; end if;
  if c.session_id is not null then
    s := public._lock_session(c.session_id);
    if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  end if;
  update public.credit_sales set status = case when p_approve then 'approved'::public.approval_status
                                                else 'rejected'::public.approval_status end
   where id = p_credit;
  if c.session_id is not null then perform public._recompute_session(c.session_id); end if;
end $$;

create or replace function public.record_credit_repayment(
  p_credit uuid, p_amount numeric, p_method public.payment_method)
returns void language plpgsql security definer set search_path = public as $$
declare c public.credit_sales;
begin
  perform public._require_owner();
  select * into c from public.credit_sales where id = p_credit for update;
  if not found or c.status <> 'approved' then raise exception 'Credit sale not found' using errcode = 'P0002'; end if;
  if p_amount <= 0 or c.amount_paid + p_amount > c.amount then
    raise exception 'Repayment exceeds the balance of %', c.amount - c.amount_paid using errcode = '22023';
  end if;
  insert into public.credit_repayments (credit_sale_id, amount, method, recorded_by)
  values (p_credit, p_amount, p_method, auth.uid());
  update public.credit_sales set amount_paid = amount_paid + p_amount where id = p_credit;
end $$;

create or replace function public.review_expense(p_expense uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = public as $$
declare e public.expenses; s public.daily_sessions;
begin
  perform public._require_owner();
  select * into e from public.expenses where id = p_expense for update;
  if not found then raise exception 'Expense not found' using errcode = 'P0002'; end if;
  if e.status <> 'pending' then raise exception 'Already reviewed' using errcode = '22023'; end if;
  if e.session_id is not null then
    s := public._lock_session(e.session_id);
    if s.status = 'closed' then raise exception 'Session is closed' using errcode = '22023'; end if;
  end if;
  update public.expenses
     set status = case when p_approve then 'approved'::public.approval_status else 'rejected'::public.approval_status end,
         approved_by = auth.uid()
   where id = p_expense;
  if e.session_id is not null then perform public._recompute_session(e.session_id); end if;
end $$;

-- p_spoiled: [{product_id, spoiled_qty}] — remaining stock judged unfit for sale
create or replace function public.close_session(p_session uuid, p_spoiled jsonb default '[]'::jsonb, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  s public.daily_sessions; i public.session_items; v_spoiled numeric; v_carry numeric; v_loss numeric;
begin
  perform public._require_owner();
  s := public._lock_session(p_session);
  if s.status <> 'submitted' then
    raise exception 'The employee must submit closing stock first' using errcode = '22023';
  end if;
  if exists (select 1 from public.stock_adjustments where session_id = p_session and status = 'pending') then
    raise exception 'Approve or reject all stock adjustments first' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.stock_discrepancies where session_id = p_session and status = 'open') then
    raise exception 'Resolve all stock discrepancies first' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.payments where session_id = p_session and status = 'submitted') then
    raise exception 'Confirm or dispute every submitted payment first' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.credit_sales where session_id = p_session and status = 'pending')
     or exists (select 1 from public.expenses where session_id = p_session and status = 'pending') then
    raise exception 'Review pending credit sales and expenses first' using errcode = 'P0001';
  end if;
  if s.expected_cash + s.expected_momo > 0
     and not exists (select 1 from public.payments where session_id = p_session and kind <> 'direct_to_owner') then
    raise exception 'No payment has been recorded for this session yet' using errcode = 'P0001';
  end if;

  for i in select * from public.session_items where session_id = p_session for update loop
    select coalesce(max(x.spoiled_qty), 0) into v_spoiled
      from jsonb_to_recordset(coalesce(p_spoiled, '[]'::jsonb)) as x(product_id uuid, spoiled_qty numeric)
     where x.product_id = i.product_id;
    if v_spoiled < 0 or v_spoiled > i.remaining_qty then
      raise exception 'Spoiled quantity must be between 0 and the remaining quantity' using errcode = '22023';
    end if;
    v_carry := i.remaining_qty - v_spoiled;
    update public.session_items set spoiled_qty = v_spoiled, carry_forward_qty = v_carry where id = i.id;

    if coalesce(i.sold_qty, 0) > 0 then
      insert into public.stock_movements
        (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, created_by)
      values (i.product_id, p_session, 'sale', 'employee', 'customer', i.sold_qty, i.unit_cost, auth.uid());
    end if;
    if v_spoiled > 0 then
      insert into public.stock_movements
        (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, note, created_by)
      values (i.product_id, p_session, 'loss', 'employee', 'loss', v_spoiled, i.unit_cost, 'Spoiled at closing', auth.uid());
    end if;
    select coalesce(sum(quantity), 0) into v_loss from public.stock_discrepancies
     where session_item_id = i.id and status = 'recorded_as_loss';
    if v_loss > 0 then
      insert into public.stock_movements
        (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, note, created_by)
      values (i.product_id, p_session, 'loss', 'employee', 'loss', v_loss, i.unit_cost, 'Unexplained missing stock', auth.uid());
    end if;
    if v_carry > 0 then
      perform public._blend_into_store(i.product_id, v_carry, i.unit_cost);
      insert into public.stock_movements
        (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, note, created_by)
      values (i.product_id, p_session, 'carry_forward', 'employee', 'store', v_carry, i.unit_cost,
              'Verified remaining stock carried forward', auth.uid());
    end if;
  end loop;

  update public.daily_sessions
     set status = 'closed', closed_at = now(), closed_by = auth.uid(),
         notes = coalesce(nullif(trim(p_note), ''), notes)
   where id = p_session;
  perform set_config('app.allow_closed_edit', 'on', true);
  perform public._recompute_session(p_session);
end $$;

-- ---------------------------------------------------------------------
-- Owner: audited corrections to closed sessions
-- ---------------------------------------------------------------------
create or replace function public.correct_closed_item(
  p_item uuid, p_sold numeric, p_carry numeric, p_spoiled numeric,
  p_unit_price numeric, p_unit_cost numeric, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  i public.session_items; s public.daily_sessions; d public.stock_discrepancies;
  v_net numeric; v_loss numeric; v_delta numeric; v_stock numeric;
begin
  perform public._require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required' using errcode = '22023'; end if;
  select * into i from public.session_items where id = p_item for update;
  if not found then raise exception 'Item not found' using errcode = 'P0002'; end if;
  s := public._lock_session(i.session_id);
  if s.status <> 'closed' then raise exception 'Use the normal review for unclosed sessions' using errcode = '22023'; end if;
  if least(p_sold, p_carry, p_spoiled, p_unit_price, p_unit_cost) < 0 then
    raise exception 'Values cannot be negative' using errcode = '22023';
  end if;

  v_net  := i.opening_qty + i.added_qty - i.returned_qty - i.removed_qty;
  v_loss := v_net - p_sold - p_carry - p_spoiled;
  if v_loss < 0 then
    raise exception 'Sold + carried forward + spoiled (%) exceeds the stock held (%)',
      trim_scale(p_sold + p_carry + p_spoiled), trim_scale(v_net) using errcode = '22023';
  end if;

  perform set_config('app.allow_closed_edit', 'on', true);
  perform public._set_reason(p_reason);

  v_delta := p_carry - coalesce(i.carry_forward_qty, 0);
  if v_delta > 0 then
    perform public._blend_into_store(i.product_id, v_delta, p_unit_cost);
    insert into public.stock_movements
      (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, note, created_by)
    values (i.product_id, s.id, 'correction', 'employee', 'store', v_delta, p_unit_cost, p_reason, auth.uid());
  elsif v_delta < 0 then
    select stock_qty into v_stock from public.products where id = i.product_id for update;
    if v_stock < -v_delta then
      raise exception 'The store no longer holds enough stock to reverse this' using errcode = 'P0001';
    end if;
    update public.products set stock_qty = stock_qty + v_delta where id = i.product_id;
    insert into public.stock_movements
      (product_id, session_id, movement_type, from_location, to_location, quantity, unit_cost, note, created_by)
    values (i.product_id, s.id, 'correction', 'store', 'employee', -v_delta, p_unit_cost, p_reason, auth.uid());
  end if;

  update public.session_items
     set sold_qty = p_sold, declared_sold_qty = p_sold, carry_forward_qty = p_carry, spoiled_qty = p_spoiled,
         remaining_qty = p_carry + p_spoiled, discrepancy_qty = v_loss, sold_is_inferred = false,
         unit_price = p_unit_price, unit_cost = p_unit_cost
   where id = p_item;

  select * into d from public.stock_discrepancies where session_item_id = p_item for update;
  if v_loss > 0 then
    if found then
      update public.stock_discrepancies
         set quantity = v_loss, status = 'recorded_as_loss', unit_cost = p_unit_cost, unit_price = p_unit_price,
             resolution_note = p_reason, resolved_by = auth.uid(), resolved_at = now()
       where id = d.id;
    else
      insert into public.stock_discrepancies
        (session_id, session_item_id, product_id, quantity, unit_cost, unit_price, status, resolution_note, resolved_by, resolved_at)
      values (s.id, p_item, i.product_id, v_loss, p_unit_cost, p_unit_price, 'recorded_as_loss', p_reason, auth.uid(), now());
    end if;
  elsif found then
    update public.stock_discrepancies
       set quantity = 0, status = 'corrected', resolution_note = p_reason, resolved_by = auth.uid(), resolved_at = now()
     where id = d.id;
  end if;

  perform public._recompute_session(s.id);
end $$;

create or replace function public.correct_closed_payment(p_payment uuid, p_received numeric, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare p public.payments; s public.daily_sessions;
begin
  perform public._require_owner();
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required' using errcode = '22023'; end if;
  select * into p from public.payments where id = p_payment for update;
  if not found then raise exception 'Payment not found' using errcode = 'P0002'; end if;
  s := public._lock_session(p.session_id);
  if p_received < 0 then raise exception 'Amount cannot be negative' using errcode = '22023'; end if;
  perform set_config('app.allow_closed_edit', 'on', true);
  perform public._set_reason(p_reason);
  update public.payments
     set status = 'confirmed', confirmed_amount = p_received, confirmed_by = auth.uid(), confirmed_at = now()
   where id = p_payment;
  perform public._recompute_session(p.session_id);
end $$;

create or replace function public.review_correction_request(p_request uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public._require_owner();
  update public.correction_requests
     set status = case when p_approve then 'approved'::public.approval_status else 'rejected'::public.approval_status end,
         reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
   where id = p_request and status = 'pending';
  if not found then raise exception 'Request not found or already reviewed' using errcode = 'P0002'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Reports (owner only)
-- ---------------------------------------------------------------------
create or replace function public.report_daily_summary(p_from date, p_to date)
returns table (
  business_date date, department_id smallint, revenue numeric, cogs numeric, qty_sold numeric,
  losses numeric, expenses numeric, sessions integer, unclosed_sessions integer)
language sql stable security definer set search_path = public as $$
  with s as (
    select ds.business_date d, ds.department_id dep,
           sum(round(coalesce(si.sold_qty, 0) * si.unit_price, 2)) rev,
           sum(round(coalesce(si.sold_qty, 0) * si.unit_cost, 2)) cg,
           sum(coalesce(si.sold_qty, 0)) q,
           sum(round(coalesce(si.spoiled_qty, 0) * si.unit_cost, 2)) spoil
      from public.daily_sessions ds join public.session_items si on si.session_id = ds.id
     where ds.business_date between p_from and p_to and ds.status in ('submitted', 'closed')
     group by 1, 2),
  sess as (
    select ds.business_date d, ds.department_id dep, count(*)::int n,
           count(*) filter (where ds.status <> 'closed')::int o
      from public.daily_sessions ds where ds.business_date between p_from and p_to group by 1, 2),
  adj as (
    select a.business_date d, p.department_id dep, sum(round(a.quantity * a.unit_cost, 2)) v
      from public.stock_adjustments a join public.products p on p.id = a.product_id
     where a.status = 'approved' and a.adjustment_type <> 'return_to_owner'
       and a.business_date between p_from and p_to
     group by 1, 2),
  disc as (
    select ds.business_date d, ds.department_id dep, sum(round(x.quantity * x.unit_cost, 2)) v
      from public.stock_discrepancies x join public.daily_sessions ds on ds.id = x.session_id
     where x.status = 'recorded_as_loss' and ds.business_date between p_from and p_to
     group by 1, 2),
  ex as (
    select e.expense_date d, e.department_id dep, sum(e.amount) v
      from public.expenses e
     where e.status = 'approved' and e.expense_date between p_from and p_to
     group by 1, 2),
  k as (
    select d, dep from s union select d, dep from sess union select d, dep from adj
    union select d, dep from disc union select d, dep from ex)
  select k.d, k.dep,
         coalesce(s.rev, 0), coalesce(s.cg, 0), coalesce(s.q, 0),
         coalesce(s.spoil, 0) + coalesce(adj.v, 0) + coalesce(disc.v, 0),
         coalesce(ex.v, 0), coalesce(sess.n, 0), coalesce(sess.o, 0)
    from k
    left join s    on s.d = k.d    and s.dep    is not distinct from k.dep
    left join sess on sess.d = k.d and sess.dep is not distinct from k.dep
    left join adj  on adj.d = k.d  and adj.dep  is not distinct from k.dep
    left join disc on disc.d = k.d and disc.dep is not distinct from k.dep
    left join ex   on ex.d = k.d   and ex.dep   is not distinct from k.dep
   where public.is_owner()
   order by 1, 2 nulls last
$$;

create or replace function public.report_product_performance(p_from date, p_to date)
returns table (
  product_id uuid, product_name text, department_id smallint, unit text,
  qty_sold numeric, revenue numeric, cogs numeric, loss_qty numeric, loss_value numeric)
language sql stable security definer set search_path = public as $$
  with sold as (
    select si.product_id pid, sum(coalesce(si.sold_qty, 0)) q,
           sum(round(coalesce(si.sold_qty, 0) * si.unit_price, 2)) rev,
           sum(round(coalesce(si.sold_qty, 0) * si.unit_cost, 2)) cg,
           sum(coalesce(si.spoiled_qty, 0)) sq, sum(round(coalesce(si.spoiled_qty, 0) * si.unit_cost, 2)) sv
      from public.session_items si join public.daily_sessions ds on ds.id = si.session_id
     where ds.business_date between p_from and p_to and ds.status in ('submitted', 'closed')
     group by 1),
  adj as (
    select a.product_id pid, sum(a.quantity) q, sum(round(a.quantity * a.unit_cost, 2)) v
      from public.stock_adjustments a
     where a.status = 'approved' and a.adjustment_type <> 'return_to_owner'
       and a.business_date between p_from and p_to
     group by 1),
  disc as (
    select x.product_id pid, sum(x.quantity) q, sum(round(x.quantity * x.unit_cost, 2)) v
      from public.stock_discrepancies x join public.daily_sessions ds on ds.id = x.session_id
     where x.status = 'recorded_as_loss' and ds.business_date between p_from and p_to
     group by 1)
  select p.id, p.name, p.department_id, p.unit,
         coalesce(sold.q, 0), coalesce(sold.rev, 0), coalesce(sold.cg, 0),
         coalesce(sold.sq, 0) + coalesce(adj.q, 0) + coalesce(disc.q, 0),
         coalesce(sold.sv, 0) + coalesce(adj.v, 0) + coalesce(disc.v, 0)
    from public.products p
    left join sold on sold.pid = p.id
    left join adj  on adj.pid = p.id
    left join disc on disc.pid = p.id
   where public.is_owner() and (sold.pid is not null or adj.pid is not null or disc.pid is not null)
   order by coalesce(sold.rev, 0) desc
$$;

create or replace function public.report_losses(p_from date, p_to date)
returns table (
  business_date date, department_id smallint, product_name text, unit text, source text,
  loss_type text, quantity numeric, value numeric, note text, session_id uuid)
language sql stable security definer set search_path = public as $$
  select * from (
    select a.business_date, p.department_id, p.name, p.unit,
           case when a.session_id is null then 'Store' else 'Session' end,
           a.adjustment_type::text, a.quantity, round(a.quantity * a.unit_cost, 2), a.reason, a.session_id
      from public.stock_adjustments a join public.products p on p.id = a.product_id
     where a.status = 'approved' and a.adjustment_type <> 'return_to_owner'
       and a.business_date between p_from and p_to
    union all
    select ds.business_date, ds.department_id, p.name, p.unit, 'Closing count', 'unexplained_missing',
           x.quantity, round(x.quantity * x.unit_cost, 2), coalesce(x.resolution_note, x.explanation), ds.id
      from public.stock_discrepancies x
      join public.daily_sessions ds on ds.id = x.session_id
      join public.products p on p.id = x.product_id
     where x.status = 'recorded_as_loss' and ds.business_date between p_from and p_to
    union all
    select ds.business_date, ds.department_id, p.name, p.unit, 'Closing review', 'spoiled_at_close',
           si.spoiled_qty, round(si.spoiled_qty * si.unit_cost, 2), null, ds.id
      from public.session_items si
      join public.daily_sessions ds on ds.id = si.session_id
      join public.products p on p.id = si.product_id
     where si.spoiled_qty > 0 and ds.business_date between p_from and p_to
  ) t
  where public.is_owner()
  order by 1 desc
$$;

-- Lock down: internal helpers are not callable from the API
revoke execute on function public._require_owner() from public, anon, authenticated;
revoke execute on function public._require_active() from public, anon, authenticated;
revoke execute on function public._lock_session(uuid) from public, anon, authenticated;
revoke execute on function public._blend_into_store(uuid, numeric, numeric) from public, anon, authenticated;
revoke execute on function public._assign_item(uuid, smallint, uuid, numeric, boolean) from public, anon, authenticated;
revoke execute on function public._recompute_item(uuid) from public, anon, authenticated;
revoke execute on function public._recompute_session(uuid) from public, anon, authenticated;
revoke execute on function public._return_item(uuid, numeric, uuid, text) from public, anon, authenticated;
revoke execute on function public._set_reason(text) from public, anon, authenticated;
