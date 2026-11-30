-- Riehle Family Hub Phase 3 reference. Apply only after reviewing the existing live schema.
create table if not exists public.family_events (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140), description text not null default '',
 event_type text not null default 'family' check(event_type in ('family','birthday','anniversary','holiday','appointment','school','work','other')),
 starts_at timestamptz not null, ends_at timestamptz, all_day boolean not null default false, location text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(ends_at is null or ends_at>=starts_at)
);
create table if not exists public.family_goals (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140), description text not null default '',
 goal_type text not null default 'family' check(goal_type in ('family','personal','resolution')),
 assigned_to uuid references auth.users(id) on delete set null, target_date date,
 status text not null default 'in_progress' check(status in ('in_progress','completed','paused')), progress integer not null default 0 check(progress between 0 and 100),
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.family_journals (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 author_id uuid not null references auth.users(id) on delete cascade, title text not null default '',
 body text not null check(char_length(trim(body)) between 1 and 12000),
 entry_date date not null default ((now() at time zone 'America/Los_Angeles')::date),
 visibility text not null default 'private' check(visibility in ('private','family')), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists family_events_family_starts_idx on public.family_events(family_id,starts_at);
create index if not exists family_events_created_by_idx on public.family_events(created_by);
create index if not exists family_goals_family_status_idx on public.family_goals(family_id,status,target_date);
create index if not exists family_goals_assigned_idx on public.family_goals(assigned_to);
create index if not exists family_goals_created_by_idx on public.family_goals(created_by);
create index if not exists family_journals_family_date_idx on public.family_journals(family_id,entry_date desc);
create index if not exists family_journals_author_date_idx on public.family_journals(author_id,entry_date desc);
alter table public.family_events enable row level security;
alter table public.family_goals enable row level security;
alter table public.family_journals enable row level security;
drop policy if exists "family members view events" on public.family_events;
create policy "family members view events" on public.family_events for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members create events" on public.family_events;
create policy "members create events" on public.family_events for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "authors and adults update events" on public.family_events;
create policy "authors and adults update events" on public.family_events for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "authors and adults delete events" on public.family_events;
create policy "authors and adults delete events" on public.family_events for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family members view goals" on public.family_goals;
create policy "family members view goals" on public.family_goals for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members create goals" on public.family_goals;
create policy "members create goals" on public.family_goals for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and (assigned_to is null or exists(select 1 from public.family_members m where m.family_id=family_goals.family_id and m.user_id=family_goals.assigned_to and m.status='active')));
drop policy if exists "authors and adults update goals" on public.family_goals;
create policy "authors and adults update goals" on public.family_goals for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "authors and adults delete goals" on public.family_goals;
create policy "authors and adults delete goals" on public.family_goals for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "members view permitted journals" on public.family_journals;
drop policy if exists "authors view own journals" on public.family_journals;
drop policy if exists "family can view shared journals" on public.family_journals;
create policy "members view permitted journals" on public.family_journals for select to authenticated using(private.is_family_member(family_id) and (author_id=(select auth.uid()) or visibility='family'));
drop policy if exists "members create own journals" on public.family_journals;
create policy "members create own journals" on public.family_journals for insert to authenticated with check(author_id=(select auth.uid()) and private.is_family_member(family_id));
drop policy if exists "authors update own journals" on public.family_journals;
create policy "authors update own journals" on public.family_journals for update to authenticated using(author_id=(select auth.uid()) and private.is_family_member(family_id)) with check(author_id=(select auth.uid()) and private.is_family_member(family_id));
drop policy if exists "authors delete own journals" on public.family_journals;
create policy "authors delete own journals" on public.family_journals for delete to authenticated using(author_id=(select auth.uid()) and private.is_family_member(family_id));
grant select,insert,update,delete on public.family_events,public.family_goals,public.family_journals to authenticated;
-- Phase 4: achievements, private family photos, home tasks, trips and pet care.
-- Execute this reference only once against the matching Riehle Family Hub project.
create table if not exists public.family_achievements (id uuid primary key default gen_random_uuid(),family_id uuid not null references public.families(id) on delete cascade,member_id uuid not null references auth.users(id) on delete cascade,title text not null,description text not null default '',points integer not null default 0,achievement_type text not null default 'milestone',awarded_by uuid not null references auth.users(id),awarded_at timestamptz not null default now());
create table if not exists public.family_memories (id uuid primary key default gen_random_uuid(),family_id uuid not null references public.families(id) on delete cascade,title text not null,story text not null default '',memory_date date,photo_path text,tags text[] not null default '{}',created_by uuid not null references auth.users(id),created_at timestamptz not null default now());
create table if not exists public.family_home_tasks (id uuid primary key default gen_random_uuid(),family_id uuid not null references public.families(id) on delete cascade,title text not null,details text not null default '',category text not null default 'maintenance',assigned_to uuid references auth.users(id) on delete set null,due_date date,status text not null default 'open',created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table if not exists public.family_trips (id uuid primary key default gen_random_uuid(),family_id uuid not null references public.families(id) on delete cascade,title text not null,destination text not null default '',starts_on date,ends_on date,estimated_budget numeric(12,2),status text not null default 'planning',notes text not null default '',created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table if not exists public.family_pets (id uuid primary key default gen_random_uuid(),family_id uuid not null references public.families(id) on delete cascade,name text not null,species text not null default 'Other',breed text not null default '',birthday date,veterinarian text not null default '',vet_phone text not null default '',care_notes text not null default '',created_by uuid not null references auth.users(id),created_at timestamptz not null default now(),updated_at timestamptz not null default now());
create table if not exists public.family_pet_care_logs (id uuid primary key default gen_random_uuid(),family_id uuid not null references public.families(id) on delete cascade,pet_id uuid not null references public.family_pets(id) on delete cascade,care_type text not null,scheduled_for date,completed_at timestamptz,notes text not null default '',created_by uuid not null references auth.users(id),created_at timestamptz not null default now());
-- RLS and policies are provisioned by the Phase 4 deployment in Supabase.
