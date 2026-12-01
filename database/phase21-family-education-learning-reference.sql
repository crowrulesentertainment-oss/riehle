-- Phase 21 — Family Education, Learning & Personal Development
-- Reference snapshot for the live Phase 21 tables. RLS policy intent is described below.
create table if not exists public.family_education_profiles (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 member_user_id uuid not null references auth.users(id) on delete cascade, institution text not null,
 education_type text not null default 'School', level text, program text, instructor text,
 start_date date, end_date date, notes text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.family_learning_goals (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 assigned_user_id uuid references auth.users(id) on delete set null, goal_title text not null,
 category text not null default 'Personal growth', target_date date,
 progress integer not null default 0 check(progress between 0 and 100),
 status text not null default 'in_progress' check(status in ('planned','in_progress','completed')),
 notes text not null default '', created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.family_learning_items (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 assigned_user_id uuid references auth.users(id) on delete set null,
 item_type text not null check(item_type in ('course','reading','skill','certificate','assignment','study_session','family_activity')),
 item_title text not null, provider text, resource_url text, scheduled_for timestamptz, due_date date,
 progress integer not null default 0 check(progress between 0 and 100), completed_at timestamptz,
 certificate_issuer text, certificate_date date, notes text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.family_education_profiles enable row level security;
alter table public.family_learning_goals enable row level security;
alter table public.family_learning_items enable row level security;
grant select,insert,update,delete on public.family_education_profiles,public.family_learning_goals,public.family_learning_items to authenticated;
revoke all on public.family_education_profiles,public.family_learning_goals,public.family_learning_items from anon;
drop policy if exists "family education profiles read" on public.family_education_profiles;
create policy "family education profiles read" on public.family_education_profiles for select to authenticated using (private.is_family_member(family_id));
drop policy if exists "family education profiles insert" on public.family_education_profiles;
create policy "family education profiles insert" on public.family_education_profiles for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()) and (member_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family education profiles update" on public.family_education_profiles;
create policy "family education profiles update" on public.family_education_profiles for update to authenticated using (private.is_family_member(family_id) and (member_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check (private.is_family_member(family_id) and (member_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family education profiles delete" on public.family_education_profiles;
create policy "family education profiles delete" on public.family_education_profiles for delete to authenticated using (private.is_family_member(family_id) and (member_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));

drop policy if exists "family learning goals read" on public.family_learning_goals;
create policy "family learning goals read" on public.family_learning_goals for select to authenticated using (private.is_family_member(family_id));
drop policy if exists "family learning goals insert" on public.family_learning_goals;
create policy "family learning goals insert" on public.family_learning_goals for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()) and (assigned_user_id is null or assigned_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family learning goals update" on public.family_learning_goals;
create policy "family learning goals update" on public.family_learning_goals for update to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check (private.is_family_member(family_id) and (assigned_user_id is null or assigned_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family learning goals delete" on public.family_learning_goals;
create policy "family learning goals delete" on public.family_learning_goals for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));

drop policy if exists "family learning items read" on public.family_learning_items;
create policy "family learning items read" on public.family_learning_items for select to authenticated using (private.is_family_member(family_id));
drop policy if exists "family learning items insert" on public.family_learning_items;
create policy "family learning items insert" on public.family_learning_items for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()) and (assigned_user_id is null or assigned_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family learning items update" on public.family_learning_items;
create policy "family learning items update" on public.family_learning_items for update to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check (private.is_family_member(family_id) and (assigned_user_id is null or assigned_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family learning items delete" on public.family_learning_items;
create policy "family learning items delete" on public.family_learning_items for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
