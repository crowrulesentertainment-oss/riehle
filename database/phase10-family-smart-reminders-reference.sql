-- Phase 10: family smart reminders
-- Applied to Supabase project knmumexvxpesodavpbtf.
create table public.family_smart_reminders (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160),
 details text not null default '',
 recipient_user_id uuid references auth.users(id) on delete cascade,
 remind_at timestamptz not null,
 completed_at timestamptz,
 created_by uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table public.family_smart_reminders enable row level security;
grant select,insert,delete on public.family_smart_reminders to authenticated;
revoke update on public.family_smart_reminders from authenticated;
grant update(completed_at) on public.family_smart_reminders to authenticated;
create policy "family reminders visible to intended members" on public.family_smart_reminders for select to authenticated
using(exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=(select auth.uid()) and m.status='active')
and (recipient_user_id is null or recipient_user_id=(select auth.uid()) or created_by=(select auth.uid())
or exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','adult'))));
create policy "adults create family reminders" on public.family_smart_reminders for insert to authenticated
with check(created_by=(select auth.uid()) and exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','adult')))
and (recipient_user_id is null or exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=family_smart_reminders.recipient_user_id and m.status='active')));
create policy "recipients and adults update reminders" on public.family_smart_reminders for update to authenticated
using((recipient_user_id=(select auth.uid()) or created_by=(select auth.uid()) or exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','adult')))
and exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=(select auth.uid()) and m.status='active'))
with check(exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=(select auth.uid()) and m.status='active'));
create policy "creators and adults delete reminders" on public.family_smart_reminders for delete to authenticated
using(created_by=(select auth.uid()) or exists(select 1 from public.family_members m where m.family_id=family_smart_reminders.family_id and m.user_id=(select auth.uid()) and m.status='active' and m.role in ('owner','admin','adult')));
create index family_smart_reminders_due_idx on public.family_smart_reminders(family_id,remind_at) where completed_at is null;
create index family_smart_reminders_recipient_idx on public.family_smart_reminders(recipient_user_id,remind_at) where completed_at is null;
create index family_smart_reminders_created_by_idx on public.family_smart_reminders(created_by);
