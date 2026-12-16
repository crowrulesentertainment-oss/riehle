-- Riehle Family Hub: point tracker and reward catalog
-- Apply this SQL in the Riehle Family Supabase project's SQL Editor.
create table if not exists public.family_point_transactions (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade,
 points integer not null check(points between -10000 and 10000 and points <> 0),
 reason text not null check(char_length(trim(reason)) between 1 and 180),
 transaction_type text not null default 'award' check(transaction_type in ('award','adjustment','reward_redemption')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index if not exists family_point_transactions_member_idx on public.family_point_transactions(family_id,member_id,created_at desc);
create table if not exists public.family_rewards (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 120),
 description text not null default '',
 point_cost integer not null check(point_cost between 1 and 100000),
 category text not null default 'treat',
 is_active boolean not null default true,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists family_rewards_catalog_idx on public.family_rewards(family_id,is_active,point_cost);
create table if not exists public.family_reward_redemptions (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 reward_id uuid not null references public.family_rewards(id) on delete restrict,
 member_id uuid not null references auth.users(id) on delete cascade,
 points_cost integer not null check(points_cost between 1 and 100000),
 status text not null default 'pending' check(status in ('pending','approved','rejected','fulfilled')),
 requested_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id) on delete restrict,
 reviewed_at timestamptz,
 notes text not null default ''
);
create index if not exists family_reward_redemptions_family_idx on public.family_reward_redemptions(family_id,status,requested_at desc);
alter table public.family_point_transactions enable row level security;
alter table public.family_rewards enable row level security;
alter table public.family_reward_redemptions enable row level security;
drop policy if exists "family members view point transactions" on public.family_point_transactions;
create policy "family members view point transactions" on public.family_point_transactions for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "adults manage point transactions" on public.family_point_transactions;
create policy "adults manage point transactions" on public.family_point_transactions for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and private.has_family_role(family_id,array['owner','admin','adult']) and exists(select 1 from public.family_members m where m.family_id=family_point_transactions.family_id and m.user_id=family_point_transactions.member_id and m.status='active'));
drop policy if exists "family members view rewards" on public.family_rewards;
create policy "family members view rewards" on public.family_rewards for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "adults create rewards" on public.family_rewards;
create policy "adults create rewards" on public.family_rewards for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and private.has_family_role(family_id,array['owner','admin','adult']));
drop policy if exists "adults update rewards" on public.family_rewards;
create policy "adults update rewards" on public.family_rewards for update to authenticated using(private.is_family_member(family_id) and private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.is_family_member(family_id) and private.has_family_role(family_id,array['owner','admin','adult']));
drop policy if exists "adults delete rewards" on public.family_rewards;
create policy "adults delete rewards" on public.family_rewards for delete to authenticated using(private.is_family_member(family_id) and private.has_family_role(family_id,array['owner','admin','adult']));
drop policy if exists "family members view redemptions" on public.family_reward_redemptions;
create policy "family members view redemptions" on public.family_reward_redemptions for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members request own rewards" on public.family_reward_redemptions;
create policy "members request own rewards" on public.family_reward_redemptions for insert to authenticated with check(private.is_family_member(family_id) and member_id=(select auth.uid()) and status='pending' and reviewed_by is null and exists(select 1 from public.family_rewards r where r.id=reward_id and r.family_id=family_reward_redemptions.family_id and r.is_active and r.point_cost=points_cost));
drop policy if exists "adults review redemptions" on public.family_reward_redemptions;
create policy "adults review redemptions" on public.family_reward_redemptions for update to authenticated using(private.is_family_member(family_id) and private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.is_family_member(family_id) and private.has_family_role(family_id,array['owner','admin','adult']) and reviewed_by=(select auth.uid()));
grant select,insert,update,delete on public.family_point_transactions,public.family_rewards,public.family_reward_redemptions to authenticated;
