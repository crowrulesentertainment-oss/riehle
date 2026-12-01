-- Reference snapshot only. Security hardening was applied directly to the live Riehle Family project.\n-- Not an idempotent migration; do not re-run against the existing database.\n-- Phase 1 follow-up: keep privileged SECURITY DEFINER logic outside the exposed API schema.
create or replace function private.create_family_impl(p_name text,p_display_name text,p_timezone text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_family_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if char_length(trim(coalesce(p_name,''))) not between 2 and 100 then raise exception 'Family name must be between 2 and 100 characters'; end if;
 if char_length(trim(coalesce(p_display_name,''))) not between 1 and 100 then raise exception 'Display name must be between 1 and 100 characters'; end if;
 insert into public.families(name,owner_user_id,timezone) values(trim(p_name),(select auth.uid()),coalesce(nullif(trim(p_timezone),''),'America/Los_Angeles')) returning id into v_family_id;
 insert into public.family_members(family_id,user_id,display_name,role,status) values(v_family_id,(select auth.uid()),trim(p_display_name),'owner','active');
 insert into public.family_settings(family_id,preferences,updated_by) values(v_family_id,'{}'::jsonb,(select auth.uid()));
 insert into public.family_activity_log(family_id,actor_user_id,activity_type,summary) values(v_family_id,(select auth.uid()),'family_created','Created the family hub');
 return v_family_id;
end; $$;
revoke all on function private.create_family_impl(text,text,text) from public,anon;
grant execute on function private.create_family_impl(text,text,text) to authenticated;
create or replace function public.create_family(p_name text,p_display_name text,p_timezone text default 'America/Los_Angeles')
returns uuid language sql security invoker set search_path=''
as $$ select private.create_family_impl(p_name,p_display_name,p_timezone); $$;
revoke all on function public.create_family(text,text,text) from public,anon;
grant execute on function public.create_family(text,text,text) to authenticated;

create or replace function private.create_family_invitation_impl(p_family_id uuid,p_email text,p_role text)
returns text language plpgsql security definer set search_path=''
as $$
declare v_token text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if not private.has_family_role(p_family_id,array['owner','admin']) then raise exception 'Only family administrators can invite members'; end if;
 if lower(trim(coalesce(p_email,''))) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Enter a valid email address'; end if;
 if p_role not in ('adult','member','relative') then raise exception 'Invalid invitation role'; end if;
 v_token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.family_invitations(family_id,email,role,token_hash,invited_by) values(p_family_id,lower(trim(p_email)),p_role,encode(extensions.digest(v_token,'sha256'),'hex'),(select auth.uid()));
 return v_token;
end; $$;
revoke all on function private.create_family_invitation_impl(uuid,text,text) from public,anon;
grant execute on function private.create_family_invitation_impl(uuid,text,text) to authenticated;
create or replace function public.create_family_invitation(p_family_id uuid,p_email text,p_role text default 'relative')
returns text language sql security invoker set search_path=''
as $$ select private.create_family_invitation_impl(p_family_id,p_email,p_role); $$;
revoke all on function public.create_family_invitation(uuid,text,text) from public,anon;
grant execute on function public.create_family_invitation(uuid,text,text) to authenticated;

create or replace function private.accept_family_invitation_impl(p_token text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_invitation public.family_invitations%rowtype; v_email text; v_display_name text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if char_length(coalesce(p_token,''))<>64 then raise exception 'Invalid invitation'; end if;
 v_email:=lower(coalesce((select auth.jwt()->>'email'),''));
 select * into v_invitation from public.family_invitations
 where token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
 and lower(email)=v_email and accepted_at is null and revoked_at is null and expires_at>now() for update;
 if not found then raise exception 'Invitation is invalid, expired, revoked, or belongs to another email'; end if;
 v_display_name:=coalesce(nullif(trim((select auth.jwt()->'user_metadata'->>'full_name')),''),split_part(v_email,'@',1));
 insert into public.family_members(family_id,user_id,display_name,role,status) values(v_invitation.family_id,(select auth.uid()),v_display_name,v_invitation.role,'active') on conflict(family_id,user_id) do nothing;
 update public.family_invitations set accepted_at=now(),accepted_by=(select auth.uid()) where id=v_invitation.id;
 insert into public.family_activity_log(family_id,actor_user_id,activity_type,summary) values(v_invitation.family_id,(select auth.uid()),'member_joined','A family invitation was accepted');
 return v_invitation.family_id;
end; $$;
revoke all on function private.accept_family_invitation_impl(text) from public,anon;
grant execute on function private.accept_family_invitation_impl(text) to authenticated;
drop function if exists public.accept_family_invitation(text);
create function public.accept_family_invitation(p_token text)
returns uuid language sql security invoker set search_path=''
as $ select private.accept_family_invitation_impl(p_token); $;
revoke all on function public.accept_family_invitation(text) from public,anon;
grant execute on function public.accept_family_invitation(text) to authenticated;

-- Restrict mutable columns so clients cannot rewrite ownership, roles, recipient IDs or audit metadata.
revoke update on public.families from authenticated;
grant update(name,timezone) on public.families to authenticated;
revoke update on public.family_members from authenticated;
grant update(display_name) on public.family_members to authenticated;
revoke update on public.family_invitations from authenticated;
grant update(revoked_at) on public.family_invitations to authenticated;
revoke update on public.family_settings from authenticated;
grant update(preferences) on public.family_settings to authenticated;
revoke update on public.family_announcements from authenticated;
grant update(title,body,priority) on public.family_announcements to authenticated;
revoke update on public.family_notifications from authenticated;
grant update(read_at) on public.family_notifications to authenticated;

drop policy if exists "admins can create notifications" on public.family_notifications;
create policy "admins can create notifications" on public.family_notifications for insert to authenticated
with check (
 private.has_family_role(family_id,array['owner','admin'])
 and exists(select 1 from public.family_members m where m.family_id=family_notifications.family_id and m.user_id=family_notifications.user_id and m.status='active')
);

create index if not exists families_owner_user_idx on public.families(owner_user_id);
create index if not exists family_activity_actor_idx on public.family_activity_log(actor_user_id);
create index if not exists family_announcements_created_by_idx on public.family_announcements(created_by);
create index if not exists family_invitations_invited_by_idx on public.family_invitations(invited_by);
create index if not exists family_invitations_accepted_by_idx on public.family_invitations(accepted_by);
create index if not exists family_notifications_family_idx on public.family_notifications(family_id);
create index if not exists family_settings_updated_by_idx on public.family_settings(updated_by);

-- Revoke client execution from a project-specific event-trigger helper when present.
do $
begin
 if to_regprocedure('public.rls_auto_enable()') is not null then
   execute 'revoke execute on function public.rls_auto_enable() from public,anon,authenticated';
 end if;
end $;
