-- Riehle Family Hub Phase 5: private personal reminders.
-- Applied to the Riehle Family Supabase project.
create table if not exists public.family_reminders (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160),
 details text not null default '',
 remind_at timestamptz,
 completed_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index if not exists family_reminders_user_due_idx on public.family_reminders(family_id,user_id,remind_at) where completed_at is null;
create index if not exists family_reminders_created_idx on public.family_reminders(user_id,created_at desc);
alter table public.family_reminders enable row level security;
drop policy if exists "users view own family reminders" on public.family_reminders;
create policy "users view own family reminders" on public.family_reminders for select to authenticated using(user_id=(select auth.uid()) and private.is_family_member(family_id));
drop policy if exists "users create own family reminders" on public.family_reminders;
create policy "users create own family reminders" on public.family_reminders for insert to authenticated with check(user_id=(select auth.uid()) and private.is_family_member(family_id));
drop policy if exists "users update own family reminders" on public.family_reminders;
create policy "users update own family reminders" on public.family_reminders for update to authenticated using(user_id=(select auth.uid()) and private.is_family_member(family_id)) with check(user_id=(select auth.uid()) and private.is_family_member(family_id));
drop policy if exists "users delete own family reminders" on public.family_reminders;
create policy "users delete own family reminders" on public.family_reminders for delete to authenticated using(user_id=(select auth.uid()) and private.is_family_member(family_id));
grant select,insert,update,delete on public.family_reminders to authenticated;
