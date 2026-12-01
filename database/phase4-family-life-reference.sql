-- Riehle Family Hub Phase 4 schema and access policies.
-- Apply only to the matching Riehle Family Hub Supabase project.
create table if not exists public.family_achievements (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 member_id uuid not null references auth.users(id) on delete cascade, title text not null check(char_length(trim(title)) between 1 and 140),
 description text not null default '', points integer not null default 0 check(points between 0 and 10000),
 achievement_type text not null default 'milestone' check(achievement_type in ('chore','goal','kindness','milestone','school','family')),
 awarded_by uuid not null references auth.users(id) on delete restrict, awarded_at timestamptz not null default now()
);
create table if not exists public.family_memories (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140), story text not null default '',
 memory_date date, photo_path text, tags text[] not null default '{}',
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);
create table if not exists public.family_home_tasks (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140), details text not null default '',
 category text not null default 'maintenance' check(category in ('maintenance','repair','cleaning','project','safety','seasonal','other')),
 assigned_to uuid references auth.users(id) on delete set null, due_date date,
 status text not null default 'open' check(status in ('open','in_progress','completed')),
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.family_trips (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140), destination text not null default '',
 starts_on date, ends_on date, estimated_budget numeric(12,2) check(estimated_budget is null or estimated_budget>=0),
 status text not null default 'planning' check(status in ('idea','planning','booked','completed','cancelled')),
 notes text not null default '', created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check(ends_on is null or starts_on is null or ends_on>=starts_on)
);
create table if not exists public.family_pets (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 name text not null check(char_length(trim(name)) between 1 and 100), species text not null default 'Other',
 breed text not null default '', birthday date, veterinarian text not null default '', vet_phone text not null default '',
 care_notes text not null default '', created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.family_pet_care_logs (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 pet_id uuid not null references public.family_pets(id) on delete cascade,
 care_type text not null check(char_length(trim(care_type)) between 1 and 100),
 scheduled_for date, completed_at timestamptz, notes text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);
create index if not exists family_achievements_member_idx on public.family_achievements(family_id,member_id,awarded_at desc);
create index if not exists family_achievements_member_user_idx on public.family_achievements(member_id);
create index if not exists family_achievements_awarded_by_idx on public.family_achievements(awarded_by);
create index if not exists family_memories_date_idx on public.family_memories(family_id,memory_date desc);
create index if not exists family_memories_created_by_idx on public.family_memories(created_by);
create index if not exists family_home_tasks_status_due_idx on public.family_home_tasks(family_id,status,due_date);
create index if not exists family_home_tasks_assigned_user_idx on public.family_home_tasks(assigned_to);
create index if not exists family_home_tasks_created_by_idx on public.family_home_tasks(created_by);
create index if not exists family_trips_dates_idx on public.family_trips(family_id,starts_on);
create index if not exists family_trips_created_by_idx on public.family_trips(created_by);
create index if not exists family_pets_family_idx on public.family_pets(family_id,name);
create index if not exists family_pets_created_by_idx on public.family_pets(created_by);
create index if not exists family_pet_logs_schedule_idx on public.family_pet_care_logs(family_id,pet_id,scheduled_for);
create index if not exists family_pet_logs_pet_idx on public.family_pet_care_logs(pet_id);
create index if not exists family_pet_logs_created_by_idx on public.family_pet_care_logs(created_by);
alter table public.family_achievements enable row level security;
alter table public.family_memories enable row level security;
alter table public.family_home_tasks enable row level security;
alter table public.family_trips enable row level security;
alter table public.family_pets enable row level security;
alter table public.family_pet_care_logs enable row level security;
drop policy if exists "members view family achievements" on public.family_achievements;
create policy "members view family achievements" on public.family_achievements for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "adults award achievements" on public.family_achievements;
create policy "adults award achievements" on public.family_achievements for insert to authenticated with check(private.is_family_member(family_id) and awarded_by=(select auth.uid()) and private.has_family_role(family_id,array['owner','admin','adult']) and exists(select 1 from public.family_members m where m.family_id=family_achievements.family_id and m.user_id=family_achievements.member_id and m.status='active'));
drop policy if exists "adults delete achievements" on public.family_achievements;
create policy "adults delete achievements" on public.family_achievements for delete to authenticated using(private.is_family_member(family_id) and private.has_family_role(family_id,array['owner','admin','adult']));
drop policy if exists "members view memories" on public.family_memories;
create policy "members view memories" on public.family_memories for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members add memories" on public.family_memories;
create policy "members add memories" on public.family_memories for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "authors and adults update memories" on public.family_memories;
create policy "authors and adults update memories" on public.family_memories for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "authors and adults delete memories" on public.family_memories;
create policy "authors and adults delete memories" on public.family_memories for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "members view home tasks" on public.family_home_tasks;
create policy "members view home tasks" on public.family_home_tasks for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members create home tasks" on public.family_home_tasks;
create policy "members create home tasks" on public.family_home_tasks for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and (assigned_to is null or exists(select 1 from public.family_members m where m.family_id=family_home_tasks.family_id and m.user_id=family_home_tasks.assigned_to and m.status='active')));
drop policy if exists "authors and adults update home tasks" on public.family_home_tasks;
create policy "authors and adults update home tasks" on public.family_home_tasks for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or assigned_to=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])) and (assigned_to is null or exists(select 1 from public.family_members m where m.family_id=family_home_tasks.family_id and m.user_id=family_home_tasks.assigned_to and m.status='active')));
drop policy if exists "authors and adults delete home tasks" on public.family_home_tasks;
create policy "authors and adults delete home tasks" on public.family_home_tasks for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "members view trips" on public.family_trips;
create policy "members view trips" on public.family_trips for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members create trips" on public.family_trips;
create policy "members create trips" on public.family_trips for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "authors and adults update trips" on public.family_trips;
create policy "authors and adults update trips" on public.family_trips for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "authors and adults delete trips" on public.family_trips;
create policy "authors and adults delete trips" on public.family_trips for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "members view pets" on public.family_pets;
create policy "members view pets" on public.family_pets for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members create pets" on public.family_pets;
create policy "members create pets" on public.family_pets for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "authors and adults update pets" on public.family_pets;
create policy "authors and adults update pets" on public.family_pets for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "authors and adults delete pets" on public.family_pets;
create policy "authors and adults delete pets" on public.family_pets for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "members view pet logs" on public.family_pet_care_logs;
create policy "members view pet logs" on public.family_pet_care_logs for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "members create pet logs" on public.family_pet_care_logs;
create policy "members create pet logs" on public.family_pet_care_logs for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and exists(select 1 from public.family_pets p where p.id=pet_id and p.family_id=family_pet_care_logs.family_id));
drop policy if exists "authors and adults update pet logs" on public.family_pet_care_logs;
create policy "authors and adults update pet logs" on public.family_pet_care_logs for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "authors and adults delete pet logs" on public.family_pet_care_logs;
create policy "authors and adults delete pet logs" on public.family_pet_care_logs for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
grant select,insert,update,delete on public.family_achievements,public.family_memories,public.family_home_tasks,public.family_trips,public.family_pets,public.family_pet_care_logs to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('family-memories','family-memories',false,8388608,array['image/jpeg','image/png','image/webp','image/gif'])
on conflict(id) do update set public=false,file_size_limit=8388608,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists "family members read memory photos" on storage.objects;
create policy "family members read memory photos" on storage.objects for select to authenticated using(bucket_id='family-memories' and private.is_family_member((storage.foldername(name))[1]::uuid));
drop policy if exists "members upload own memory photos" on storage.objects;
create policy "members upload own memory photos" on storage.objects for insert to authenticated with check(bucket_id='family-memories' and (storage.foldername(name))[2]=(select auth.uid()::text) and private.is_family_member((storage.foldername(name))[1]::uuid));
drop policy if exists "owners and adults delete family memory photos" on storage.objects;
create policy "owners and adults delete family memory photos" on storage.objects for delete to authenticated using(bucket_id='family-memories' and private.is_family_member((storage.foldername(name))[1]::uuid) and ((storage.foldername(name))[2]=(select auth.uid()::text) or private.has_family_role((storage.foldername(name))[1]::uuid,array['owner','admin','adult'])));
