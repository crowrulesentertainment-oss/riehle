-- Reference snapshot only. This schema was applied directly to the live Riehle Family project.\n-- Not an idempotent migration; do not re-run against the existing database.\n-- Riehle Family Hub — Phase 1 foundation
-- Applied to project knmumexvxpesodavpbtf.
-- Public browser access uses the publishable key and is constrained by RLS.

begin;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table if not exists public.families (
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(trim(name)) between 2 and 100),
 owner_user_id uuid not null references auth.users(id) on delete restrict,
 timezone text not null default 'America/Los_Angeles',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.family_members (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 display_name text not null check(char_length(trim(display_name)) between 1 and 100),
 role text not null default 'member' check(role in ('owner','admin','adult','member','relative')),
 status text not null default 'active' check(status in ('active','suspended')),
 joined_at timestamptz not null default now(),
 unique(family_id,user_id)
);
create table if not exists public.family_invitations (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 email text not null,
 role text not null default 'relative' check(role in ('adult','member','relative')),
 token_hash text not null unique,
 invited_by uuid not null references auth.users(id) on delete restrict,
 expires_at timestamptz not null default(now()+interval '7 days'),
 accepted_at timestamptz,
 accepted_by uuid references auth.users(id) on delete set null,
 revoked_at timestamptz,
 created_at timestamptz not null default now(),
 check(accepted_at is null or revoked_at is null)
);
create table if not exists public.family_settings (
 family_id uuid primary key references public.families(id) on delete cascade,
 preferences jsonb not null default '{}'::jsonb,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id) on delete set null
);
create table if not exists public.family_announcements (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 140),
 body text not null default '',
 priority text not null default 'normal' check(priority in ('normal','important','urgent')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.family_notifications (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 title text not null,
 body text not null default '',
 notification_type text not null default 'general',
 read_at timestamptz,
 created_at timestamptz not null default now()
);
create table if not exists public.family_activity_log (
 id bigint generated always as identity primary key,
 family_id uuid not null references public.families(id) on delete cascade,
 actor_user_id uuid references auth.users(id) on delete set null,
 activity_type text not null,
 summary text not null,
 created_at timestamptz not null default now()
);

create index if not exists family_members_user_idx on public.family_members(user_id);
create index if not exists family_members_family_idx on public.family_members(family_id);
create index if not exists family_invitations_family_idx on public.family_invitations(family_id);
create index if not exists family_announcements_family_created_idx on public.family_announcements(family_id,created_at desc);
create index if not exists family_notifications_user_created_idx on public.family_notifications(user_id,created_at desc);
create index if not exists family_activity_family_created_idx on public.family_activity_log(family_id,created_at desc);

create or replace function private.is_family_member(p_family_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.family_members fm where fm.family_id=p_family_id and fm.user_id=(select auth.uid()) and fm.status='active'); $$;
create or replace function private.has_family_role(p_family_id uuid,p_roles text[])
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.family_members fm where fm.family_id=p_family_id and fm.user_id=(select auth.uid()) and fm.status='active' and fm.role=any(p_roles)); $$;
revoke all on function private.is_family_member(uuid) from public,anon;
revoke all on function private.has_family_role(uuid,text[]) from public,anon;
grant execute on function private.is_family_member(uuid) to authenticated;
grant execute on function private.has_family_role(uuid,text[]) to authenticated;

create or replace function public.create_family(p_name text,p_display_name text,p_timezone text default 'America/Los_Angeles')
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
revoke all on function public.create_family(text,text,text) from public,anon;
grant execute on function public.create_family(text,text,text) to authenticated;

create or replace function public.create_family_invitation(p_family_id uuid,p_email text,p_role text default 'relative')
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
revoke all on function public.create_family_invitation(uuid,text,text) from public,anon;
grant execute on function public.create_family_invitation(uuid,text,text) to authenticated;

