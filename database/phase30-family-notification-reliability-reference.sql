-- Phase 30 reference migration: reliable in-app reminder dispatch and adult-only emergency contacts.
-- Review and apply only after the isolated database test suite passes. Do not run against production as part of the frontend PR.

alter table public.family_notifications
  add column if not exists dedupe_key text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.family_notifications'::regclass
      and conname = 'family_notifications_family_user_dedupe_key'
  ) then
    alter table public.family_notifications
      add constraint family_notifications_family_user_dedupe_key
      unique (family_id, user_id, dedupe_key);
  end if;
end $$;

comment on column public.family_notifications.dedupe_key is
  'Stable idempotency key for scheduled reminder and weekly digest notifications; null for legacy/manual notifications.';

create index if not exists family_smart_reminders_due_dispatch_idx
  on public.family_smart_reminders (remind_at, family_id)
  where completed_at is null;

-- Emergency contact details (phone/email/notes) must be limited to adult roles.
-- Drop both names so this reference migration is safe to apply repeatedly.
drop policy if exists "family members read emergency contacts"
  on public.family_emergency_contacts;
drop policy if exists "adults read emergency contacts"
  on public.family_emergency_contacts;
create policy "adults read emergency contacts"
  on public.family_emergency_contacts
  for select to authenticated
  using (private.has_family_role(family_id, array['owner','admin','adult']::text[]));
