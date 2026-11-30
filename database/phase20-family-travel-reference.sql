-- Phase 20 — Family Travel, Vacation & Outings Center
create table if not exists public.family_trips (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 trip_name text not null,destination text not null,trip_type text not null default 'Vacation',
 start_date date,end_date date,budget numeric(12,2),
 traveler_count integer not null default 1 check(traveler_count between 1 and 100),
 notes text,created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 check(end_date is null or start_date is null or end_date>=start_date)
);
create table if not exists public.family_trip_entries (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 trip_id uuid not null references public.family_trips(id) on delete cascade,
 entry_type text not null check(entry_type in ('activity','hotel','reservation','transport','note','memory')),
 entry_title text not null,entry_at timestamptz,location text,confirmation_ref text,
 estimated_cost numeric(12,2),notes text,
 created_by uuid not null references auth.users(id) on delete restrict,created_at timestamptz not null default now()
);
create table if not exists public.family_trip_checklist (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 trip_id uuid not null references public.family_trips(id) on delete cascade,
 item_title text not null,category text not null default 'Packing',assigned_to text,
 is_done boolean not null default false,
 created_by uuid not null references auth.users(id) on delete restrict,created_at timestamptz not null default now()
);
do $$
declare t text;
begin
 foreach t in array array['family_trips','family_trip_entries','family_trip_checklist'] loop
  execute format('create index if not exists %I on public.%I(family_id)',t||'_family_idx',t);
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from anon',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('drop policy if exists %I on public.%I',t||' read',t);
  execute format('create policy %I on public.%I for select to authenticated using (exists(select 1 from public.family_members m where m.family_id='||t||'.family_id and m.user_id=(select auth.uid()) and m.status=''active''))',t||' read',t);
  execute format('drop policy if exists %I on public.%I',t||' manage',t);
  execute format('create policy %I on public.%I for all to authenticated using (exists(select 1 from public.family_members m where m.family_id='||t||'.family_id and m.user_id=(select auth.uid()) and m.status=''active'' and m.role in (''owner'',''admin'',''adult''))) with check (exists(select 1 from public.family_members m where m.family_id='||t||'.family_id and m.user_id=(select auth.uid()) and m.status=''active'' and m.role in (''owner'',''admin'',''adult'')))',t||' manage',t);
 end loop;
end $$;
