-- Phase 17: Family Home & Property Management
-- Existing family_home_tasks remains the shared one-off maintenance, repair, cleaning and seasonal task list.
create table if not exists public.family_home_assets (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 item_name text not null check(char_length(trim(item_name)) between 1 and 160), category text not null default 'Appliance',
 brand text not null default '', model_number text not null default '', serial_number text not null default '',
 purchase_date date, purchase_price numeric(12,2) check(purchase_price is null or purchase_price>=0),
 warranty_expires date, retailer text not null default '', location text not null default '', notes text not null default '',
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table if not exists public.family_home_utilities (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 utility_name text not null check(char_length(trim(utility_name)) between 1 and 120), provider text not null default '',
 account_reference text not null default '', monthly_estimate numeric(12,2) check(monthly_estimate is null or monthly_estimate>=0),
 due_day smallint check(due_day is null or due_day between 1 and 31), website text not null default '',
 notes text not null default '', created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table if not exists public.family_home_maintenance (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160), area text not null default 'General',
 interval_months smallint not null check(interval_months between 1 and 120), last_completed date, next_due date not null,
 assigned_to uuid references auth.users(id), notes text not null default '',
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create index if not exists family_home_assets_family_idx on public.family_home_assets(family_id,item_name);
create index if not exists family_home_utilities_family_idx on public.family_home_utilities(family_id,utility_name);
create index if not exists family_home_maintenance_due_idx on public.family_home_maintenance(family_id,next_due);
alter table public.family_home_assets enable row level security;
alter table public.family_home_utilities enable row level security;
alter table public.family_home_maintenance enable row level security;
create policy "members view home assets" on public.family_home_assets for select to authenticated using(private.is_family_member(family_id));
create policy "adults add home assets" on public.family_home_assets for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin','adult']) and created_by=(select auth.uid()));
create policy "adults update home assets" on public.family_home_assets for update to authenticated using(private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.has_family_role(family_id,array['owner','admin','adult']));
create policy "adults delete home assets" on public.family_home_assets for delete to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
create policy "members view home utilities" on public.family_home_utilities for select to authenticated using(private.is_family_member(family_id));
create policy "adults add home utilities" on public.family_home_utilities for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin','adult']) and created_by=(select auth.uid()));
create policy "adults update home utilities" on public.family_home_utilities for update to authenticated using(private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.has_family_role(family_id,array['owner','admin','adult']));
create policy "adults delete home utilities" on public.family_home_utilities for delete to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
create policy "members view home maintenance" on public.family_home_maintenance for select to authenticated using(private.is_family_member(family_id));
create policy "adults add home maintenance" on public.family_home_maintenance for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin','adult']) and created_by=(select auth.uid()) and (assigned_to is null or exists(select 1 from public.family_members m where m.family_id=family_home_maintenance.family_id and m.user_id=assigned_to and m.status='active')));
create policy "adults update home maintenance" on public.family_home_maintenance for update to authenticated using(private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.has_family_role(family_id,array['owner','admin','adult']) and (assigned_to is null or exists(select 1 from public.family_members m where m.family_id=family_home_maintenance.family_id and m.user_id=assigned_to and m.status='active')));
create policy "adults delete home maintenance" on public.family_home_maintenance for delete to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
grant select,insert,update,delete on public.family_home_assets,public.family_home_utilities,public.family_home_maintenance to authenticated;
revoke all on public.family_home_assets,public.family_home_utilities,public.family_home_maintenance from anon;