create or replace function public.accept_family_invitation(p_token_hash text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_invitation public.family_invitations%rowtype; v_email text; v_display_name text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if char_length(coalesce(p_token_hash,''))<>64 then raise exception 'Invalid invitation'; end if;
 v_email:=lower(coalesce((select auth.jwt()->>'email'),''));
 select * into v_invitation from public.family_invitations
 where token_hash=encode(extensions.digest(p_token_hash,'sha256'),'hex')
 and lower(email)=v_email and accepted_at is null and revoked_at is null and expires_at>now() for update;
 if not found then raise exception 'Invitation is invalid, expired, revoked, or belongs to another email'; end if;
 v_display_name:=coalesce(nullif(trim((select auth.jwt()->'user_metadata'->>'full_name')),''),split_part(v_email,'@',1));
 insert into public.family_members(family_id,user_id,display_name,role,status) values(v_invitation.family_id,(select auth.uid()),v_display_name,v_invitation.role,'active') on conflict(family_id,user_id) do nothing;
 update public.family_invitations set accepted_at=now(),accepted_by=(select auth.uid()) where id=v_invitation.id;
 insert into public.family_activity_log(family_id,actor_user_id,activity_type,summary) values(v_invitation.family_id,(select auth.uid()),'member_joined','A family invitation was accepted');
 return v_invitation.family_id;
end; $$;
revoke all on function public.accept_family_invitation(text) from public,anon;
grant execute on function public.accept_family_invitation(text) to authenticated;

alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.family_invitations enable row level security;
alter table public.family_settings enable row level security;
alter table public.family_announcements enable row level security;
alter table public.family_notifications enable row level security;
alter table public.family_activity_log enable row level security;

create policy "family members can view their families" on public.families for select to authenticated using(private.is_family_member(id));
create policy "authenticated users can create their own family" on public.families for insert to authenticated with check(owner_user_id=(select auth.uid()));
create policy "family admins can update family details" on public.families for update to authenticated using(private.has_family_role(id,array['owner','admin'])) with check(private.has_family_role(id,array['owner','admin']));

create policy "family members can view member directory" on public.family_members for select to authenticated using(private.is_family_member(family_id));
create policy "family owner can add initial membership and admins can add members" on public.family_members for insert to authenticated with check((user_id=(select auth.uid()) and role='owner' and exists(select 1 from public.families f where f.id=family_id and f.owner_user_id=(select auth.uid()))) or private.has_family_role(family_id,array['owner','admin']));
create policy "family admins can update member records" on public.family_members for update to authenticated using(private.has_family_role(family_id,array['owner','admin'])) with check(private.has_family_role(family_id,array['owner','admin']));
create policy "family admins can remove members" on public.family_members for delete to authenticated using(private.has_family_role(family_id,array['owner','admin']));

create policy "family admins can view invitations" on public.family_invitations for select to authenticated using(private.has_family_role(family_id,array['owner','admin']));
create policy "family admins can create invitations" on public.family_invitations for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin']) and invited_by=(select auth.uid()));
create policy "family admins can update invitations" on public.family_invitations for update to authenticated using(private.has_family_role(family_id,array['owner','admin'])) with check(private.has_family_role(family_id,array['owner','admin']));

create policy "family members can read settings" on public.family_settings for select to authenticated using(private.is_family_member(family_id));
create policy "family admins can insert settings" on public.family_settings for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin']));
create policy "family admins can update settings" on public.family_settings for update to authenticated using(private.has_family_role(family_id,array['owner','admin'])) with check(private.has_family_role(family_id,array['owner','admin']));

create policy "family members can read announcements" on public.family_announcements for select to authenticated using(private.is_family_member(family_id));
create policy "members can create announcements" on public.family_announcements for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin','adult']) and created_by=(select auth.uid()));
create policy "authors and admins can update announcements" on public.family_announcements for update to authenticated using(created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin'])) with check(created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin']));
create policy "authors and admins can delete announcements" on public.family_announcements for delete to authenticated using(created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin']));

create policy "users can read their notifications" on public.family_notifications for select to authenticated using(user_id=(select auth.uid()) and private.is_family_member(family_id));
create policy "admins can create notifications" on public.family_notifications for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin']));
create policy "users can update their notifications" on public.family_notifications for update to authenticated using(user_id=(select auth.uid()) and private.is_family_member(family_id)) with check(user_id=(select auth.uid()) and private.is_family_member(family_id));

create policy "family members can view activity log" on public.family_activity_log for select to authenticated using(private.is_family_member(family_id));
create policy "members can add their own activity" on public.family_activity_log for insert to authenticated with check(private.is_family_member(family_id) and actor_user_id=(select auth.uid()));

grant select,insert,update,delete on public.families to authenticated;
grant select,insert,update,delete on public.family_members to authenticated;
grant select,insert,update,delete on public.family_invitations to authenticated;
grant select,insert,update,delete on public.family_settings to authenticated;
grant select,insert,update,delete on public.family_announcements to authenticated;
grant select,insert,update,delete on public.family_notifications to authenticated;
grant select,insert on public.family_activity_log to authenticated;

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
commit;
