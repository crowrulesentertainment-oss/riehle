-- Phase 25 — Family Recreation, Hobbies & Entertainment Center
-- Applied to Supabase project knmumexvxpesodavpbtf.
create table if not exists public.family_recreation_activities (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 category text not null check(category in ('movie_night','game_night','hobby','sports','outdoor','local_outing','other')),
 title text not null check(length(trim(title)) between 1 and 180), details text not null default '',
 status text not null default 'idea' check(status in ('wishlist','idea','planned','completed')), planned_for date,
 location text not null default '', estimated_cost numeric(10,2) check(estimated_cost is null or estimated_cost>=0),
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);
create table if not exists public.family_recreation_challenges (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 180), details text not null default '',
 starts_on date, ends_on date, goal integer not null default 1 check(goal>0), progress integer not null default 0 check(progress>=0),
 status text not null default 'active' check(status in ('active','completed','paused')),
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(), check(progress<=goal)
);
create index if not exists family_recreation_activities_idx on public.family_recreation_activities(family_id,status,planned_for);
create index if not exists family_recreation_challenges_idx on public.family_recreation_challenges(family_id,status,ends_on);
alter table public.family_recreation_activities enable row level security; alter table public.family_recreation_challenges enable row level security;
grant select,insert,update,delete on public.family_recreation_activities,public.family_recreation_challenges to authenticated;
revoke all on public.family_recreation_activities,public.family_recreation_challenges from anon;
drop policy if exists "recreation activities family read" on public.family_recreation_activities; create policy "recreation activities family read" on public.family_recreation_activities for select to authenticated using (private.is_family_member(family_id));
drop policy if exists "recreation activities family insert" on public.family_recreation_activities; create policy "recreation activities family insert" on public.family_recreation_activities for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "recreation activities family update" on public.family_recreation_activities; create policy "recreation activities family update" on public.family_recreation_activities for update to authenticated using (private.is_family_member(family_id)) with check (private.is_family_member(family_id));
drop policy if exists "recreation activities family delete" on public.family_recreation_activities; create policy "recreation activities family delete" on public.family_recreation_activities for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "recreation challenges family read" on public.family_recreation_challenges; create policy "recreation challenges family read" on public.family_recreation_challenges for select to authenticated using (private.is_family_member(family_id));
drop policy if exists "recreation challenges family insert" on public.family_recreation_challenges; create policy "recreation challenges family insert" on public.family_recreation_challenges for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "recreation challenges family update" on public.family_recreation_challenges; create policy "recreation challenges family update" on public.family_recreation_challenges for update to authenticated using (private.is_family_member(family_id)) with check (private.is_family_member(family_id));
drop policy if exists "recreation challenges family delete" on public.family_recreation_challenges; create policy "recreation challenges family delete" on public.family_recreation_challenges for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
