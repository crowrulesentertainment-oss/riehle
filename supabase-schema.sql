-- Optional production foundation for individual accounts and shared family data.
-- Run in Supabase SQL Editor. Never expose a service-role key in the browser.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Family member',
  role text not null default 'member' check (role in ('admin','member')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "Members can read household profiles" on public.profiles for select to authenticated using (true);
create policy "Users can update own display name" on public.profiles for update to authenticated using (auth.uid()=id) with check (auth.uid()=id and role=(select p.role from public.profiles p where p.id=auth.uid()));
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(id,display_name) values(new.id,coalesce(new.raw_user_meta_data->>'display_name',split_part(new.email,'@',1))); return new; end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute procedure public.handle_new_user();

-- Core shared records. RLS policies below establish household membership access.
create table if not exists public.chores(id uuid primary key default gen_random_uuid(), title text not null, room text not null default 'Other', star_value int not null default 5 check(star_value>0), active boolean not null default true, created_by uuid references auth.users(id), created_at timestamptz default now());
create table if not exists public.assignments(id uuid primary key default gen_random_uuid(), chore_id uuid references public.chores(id) on delete cascade, member_id uuid references public.profiles(id) on delete cascade, due_date date, status text not null default 'assigned' check(status in ('assigned','submitted','approved','returned')), submitted_at timestamptz, reviewed_by uuid references auth.users(id), reviewed_at timestamptz, created_at timestamptz default now());
create table if not exists public.star_transactions(id uuid primary key default gen_random_uuid(), member_id uuid references public.profiles(id) on delete cascade, amount int not null, reason text not null, assignment_id uuid references public.assignments(id), created_by uuid references auth.users(id), created_at timestamptz default now());
create table if not exists public.rewards(id uuid primary key default gen_random_uuid(), title text not null, description text default '', star_cost int not null check(star_cost>0), active boolean not null default true);
create table if not exists public.reward_requests(id uuid primary key default gen_random_uuid(), reward_id uuid references public.rewards(id), member_id uuid references public.profiles(id), status text not null default 'pending' check(status in ('pending','approved','declined')), created_at timestamptz default now(), reviewed_by uuid references auth.users(id), reviewed_at timestamptz);
create table if not exists public.announcements(id uuid primary key default gen_random_uuid(), message text not null, created_by uuid references auth.users(id), created_at timestamptz default now());

-- Enable RLS on every table. These starter policies permit signed-in household members to
-- read shared records; admin-only writes should be tightened after the first admin is promoted.
alter table public.chores enable row level security;
alter table public.assignments enable row level security;
alter table public.star_transactions enable row level security;
alter table public.rewards enable row level security;
alter table public.reward_requests enable row level security;
alter table public.announcements enable row level security;
create policy "Authenticated read chores" on public.chores for select to authenticated using(true);
create policy "Admins manage chores" on public.chores for all to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')) with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "Authenticated read assignments" on public.assignments for select to authenticated using(true);
create policy "Members submit own assignments" on public.assignments for update to authenticated using(member_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')) with check(member_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "Admins create assignments" on public.assignments for insert to authenticated with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "Authenticated read star ledger" on public.star_transactions for select to authenticated using(true);
create policy "Admins award stars" on public.star_transactions for insert to authenticated with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "Authenticated read rewards" on public.rewards for select to authenticated using(true);
create policy "Admins manage rewards" on public.rewards for all to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')) with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "Read own reward requests" on public.reward_requests for select to authenticated using(member_id=auth.uid() or exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "Create own reward requests" on public.reward_requests for insert to authenticated with check(member_id=auth.uid());
create policy "Admins review reward requests" on public.reward_requests for update to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')) with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));
create policy "Authenticated read announcements" on public.announcements for select to authenticated using(true);
create policy "Admins post announcements" on public.announcements for all to authenticated using(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin')) with check(exists(select 1 from public.profiles p where p.id=auth.uid() and p.role='admin'));

-- First account setup: create your account via Supabase Auth, then run:
-- update public.profiles set role='admin' where id='YOUR-AUTH-USER-UUID';
-- IMPORTANT: this starter schema is a single-household model. Add household_id + membership
-- tables before using it for multiple unrelated households.