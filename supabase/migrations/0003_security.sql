-- =====================================================================
-- Row level security. Employees only ever read their own sessions;
-- every write that matters goes through the functions in 0002, which
-- check permissions themselves. Tables without a write policy cannot
-- be written to directly by API users at all.
-- =====================================================================

create or replace function public.owns_session(p_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.daily_sessions
    where id = p_session and employee_id = auth.uid()
  ) and public.is_active_user()
$$;

alter table public.departments          enable row level security;
alter table public.profiles             enable row level security;
alter table public.business_settings    enable row level security;
alter table public.products             enable row level security;
alter table public.product_prices       enable row level security;
alter table public.inventory_batches    enable row level security;
alter table public.daily_sessions       enable row level security;
alter table public.session_items        enable row level security;
alter table public.stock_movements      enable row level security;
alter table public.sales                enable row level security;
alter table public.stock_adjustments    enable row level security;
alter table public.stock_discrepancies  enable row level security;
alter table public.payments             enable row level security;
alter table public.credit_sales         enable row level security;
alter table public.credit_repayments    enable row level security;
alter table public.expenses             enable row level security;
alter table public.correction_requests  enable row level security;
alter table public.audit_logs           enable row level security;

-- Reference data
create policy departments_read on public.departments
  for select to authenticated using (true);

create policy settings_read on public.business_settings
  for select to authenticated using (public.is_active_user());
create policy settings_owner_update on public.business_settings
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- Profiles: you see yourself, the owner sees everyone.
-- Accounts are created server-side with the service role.
create policy profiles_read on public.profiles
  for select to authenticated using (id = auth.uid() or public.is_owner());
create policy profiles_owner_update on public.profiles
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

-- Products: everyone active can read (employees need names/prices);
-- only the owner can create or change them. Stock and average cost are
-- changed only by functions (see column privileges below).
create policy products_read on public.products
  for select to authenticated using (public.is_active_user());
create policy products_owner_insert on public.products
  for insert to authenticated with check (public.is_owner());
create policy products_owner_update on public.products
  for update to authenticated using (public.is_owner()) with check (public.is_owner());

revoke insert, update on public.products from authenticated;
grant insert (department_id, name, category, unit, selling_price, low_stock_threshold, active)
  on public.products to authenticated;
grant update (name, category, unit, selling_price, low_stock_threshold, active)
  on public.products to authenticated;

create policy product_prices_owner on public.product_prices
  for select to authenticated using (public.is_owner());
create policy batches_owner on public.inventory_batches
  for select to authenticated using (public.is_owner());
create policy movements_read on public.stock_movements
  for select to authenticated using (public.is_owner() or (session_id is not null and public.owns_session(session_id)));

-- Session data: read own or all (owner). No direct writes.
create policy sessions_read on public.daily_sessions
  for select to authenticated using (public.is_owner() or (employee_id = auth.uid() and public.is_active_user()));
create policy session_items_read on public.session_items
  for select to authenticated using (public.is_owner() or public.owns_session(session_id));
create policy sales_read on public.sales
  for select to authenticated using (public.is_owner() or public.owns_session(session_id));
create policy adjustments_read on public.stock_adjustments
  for select to authenticated using (public.is_owner() or (session_id is not null and public.owns_session(session_id)));
create policy discrepancies_read on public.stock_discrepancies
  for select to authenticated using (public.is_owner() or public.owns_session(session_id));
create policy payments_read on public.payments
  for select to authenticated using (public.is_owner() or public.owns_session(session_id));
create policy credit_read on public.credit_sales
  for select to authenticated using (public.is_owner() or (session_id is not null and public.owns_session(session_id)));
create policy credit_repayments_owner on public.credit_repayments
  for select to authenticated using (public.is_owner());
create policy corrections_read on public.correction_requests
  for select to authenticated using (public.is_owner() or requested_by = auth.uid());

-- Expenses: owner records general expenses directly (not tied to a session).
create policy expenses_read on public.expenses
  for select to authenticated using (public.is_owner() or (session_id is not null and public.owns_session(session_id)));
create policy expenses_owner_insert on public.expenses
  for insert to authenticated with check (public.is_owner() and session_id is null);
create policy expenses_owner_update on public.expenses
  for update to authenticated using (public.is_owner() and session_id is null)
  with check (public.is_owner() and session_id is null);

create policy audit_owner on public.audit_logs
  for select to authenticated using (public.is_owner());

-- Anonymous visitors get nothing
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
