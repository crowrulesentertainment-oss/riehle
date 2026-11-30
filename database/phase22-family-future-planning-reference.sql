-- Phase 22 — Family Goals, Dreams & Future Planning Center
create table if not exists public.family_future_plans (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 plan_type text not null check (plan_type in ('dream','bucket_list','vision','project','milestone')),
 title text not null check (length(trim(title)) between 1 and 180),
 description text not null default '',
 category text not null default 'General',
 assigned_to uuid references auth.users(id) on delete set null,
 target_date date,
 status text not null default 'planned' check (status in ('planned','in_progress','completed','paused')),
 progress integer not null default 0 check (progress between 0 and 100),
 image_url text,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique (id,family_id)
);
create table if not exists public.family_future_project_steps (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 plan_id uuid not null,
 title text not null check (length(trim(title)) between 1 and 180),
 assigned_to uuid references auth.users(id) on delete set null,
 due_date date,
 is_completed boolean not null default false,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 foreign key (plan_id,family_id) references public.family_future_plans(id,family_id) on delete cascade
);
create index if not exists family_future_plans_family_created_idx on public.family_future_plans(family_id,created_at desc);
create index if not exists family_future_plans_family_type_idx on public.family_future_plans(family_id,plan_type);
create index if not exists family_future_project_steps_plan_idx on public.family_future_project_steps(plan_id,due_date);
alter table public.family_future_plans enable row level security;
alter table public.family_future_project_steps enable row level security;
grant select,insert,update,delete on public.family_future_plans,public.family_future_project_steps to authenticated;
revoke all on public.family_future_plans,public.family_future_project_steps from anon;
create policy "family future plans read" on public.family_future_plans for select to authenticated using (private.is_family_member(family_id));
create policy "family future plans insert" on public.family_future_plans for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()) and (assigned_to is null or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family future plans update" on public.family_future_plans for update to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check (private.is_family_member(family_id) and (assigned_to is null or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family future plans delete" on public.family_future_plans for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family future steps read" on public.family_future_project_steps for select to authenticated using (private.is_family_member(family_id));
create policy "family future steps insert" on public.family_future_project_steps for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()) and exists (select 1 from public.family_future_plans p where p.id=plan_id and p.family_id=family_future_project_steps.family_id) and (assigned_to is null or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family future steps update" on public.family_future_project_steps for update to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check (private.is_family_member(family_id) and (assigned_to is null or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family future steps delete" on public.family_future_project_steps for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
