-- Phase 26 — Family Community, Volunteering & Giving Center
-- Applied to Supabase project knmumexvxpesodavpbtf.
create table if not exists public.family_community_projects (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 project_type text not null check(project_type in ('volunteer','community_service','fundraiser','family_help','giving_goal','opportunity')),
 title text not null check(length(trim(title)) between 1 and 180), details text not null default '',
 organization text not null default '', location text not null default '', starts_on date, ends_on date,
 status text not null default 'planned' check(status in ('idea','planned','active','completed','cancelled')),
 target_amount numeric(10,2) check(target_amount is null or target_amount>=0),
 target_hours numeric(8,2) check(target_hours is null or target_hours>=0),
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);
create table if not exists public.family_community_logs (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 project_id uuid references public.family_community_projects(id) on delete set null,
 activity_type text not null check(activity_type in ('volunteer_hours','donation','fundraising','helping_relative','act_of_kindness','community_service')),
 title text not null check(length(trim(title)) between 1 and 180), details text not null default '',
 activity_date date not null default current_date, hours numeric(8,2) check(hours is null or hours>=0),
 amount numeric(10,2) check(amount is null or amount>=0), organization text not null default '',
 member_id uuid references public.family_members(id) on delete set null,
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);
create index if not exists family_community_projects_idx on public.family_community_projects(family_id,status,starts_on);
create index if not exists family_community_logs_idx on public.family_community_logs(family_id,activity_date desc);
alter table public.family_community_projects enable row level security;
alter table public.family_community_logs enable row level security;
grant select,insert,update,delete on public.family_community_projects,public.family_community_logs to authenticated;
revoke all on public.family_community_projects,public.family_community_logs from anon;
drop policy if exists "community projects family read" on public.family_community_projects;
create policy "community projects family read" on public.family_community_projects for select to authenticated using (private.is_family_member(family_id));
drop policy if exists "community projects family insert" on public.family_community_projects;
create policy "community projects family insert" on public.family_community_projects for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "community projects family update" on public.family_community_projects;
create policy "community projects family update" on public.family_community_projects for update to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "community projects family delete" on public.family_community_projects;
create policy "community projects family delete" on public.family_community_projects for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "community logs family read" on public.family_community_logs;
create policy "community logs family read" on public.family_community_logs for select to authenticated using (private.is_family_member(family_id));
drop policy if exists "community logs family insert" on public.family_community_logs;
create policy "community logs family insert" on public.family_community_logs for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()) and (project_id is null or exists(select 1 from public.family_community_projects p where p.id=project_id and p.family_id=family_id)) and (member_id is null or exists(select 1 from public.family_members m where m.id=member_id and m.family_id=family_id)));
drop policy if exists "community logs family update" on public.family_community_logs;
create policy "community logs family update" on public.family_community_logs for update to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])) and (project_id is null or exists(select 1 from public.family_community_projects p where p.id=project_id and p.family_id=family_id)) and (member_id is null or exists(select 1 from public.family_members m where m.id=member_id and m.family_id=family_id)));
drop policy if exists "community logs family delete" on public.family_community_logs;
create policy "community logs family delete" on public.family_community_logs for delete to authenticated using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
