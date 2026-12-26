-- =====================================================================
-- Bar & Butchery Management System — core schema
-- Currency: RWF · Business timezone: Africa/Kigali
-- Quantities: numeric(12,3) (bar products are forced to whole numbers)
-- Money:      numeric(14,2)
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.user_role        as enum ('owner', 'employee');
create type public.unit_kind        as enum ('unit', 'weight');
create type public.session_status   as enum ('open', 'submitted', 'closed');
create type public.payment_status   as enum ('pending', 'submitted', 'partially_paid', 'confirmed', 'discrepancy', 'closed');
create type public.payment_method   as enum ('cash', 'momo', 'bank', 'credit');
create type public.payment_kind     as enum ('cash_handover', 'momo_transfer', 'bank_transfer', 'direct_to_owner');
create type public.line_status      as enum ('submitted', 'confirmed', 'disputed');
create type public.approval_status  as enum ('pending', 'approved', 'rejected');
create type public.adjustment_type  as enum (
  'waste', 'trimming', 'spoilage', 'damage', 'breakage', 'missing',
  'giveaway', 'personal_consumption', 'return_to_owner', 'other'
);
create type public.discrepancy_status as enum ('open', 'charged_as_sale', 'recorded_as_loss', 'corrected');
create type public.location_kind    as enum ('supplier', 'store', 'employee', 'customer', 'loss');
create type public.movement_type    as enum (
  'purchase', 'assign', 'add', 'return', 'sale', 'loss',
  'carry_forward', 'store_adjustment', 'correction'
);
create type public.expense_category as enum (
  'transport', 'electricity', 'water', 'wages', 'cleaning', 'rent', 'other'
);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.kigali_today()
returns date language sql stable as $$
  select (now() at time zone 'Africa/Kigali')::date
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Departments
-- ---------------------------------------------------------------------
create table public.departments (
  id         smallint primary key,
  code       text not null unique check (code in ('bar', 'butchery')),
  name       text not null,
  unit_kind  public.unit_kind not null,
  unit_label text not null
);

insert into public.departments (id, code, name, unit_kind, unit_label) values
  (1, 'bar',      'Bar',      'unit',   'unit'),
  (2, 'butchery', 'Butchery', 'weight', 'kg');

-- ---------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text not null check (length(trim(full_name)) > 0),
  username      text not null unique,
  phone         text,
  role          public.user_role not null default 'employee',
  department_id smallint references public.departments (id),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint employee_has_department check (role = 'owner' or department_id is not null)
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Role helpers (security definer so RLS policies can call them without recursion)
create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'owner' and active
  )
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and active)
$$;

-- ---------------------------------------------------------------------
-- Business settings (single row)
-- ---------------------------------------------------------------------
create table public.business_settings (
  id                     boolean primary key default true check (id),
  business_name          text not null default 'Bar & Butchery',
  address                text,
  phone                  text,
  currency               text not null default 'RWF',
  timezone               text not null default 'Africa/Kigali',
  allow_credit_sales     boolean not null default true,
  default_opening_float  numeric(14,2) not null default 0 check (default_opening_float >= 0),
  updated_at             timestamptz not null default now()
);
insert into public.business_settings (id) values (true);
create trigger settings_touch before update on public.business_settings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Products
--   stock_qty  = stock held in the owner's store (not with employees)
--   avg_cost   = weighted average purchase cost per unit / kg
-- ---------------------------------------------------------------------
create table public.products (
  id                  uuid primary key default gen_random_uuid(),
  department_id       smallint not null references public.departments (id),
  name                text not null check (length(trim(name)) > 0),
  category            text not null default 'General',
  unit                text not null default 'bottle',
  avg_cost            numeric(14,4) not null default 0 check (avg_cost >= 0),
  selling_price       numeric(14,2) not null default 0 check (selling_price >= 0),
  stock_qty           numeric(12,3) not null default 0 check (stock_qty >= 0),
  low_stock_threshold numeric(12,3) not null default 0 check (low_stock_threshold >= 0),
  active              boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (department_id, name)
);
create index products_department_idx on public.products (department_id, active);
create trigger products_touch before update on public.products
  for each row execute function public.touch_updated_at();

