-- Phase 16 reference: shared household expenses.
-- The existing family_financial_milestones table and adult-only policies are reused.
create table if not exists public.family_shared_expenses (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160), amount numeric(12,2) not null check(amount>0),
 category text not null default 'Other', expense_date date not null default current_date,
 paid_by_user_id uuid not null references auth.users(id), notes text not null default '',
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create table if not exists public.family_expense_shares (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 expense_id uuid not null references public.family_shared_expenses(id) on delete cascade,
 member_id uuid not null references auth.users(id), share_amount numeric(12,2) not null check(share_amount>=0),
 settled boolean not null default false, created_at timestamptz not null default now(), unique(expense_id,member_id)
);
create index if not exists family_shared_expenses_family_date_idx on public.family_shared_expenses(family_id,expense_date desc);
create index if not exists family_expense_shares_family_member_idx on public.family_expense_shares(family_id,member_id);
alter table public.family_shared_expenses enable row level security;
alter table public.family_expense_shares enable row level security;
drop policy if exists "adults view shared expenses" on public.family_shared_expenses;
create policy "adults view shared expenses" on public.family_shared_expenses for select to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
drop policy if exists "adults add shared expenses" on public.family_shared_expenses;
create policy "adults add shared expenses" on public.family_shared_expenses for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin','adult']) and created_by=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_shared_expenses.family_id and m.user_id=paid_by_user_id and m.status='active'));
drop policy if exists "adults update shared expenses" on public.family_shared_expenses;
create policy "adults update shared expenses" on public.family_shared_expenses for update to authenticated using(private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.has_family_role(family_id,array['owner','admin','adult']) and exists(select 1 from public.family_members m where m.family_id=family_shared_expenses.family_id and m.user_id=paid_by_user_id and m.status='active'));
drop policy if exists "adults delete shared expenses" on public.family_shared_expenses;
create policy "adults delete shared expenses" on public.family_shared_expenses for delete to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
drop policy if exists "adults view expense shares" on public.family_expense_shares;
create policy "adults view expense shares" on public.family_expense_shares for select to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
drop policy if exists "adults add expense shares" on public.family_expense_shares;
create policy "adults add expense shares" on public.family_expense_shares for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin','adult']) and exists(select 1 from public.family_shared_expenses e where e.id=expense_id and e.family_id=family_expense_shares.family_id) and exists(select 1 from public.family_members m where m.family_id=family_expense_shares.family_id and m.user_id=member_id and m.status='active'));
drop policy if exists "adults update expense shares" on public.family_expense_shares;
create policy "adults update expense shares" on public.family_expense_shares for update to authenticated using(private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.has_family_role(family_id,array['owner','admin','adult']) and exists(select 1 from public.family_shared_expenses e where e.id=expense_id and e.family_id=family_expense_shares.family_id) and exists(select 1 from public.family_members m where m.family_id=family_expense_shares.family_id and m.user_id=member_id and m.status='active'));
drop policy if exists "adults delete expense shares" on public.family_expense_shares;
create policy "adults delete expense shares" on public.family_expense_shares for delete to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
grant select,insert,update,delete on public.family_shared_expenses,public.family_expense_shares to authenticated;
