-- Minimal disposable PostgreSQL fixture for Phase 30 migration/RLS tests.
-- Contains synthetic users and one synthetic emergency contact only.
create extension if not exists pgcrypto;

do $$ begin
  if not exists (select 1 from pg_roles where rolname='authenticated') then
    create role authenticated nologin;
  end if;
end $$;

create schema if not exists auth;
create schema if not exists private;

create table auth.users (
  id uuid primary key,
  aud text,
  role text,
  email text unique,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create or replace function auth.uid()
returns uuid language sql stable
as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create table public.families (
  id uuid primary key,
  name text not null,
  owner_user_id uuid not null references auth.users(id),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.family_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  user_id uuid not null references auth.users(id),
  display_name text not null,
  role text not null check (role in ('owner','admin','adult','member','relative')),
  status text not null check (status in ('active','suspended')),
  joined_at timestamptz not null default now(),
  unique (family_id,user_id)
);

create or replace function private.has_family_role(p_family_id uuid,p_roles text[])
returns boolean
language sql stable security definer
set search_path=''
as $$
  select exists (
    select 1 from public.family_members fm
    where fm.family_id=p_family_id
      and fm.user_id=(select auth.uid())
      and fm.status='active'
      and fm.role=any(p_roles)
  );
$$;

create table public.family_emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  contact_name text not null,
  relationship text not null,
  phone text not null,
  email text not null,
  notes text not null,
  is_primary boolean not null default false,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table public.family_smart_reminders (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  remind_at timestamptz not null,
  completed_at timestamptz
);

create table public.family_notifications (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id),
  user_id uuid not null references auth.users(id),
  title text not null,
  body text not null,
  notification_type text not null,
  created_at timestamptz not null default now()
);

alter table public.family_emergency_contacts enable row level security;
grant usage on schema public, private, auth to authenticated;
grant execute on function auth.uid() to authenticated;
grant execute on function private.has_family_role(uuid,text[]) to authenticated;
grant select on public.family_emergency_contacts to authenticated;

insert into auth.users(id,aud,role,email) values
('00000000-0000-4000-8000-000000000001','authenticated','authenticated','phase30-owner@example.test'),
('00000000-0000-4000-8000-000000000002','authenticated','authenticated','phase30-admin@example.test'),
('00000000-0000-4000-8000-000000000003','authenticated','authenticated','phase30-adult@example.test'),
('00000000-0000-4000-8000-000000000004','authenticated','authenticated','phase30-member@example.test'),
('00000000-0000-4000-8000-000000000005','authenticated','authenticated','phase30-relative@example.test'),
('00000000-0000-4000-8000-000000000006','authenticated','authenticated','phase30-collaborator@example.test'),
('00000000-0000-4000-8000-000000000007','authenticated','authenticated','phase30-public@example.test');

insert into public.families(id,name,owner_user_id) values
('10000000-0000-4000-8000-000000000001','Phase 30 Test Family','00000000-0000-4000-8000-000000000001');

insert into public.family_members(family_id,user_id,display_name,role,status) values
('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','Owner','owner','active'),
('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002','Admin','admin','active'),
('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','Adult','adult','active'),
('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000004','Member','member','active'),
('10000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000005','Relative','relative','active');

insert into public.family_emergency_contacts
  (id,family_id,contact_name,relationship,phone,email,notes,is_primary,created_by)
values
('20000000-0000-4000-8000-000000000001',
 '10000000-0000-4000-8000-000000000001',
 'Synthetic Emergency Contact','Test','555-0100','phase30@example.test','Synthetic test record',true,
 '00000000-0000-4000-8000-000000000001');