-- Whole-number enforcement for departments sold by the unit
create or replace function public.assert_valid_qty(p_product uuid, p_qty numeric)
returns void language plpgsql stable as $$
declare
  v_kind public.unit_kind;
begin
  if p_qty is null then return; end if;
  if p_qty < 0 then
    raise exception 'Quantities cannot be negative' using errcode = '22023';
  end if;
  select d.unit_kind into v_kind
  from public.products p join public.departments d on d.id = p.department_id
  where p.id = p_product;
  if v_kind = 'unit' and p_qty <> trunc(p_qty) then
    raise exception 'Bar quantities must be whole numbers (got %)', p_qty using errcode = '22023';
  end if;
end $$;

create or replace function public.products_validate()
returns trigger language plpgsql as $$
declare v_kind public.unit_kind;
begin
  select unit_kind into v_kind from public.departments where id = new.department_id;
  if v_kind = 'unit' and (new.stock_qty <> trunc(new.stock_qty)
                          or new.low_stock_threshold <> trunc(new.low_stock_threshold)) then
    raise exception 'Bar stock must be whole numbers' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger products_validate before insert or update on public.products
  for each row execute function public.products_validate();

-- ---------------------------------------------------------------------
-- Price history (append-only; written by trigger)
-- ---------------------------------------------------------------------
create table public.product_prices (
  id             bigint generated always as identity primary key,
  product_id     uuid not null references public.products (id) on delete cascade,
  selling_price  numeric(14,2) not null check (selling_price >= 0),
  avg_cost       numeric(14,4) not null check (avg_cost >= 0),
  effective_from timestamptz not null default now(),
  changed_by     uuid references public.profiles (id)
);
create index product_prices_product_idx on public.product_prices (product_id, effective_from desc);

create or replace function public.products_price_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT'
     or new.selling_price is distinct from old.selling_price
     or new.avg_cost is distinct from old.avg_cost then
    insert into public.product_prices (product_id, selling_price, avg_cost, changed_by)
    values (new.id, new.selling_price, new.avg_cost, auth.uid());
  end if;
  return new;
end $$;
create trigger products_price_history after insert or update on public.products
  for each row execute function public.products_price_history();

-- ---------------------------------------------------------------------
-- Purchases (inventory batches)
-- ---------------------------------------------------------------------
create table public.inventory_batches (
  id            uuid primary key default gen_random_uuid(),
  product_id    uuid not null references public.products (id),
  quantity      numeric(12,3) not null check (quantity > 0),
  unit_cost     numeric(14,4) not null check (unit_cost >= 0),
  total_cost    numeric(14,2) generated always as (round(quantity * unit_cost, 2)) stored,
  supplier      text,
  batch_ref     text,
  purchase_date date not null default public.kigali_today(),
  notes         text,
  created_by    uuid references public.profiles (id),
  created_at    timestamptz not null default now()
);
create index inventory_batches_product_idx on public.inventory_batches (product_id, purchase_date desc);
create index inventory_batches_date_idx on public.inventory_batches (purchase_date);

