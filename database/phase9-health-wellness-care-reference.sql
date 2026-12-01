-- Phase 9 reference SQL: health, wellness and caregiving
-- Applied to Supabase project knmumexvxpesodavpbtf.
-- Private health records are owner-only; practical care tasks are family-visible.
create table public.family_health_appointments (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 owner_user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160), provider_name text not null default '',
 appointment_type text not null default 'general', starts_at timestamptz not null, follow_up_at date,
 notes text not null default '', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.family_medications (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 owner_user_id uuid not null references auth.users(id) on delete cascade,
 name text not null check(char_length(trim(name)) between 1 and 160), instructions text not null default '',
 prescribing_provider text not null default '', start_date date, end_date date, refill_date date,
 notes text not null default '', created_at timestamptz not null default now()
);
create table public.family_wellness_logs (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 owner_user_id uuid not null references auth.users(id) on delete cascade,
 log_date date not null default current_date, activity_minutes integer not null default 0 check(activity_minutes between 0 and 1440),
 water_glasses integer not null default 0 check(water_glasses between 0 and 100), sleep_hours numeric(4,1) check(sleep_hours between 0 and 24),
 notes text not null default '', created_at timestamptz not null default now()
);
create table public.family_care_tasks (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160), details text not null default '',
 assigned_to uuid references auth.users(id) on delete set null, due_at timestamptz,
 status text not null default 'open' check(status in ('open','completed','cancelled')),
 created_by uuid not null references auth.users(id), completed_at timestamptz, created_at timestamptz not null default now()
);
alter table public.family_health_appointments enable row level security;
alter table public.family_medications enable row level security;
alter table public.family_wellness_logs enable row level security;
alter table public.family_care_tasks enable row level security;
grant select,insert,update,delete on public.family_health_appointments,public.family_medications,public.family_wellness_logs,public.family_care_tasks to authenticated;
create policy "health appointments owner access" on public.family_health_appointments for all to authenticated
using(owner_user_id=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_health_appointments.family_id and m.user_id=(select auth.uid()) and m.status='active'))
with check(owner_user_id=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_health_appointments.family_id and m.user_id=(select auth.uid()) and m.status='active'));
create policy "medications owner access" on public.family_medications for all to authenticated
using(owner_user_id=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_medications.family_id and m.user_id=(select auth.uid()) and m.status='active'))
with check(owner_user_id=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_medications.family_id and m.user_id=(select auth.uid()) and m.status='active'));
create policy "wellness logs owner access" on public.family_wellness_logs for all to authenticated
using(owner_user_id=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_wellness_logs.family_id and m.user_id=(select auth.uid()) and m.status='active'))
with check(owner_user_id=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_wellness_logs.family_id and m.user_id=(select auth.uid()) and m.status='active'));
create policy "care tasks family read" on public.family_care_tasks for select to authenticated
using(exists(select 1 from public.family_members m where m.family_id=family_care_tasks.family_id and m.user_id=(select auth.uid()) and m.status='active'));
create policy "care tasks adult create" on public.family_care_tasks for insert to authenticated
with check(created_by=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_care_tasks.family_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','adult')));
create policy "care tasks assigned update" on public.family_care_tasks for update to authenticated
using(assigned_to=(select auth.uid()) or exists(select 1 from public.family_members m where m.family_id=family_care_tasks.family_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','adult')))
with check(exists(select 1 from public.family_members m where m.family_id=family_care_tasks.family_id and m.user_id=(select auth.uid()) and m.status='active'));
create policy "care tasks adult delete" on public.family_care_tasks for delete to authenticated
using(exists(select 1 from public.family_members m where m.family_id=family_care_tasks.family_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','adult')));
create index family_health_appointments_owner_date_idx on public.family_health_appointments(owner_user_id,starts_at);
create index family_medications_owner_idx on public.family_medications(owner_user_id);
create index family_wellness_logs_owner_date_idx on public.family_wellness_logs(owner_user_id,log_date desc);
create index family_care_tasks_family_due_idx on public.family_care_tasks(family_id,due_at);
create index if not exists family_health_appointments_family_idx on public.family_health_appointments(family_id);
create index if not exists family_medications_family_idx on public.family_medications(family_id);
create index if not exists family_wellness_logs_family_idx on public.family_wellness_logs(family_id);
create index if not exists family_care_tasks_assigned_idx on public.family_care_tasks(assigned_to);
create index if not exists family_care_tasks_created_by_idx on public.family_care_tasks(created_by);