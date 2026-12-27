-- Phase 30 migration contract tests.
-- Run only after applying database/phase30-family-notification-reliability-reference.sql
-- to a disposable database. These checks inspect the effective PostgreSQL policy/catalog
-- state; they do not create or read real family records.

begin;

do $$
declare
  policy_row record;
  constraint_ok boolean;
  index_ok boolean;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='family_notifications'
      and column_name='dedupe_key' and data_type='text'
  ) then
    raise exception 'FAIL: family_notifications.dedupe_key text column missing';
  end if;

  select exists (
    select 1 from pg_constraint
    where conrelid='public.family_notifications'::regclass
      and conname='family_notifications_family_user_dedupe_key'
      and contype='u'
      and pg_get_constraintdef(oid) ilike '%(family_id, user_id, dedupe_key)%'
  ) into constraint_ok;
  if not constraint_ok then
    raise exception 'FAIL: notification idempotency unique constraint missing or malformed';
  end if;

  select exists (
    select 1 from pg_indexes
    where schemaname='public' and tablename='family_smart_reminders'
      and indexname='family_smart_reminders_due_dispatch_idx'
      and indexdef ilike '%(remind_at, family_id)%'
      and indexdef ilike '%completed_at IS NULL%'
  ) into index_ok;
  if not index_ok then
    raise exception 'FAIL: due-reminder partial index missing or malformed';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname='public' and tablename='family_emergency_contacts'
      and policyname='family members read emergency contacts'
  ) then
    raise exception 'FAIL: broad family-member emergency-contact SELECT policy still exists';
  end if;

  select * into policy_row
  from pg_policies
  where schemaname='public' and tablename='family_emergency_contacts'
    and policyname='adults read emergency contacts' and cmd='SELECT';

  if not found then
    raise exception 'FAIL: adult-only emergency-contact SELECT policy missing';
  end if;
  if policy_row.roles <> array['authenticated']::name[] then
    raise exception 'FAIL: emergency-contact SELECT policy must target authenticated only';
  end if;
  if policy_row.qual not ilike '%private.has_family_role%'
     or policy_row.qual not ilike '%owner%'
     or policy_row.qual not ilike '%admin%'
     or policy_row.qual not ilike '%adult%' then
    raise exception 'FAIL: emergency-contact SELECT policy does not enforce Owner/Admin/Adult';
  end if;

  -- Verify the database uniqueness boundary prevents duplicate scheduled notifications.
  insert into public.family_notifications
    (family_id,user_id,title,body,notification_type,dedupe_key)
  values
    ('10000000-0000-4000-8000-000000000001',
     '00000000-0000-4000-8000-000000000001',
     'Phase 30 idempotency test','Synthetic test notification','reminder',
     'phase30-test:duplicate-dispatch')
  on conflict (family_id,user_id,dedupe_key) do nothing;

  insert into public.family_notifications
    (family_id,user_id,title,body,notification_type,dedupe_key)
  values
    ('10000000-0000-4000-8000-000000000001',
     '00000000-0000-4000-8000-000000000001',
     'Phase 30 idempotency test retry','Synthetic retry','reminder',
     'phase30-test:duplicate-dispatch')
  on conflict (family_id,user_id,dedupe_key) do nothing;

  if (select count(*) from public.family_notifications
      where family_id='10000000-0000-4000-8000-000000000001'
        and user_id='00000000-0000-4000-8000-000000000001'
        and dedupe_key='phase30-test:duplicate-dispatch') <> 1 then
    raise exception 'FAIL: duplicate dispatch produced more than one notification';
  end if;

  raise notice 'PASS: Phase 30 migration contract checks passed.';
end $$;

rollback;