-- ---------------------------------------------------------------------
-- Daily sessions
-- ---------------------------------------------------------------------
create table public.daily_sessions (
  id                      uuid primary key default gen_random_uuid(),
  department_id           smallint not null references public.departments (id),
  employee_id             uuid not null references public.profiles (id),
  business_date           date not null default public.kigali_today(),
  status                  public.session_status not null default 'open',
  payment_status          public.payment_status not null default 'pending',
  opening_float           numeric(14,2) not null default 0 check (opening_float >= 0),
  float_retained          numeric(14,2) not null default 0 check (float_retained >= 0),
  momo_received           numeric(14,2) not null default 0 check (momo_received >= 0),
  -- snapshot of closing figures (filled at submit, finalised at close)
  revenue                 numeric(14,2) not null default 0,
  cogs                    numeric(14,2) not null default 0,
  expected_cash           numeric(14,2) not null default 0,
  expected_momo           numeric(14,2) not null default 0,
  has_inferred_sales      boolean not null default false,
  received_confirmed_at   timestamptz,
  submitted_at            timestamptz,
  closed_at               timestamptz,
  opened_by               uuid references public.profiles (id),
  closed_by               uuid references public.profiles (id),
  notes                   text,
  employee_notes          text,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
-- Only one unclosed session per employee at a time
create unique index daily_sessions_one_active_per_employee
  on public.daily_sessions (employee_id) where status <> 'closed';
create index daily_sessions_date_idx on public.daily_sessions (business_date, department_id);
create index daily_sessions_employee_idx on public.daily_sessions (employee_id, business_date desc);
create trigger daily_sessions_touch before update on public.daily_sessions
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Session items: stock an employee is responsible for in a session
--   available = opening_qty + added_qty - returned_qty
--   inferred_sold = available - removed_qty - remaining_qty
--   discrepancy  = inferred_sold - declared_sold_qty   (missing stock)
--   sold_qty     = declared_sold_qty + discrepancy charged as sale
-- ---------------------------------------------------------------------
create table public.session_items (
  id                  uuid primary key default gen_random_uuid(),
  session_id          uuid not null references public.daily_sessions (id) on delete cascade,
  product_id          uuid not null references public.products (id),
  unit_price          numeric(14,2) not null check (unit_price >= 0),
  unit_cost           numeric(14,4) not null check (unit_cost >= 0),
  opening_qty         numeric(12,3) not null default 0 check (opening_qty >= 0),
  added_qty           numeric(12,3) not null default 0 check (added_qty >= 0),
  returned_qty        numeric(12,3) not null default 0 check (returned_qty >= 0),
  removed_qty         numeric(12,3) not null default 0 check (removed_qty >= 0),
  recorded_sales_qty  numeric(12,3) not null default 0 check (recorded_sales_qty >= 0),
  remaining_qty       numeric(12,3) check (remaining_qty >= 0),
  declared_sold_qty   numeric(12,3) check (declared_sold_qty >= 0),
  sold_qty            numeric(12,3) check (sold_qty >= 0),
  discrepancy_qty     numeric(12,3) not null default 0,
  sold_is_inferred    boolean not null default false,
  carry_forward_qty   numeric(12,3) check (carry_forward_qty >= 0),
  spoiled_qty         numeric(12,3) check (spoiled_qty >= 0),
  received_confirmed  boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (session_id, product_id),
  constraint returned_not_more_than_given check (returned_qty <= opening_qty + added_qty)
);
create index session_items_product_idx on public.session_items (product_id);
create trigger session_items_touch before update on public.session_items
  for each row execute function public.touch_updated_at();

create or replace function public.session_items_validate()
returns trigger language plpgsql as $$
begin
  perform public.assert_valid_qty(new.product_id, new.opening_qty);
  perform public.assert_valid_qty(new.product_id, new.added_qty);
  perform public.assert_valid_qty(new.product_id, new.returned_qty);
  perform public.assert_valid_qty(new.product_id, new.removed_qty);
  perform public.assert_valid_qty(new.product_id, new.remaining_qty);
  perform public.assert_valid_qty(new.product_id, new.declared_sold_qty);
  perform public.assert_valid_qty(new.product_id, new.sold_qty);
  perform public.assert_valid_qty(new.product_id, new.carry_forward_qty);
  perform public.assert_valid_qty(new.product_id, new.spoiled_qty);
  return new;
end $$;
create trigger session_items_validate before insert or update on public.session_items
  for each row execute function public.session_items_validate();

-- ---------------------------------------------------------------------
-- Stock movement ledger (append-only)
-- ---------------------------------------------------------------------
create table public.stock_movements (
  id             bigint generated always as identity primary key,
  product_id     uuid not null references public.products (id),
  session_id     uuid references public.daily_sessions (id),
  movement_type  public.movement_type not null,
  from_location  public.location_kind not null,
  to_location    public.location_kind not null,
  quantity       numeric(12,3) not null check (quantity > 0),
  unit_cost      numeric(14,4) not null default 0,
  reference_id   uuid,
  note           text,
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);
create index stock_movements_product_idx on public.stock_movements (product_id, created_at desc);
create index stock_movements_session_idx on public.stock_movements (session_id);
create index stock_movements_created_idx on public.stock_movements (created_at);

-- ---------------------------------------------------------------------
-- Recorded sales (optional during the day)
-- ---------------------------------------------------------------------
create table public.sales (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.daily_sessions (id) on delete cascade,
  session_item_id uuid not null references public.session_items (id) on delete cascade,
  product_id      uuid not null references public.products (id),
  quantity        numeric(12,3) not null check (quantity > 0),
  unit_price      numeric(14,2) not null check (unit_price >= 0),
  amount          numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  payment_method  public.payment_method not null default 'cash',
  voided          boolean not null default false,
  voided_reason   text,
  recorded_by     uuid references public.profiles (id),
  created_at      timestamptz not null default now()
);
create index sales_session_idx on public.sales (session_id);

-- ---------------------------------------------------------------------
-- Stock adjustments (waste, damage, returns...)
-- ---------------------------------------------------------------------
create table public.stock_adjustments (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid references public.daily_sessions (id) on delete cascade,
  session_item_id uuid references public.session_items (id) on delete cascade,
  product_id      uuid not null references public.products (id),
  adjustment_type public.adjustment_type not null,
  quantity        numeric(12,3) not null check (quantity > 0),
  unit_cost       numeric(14,4) not null default 0,
  reason          text not null check (length(trim(reason)) > 0),
  status          public.approval_status not null default 'pending',
  reported_by     uuid references public.profiles (id),
  reviewed_by     uuid references public.profiles (id),
  reviewed_at     timestamptz,
  review_note     text,
  business_date   date not null default public.kigali_today(),
  created_at      timestamptz not null default now()
);
create index stock_adjustments_session_idx on public.stock_adjustments (session_id);
create index stock_adjustments_date_idx on public.stock_adjustments (business_date, status);

-- ---------------------------------------------------------------------
-- Stock discrepancies (missing / unexplained stock found at closing)
-- ---------------------------------------------------------------------
create table public.stock_discrepancies (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references public.daily_sessions (id) on delete cascade,
  session_item_id uuid not null references public.session_items (id) on delete cascade,
  product_id      uuid not null references public.products (id),
  quantity        numeric(12,3) not null,          -- positive = missing, negative = surplus
  unit_cost       numeric(14,4) not null,
  unit_price      numeric(14,2) not null,
  explanation     text,
  status          public.discrepancy_status not null default 'open',
  resolution_note text,
  resolved_by     uuid references public.profiles (id),
  resolved_at     timestamptz,
  created_at      timestamptz not null default now(),
  unique (session_item_id)
);
create index stock_discrepancies_status_idx on public.stock_discrepancies (status);

-- ---------------------------------------------------------------------
-- Payments (employee handovers and direct customer payments)
-- ---------------------------------------------------------------------
create table public.payments (
  id               uuid primary key default gen_random_uuid(),
  session_id       uuid not null references public.daily_sessions (id) on delete cascade,
  kind             public.payment_kind not null,
  method           public.payment_method not null,
  amount           numeric(14,2) not null check (amount >= 0),
  confirmed_amount numeric(14,2) check (confirmed_amount >= 0),
  reference        text,
  status           public.line_status not null default 'submitted',
  note             text,
  submitted_by     uuid references public.profiles (id),
  confirmed_by     uuid references public.profiles (id),
  confirmed_at     timestamptz,
  created_at       timestamptz not null default now()
);
create index payments_session_idx on public.payments (session_id);

-- ---------------------------------------------------------------------
-- Credit sales & customer repayments
-- ---------------------------------------------------------------------
create table public.credit_sales (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid references public.daily_sessions (id) on delete cascade,
  department_id  smallint not null references public.departments (id),
  customer_name  text not null check (length(trim(customer_name)) > 0),
  customer_phone text,
  amount         numeric(14,2) not null check (amount > 0),
  amount_paid    numeric(14,2) not null default 0 check (amount_paid >= 0),
  status         public.approval_status not null default 'pending',
  note           text,
  business_date  date not null default public.kigali_today(),
  created_by     uuid references public.profiles (id),
  created_at     timestamptz not null default now(),
  constraint credit_paid_le_amount check (amount_paid <= amount)
);
create index credit_sales_open_idx on public.credit_sales (status) where amount_paid < amount;

create table public.credit_repayments (
  id             uuid primary key default gen_random_uuid(),
  credit_sale_id uuid not null references public.credit_sales (id) on delete cascade,
  amount         numeric(14,2) not null check (amount > 0),
  method         public.payment_method not null check (method <> 'credit'),
  received_at    timestamptz not null default now(),
  recorded_by    uuid references public.profiles (id)
);

-- ---------------------------------------------------------------------
-- Expenses (department_id null = shared, deducted once in combined)
-- ---------------------------------------------------------------------
create table public.expenses (
  id             uuid primary key default gen_random_uuid(),
  expense_date   date not null default public.kigali_today(),
  department_id  smallint references public.departments (id),
  category       public.expense_category not null,
  description    text not null check (length(trim(description)) > 0),
  amount         numeric(14,2) not null check (amount > 0),
  payment_method public.payment_method not null default 'cash',
  session_id     uuid references public.daily_sessions (id) on delete set null,
  status         public.approval_status not null default 'approved',
  recorded_by    uuid references public.profiles (id),
  approved_by    uuid references public.profiles (id),
  created_at     timestamptz not null default now()
);
create index expenses_date_idx on public.expenses (expense_date, department_id);
create index expenses_session_idx on public.expenses (session_id);

-- ---------------------------------------------------------------------
-- Correction requests from employees on closed records
-- ---------------------------------------------------------------------
create table public.correction_requests (
  id           uuid primary key default gen_random_uuid(),
  session_id   uuid not null references public.daily_sessions (id) on delete cascade,
  requested_by uuid not null references public.profiles (id),
  description  text not null check (length(trim(description)) > 0),
  status       public.approval_status not null default 'pending',
  reviewed_by  uuid references public.profiles (id),
  reviewed_at  timestamptz,
  review_note  text,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id          bigint generated always as identity primary key,
  table_name  text not null,
  record_id   text,
  action      text not null,
  old_data    jsonb,
  new_data    jsonb,
  reason      text,
  actor_id    uuid references public.profiles (id),
  created_at  timestamptz not null default now()
);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);

