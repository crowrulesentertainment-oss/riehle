-- Riehle Family Hub Phase 7: private adult-only household finance.
-- Tables have been applied to the linked Supabase project.
-- All finance records are restricted to owner, admin and adult family roles.
create table if not exists public.family_monthly_budgets (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 month_start date not null, category text not null check(char_length(trim(category)) between 1 and 80),
 planned_amount numeric(12,2) not null check(planned_amount>=0), created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(family_id,month_start,category));
create index if not exists family_monthly_budgets_month_idx on public.family_monthly_budgets(family_id,month_start);
alter table public.family_monthly_budgets enable row level security;
create table if not exists public.family_budget_entries (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 entry_type text not null check(entry_type in ('expense','income')), category text not null check(char_length(trim(category)) between 1 and 80),
 amount numeric(12,2) not null check(amount>0), entry_date date not null default current_date, description text not null default '',
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now());
create index if not exists family_budget_entries_date_idx on public.family_budget_entries(family_id,entry_date desc);
alter table public.family_budget_entries enable row level security;
create table if not exists public.family_bills (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140), amount numeric(12,2) not null check(amount>=0),
 due_date date not null, recurrence text not null default 'one_time' check(recurrence in ('one_time','weekly','monthly','quarterly','yearly')),
 status text not null default 'unpaid' check(status in ('unpaid','paid')), paid_at timestamptz, notes text not null default '',
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now());
create index if not exists family_bills_due_idx on public.family_bills(family_id,due_date,status);
alter table public.family_bills enable row level security;
create table if not exists public.family_savings_goals (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140), target_amount numeric(12,2) not null check(target_amount>0),
 current_amount numeric(12,2) not null default 0 check(current_amount>=0), target_date date, notes text not null default '',
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create index if not exists family_savings_goals_idx on public.family_savings_goals(family_id,target_date);
alter table public.family_savings_goals enable row level security;

-- Apply the same adult-only access boundary to all four tables.
do $$
declare t text;
begin
 foreach t in array array['family_monthly_budgets','family_budget_entries','family_bills','family_savings_goals'] loop
  execute format('drop policy if exists "adults view finance" on public.%I',t);
  execute format('create policy "adults view finance" on public.%I for select to authenticated using(private.has_family_role(family_id,array[''owner'',''admin'',''adult'']))',t);
  execute format('drop policy if exists "adults add finance" on public.%I',t);
  execute format('create policy "adults add finance" on public.%I for insert to authenticated with check(private.has_family_role(family_id,array[''owner'',''admin'',''adult'']) and created_by=(select auth.uid()))',t);
  execute format('drop policy if exists "adults update finance" on public.%I',t);
  execute format('create policy "adults update finance" on public.%I for update to authenticated using(private.has_family_role(family_id,array[''owner'',''admin'',''adult''])) with check(private.has_family_role(family_id,array[''owner'',''admin'',''adult'']))',t);
  execute format('drop policy if exists "adults delete finance" on public.%I',t);
  execute format('create policy "adults delete finance" on public.%I for delete to authenticated using(private.has_family_role(family_id,array[''owner'',''admin'',''adult'']))',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 end loop;
end $$;