create or replace function public.audit_trigger()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_reason text := nullif(current_setting('app.audit_reason', true), '');
begin
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return new;
  end if;
  insert into public.audit_logs (table_name, record_id, action, old_data, new_data, reason, actor_id)
  values (tg_table_name, coalesce(v_new->>'id', v_old->>'id'), lower(tg_op), v_old, v_new, v_reason, auth.uid());
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','products','inventory_batches','daily_sessions','session_items',
    'stock_adjustments','stock_discrepancies','payments','credit_sales',
    'credit_repayments','expenses','business_settings','correction_requests'
  ] loop
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each row execute function public.audit_trigger()', t || '_audit', t);
  end loop;
end $$;

-- Closed sessions cannot be silently edited: only owner-run correction
-- functions (which set app.allow_closed_edit) may change them.
create or replace function public.guard_closed_session()
returns trigger language plpgsql as $$
declare v_status public.session_status;
begin
  if tg_table_name = 'daily_sessions' then
    v_status := old.status;
  else
    select status into v_status from public.daily_sessions
    where id = coalesce(old.session_id, new.session_id);
  end if;
  if v_status = 'closed' and coalesce(current_setting('app.allow_closed_edit', true), '') <> 'on' then
    raise exception 'This session is closed. Use the correction workflow to change it.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;

create trigger daily_sessions_guard before update or delete on public.daily_sessions
  for each row execute function public.guard_closed_session();
create trigger session_items_guard before insert or update or delete on public.session_items
  for each row execute function public.guard_closed_session();
create trigger sales_guard before insert or update or delete on public.sales
  for each row execute function public.guard_closed_session();
create trigger payments_guard before insert or update or delete on public.payments
  for each row execute function public.guard_closed_session();
