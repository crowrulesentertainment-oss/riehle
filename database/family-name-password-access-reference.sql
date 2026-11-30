-- Riehle Family Hub: manager email login and invited relative name/password login.
alter table public.family_invitations add column if not exists login_name text;
alter table public.family_invitations add column if not exists display_name text;
create unique index if not exists family_invitations_login_name_unique on public.family_invitations(lower(login_name)) where login_name is not null;

create or replace function public.create_family_name_invitation(p_family_id uuid,p_display_name text,p_role text default 'relative')
returns text language plpgsql security definer set search_path='' as $$
declare v_name text; v_login text; v_token text; v_email text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if not private.has_family_role(p_family_id,array['owner']) then raise exception 'Only the main family manager can invite members'; end if;
 v_name:=trim(coalesce(p_display_name,''));
 if char_length(v_name)<2 or char_length(v_name)>80 then raise exception 'Enter a name between 2 and 80 characters'; end if;
 if p_role not in ('adult','member','relative') then raise exception 'Invalid invitation role'; end if;
 v_login:=trim(both '.' from regexp_replace(lower(v_name),'[^a-z0-9]+','.', 'g'));
 if char_length(v_login)<2 or char_length(v_login)>40 then raise exception 'This name cannot be used as a login. Please use a different name.'; end if;
 if exists(select 1 from public.family_invitations i where lower(i.login_name)=v_login and i.accepted_at is null and i.revoked_at is null and i.expires_at>now()) or exists(select 1 from auth.users u where lower(u.email)=v_login||'@members.riehle.invalid') then
  raise exception 'That name is already being used for a family login. Add a middle name or initial.';
 end if;
 v_email:=v_login||'@members.riehle.invalid';v_token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.family_invitations(family_id,email,login_name,display_name,role,token_hash,invited_by)
 values(p_family_id,v_email,v_login,v_name,p_role,encode(extensions.digest(v_token,'sha256'),'hex'),(select auth.uid()));
 return v_token;
end; $$;
revoke all on function public.create_family_name_invitation(uuid,text,text) from public,anon;
grant execute on function public.create_family_name_invitation(uuid,text,text) to authenticated;

create or replace function public.get_family_name_invitation(p_token text)
returns table(login_name text,display_name text,family_name text,role text)
language sql security definer set search_path='' as $$
 select i.login_name,i.display_name,f.name,i.role
 from public.family_invitations i join public.families f on f.id=i.family_id
 where char_length(coalesce(p_token,''))=64
 and i.token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
 and i.login_name is not null and i.accepted_at is null and i.revoked_at is null and i.expires_at>now()
 limit 1;
$$;
revoke all on function public.get_family_name_invitation(text) from public;
grant execute on function public.get_family_name_invitation(text) to anon,authenticated;

create or replace function private.create_family_invitation_impl(p_family_id uuid,p_email text,p_role text)
returns text language plpgsql security definer set search_path='' as $$
declare v_token text;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if not private.has_family_role(p_family_id,array['owner']) then raise exception 'Only the main family manager can invite members'; end if;
 if lower(trim(coalesce(p_email,''))) !~ '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$' then raise exception 'Enter a valid email address'; end if;
 if p_role not in ('adult','member','relative') then raise exception 'Invalid invitation role'; end if;
 v_token:=encode(extensions.gen_random_bytes(32),'hex');
 insert into public.family_invitations(family_id,email,role,token_hash,invited_by) values(p_family_id,lower(trim(p_email)),p_role,encode(extensions.digest(v_token,'sha256'),'hex'),(select auth.uid()));
 return v_token;
end; $$;

create or replace function private.create_family_impl(p_name text,p_display_name text,p_timezone text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_family_id uuid;
begin
 if (select auth.uid()) is null then raise exception 'Authentication required'; end if;
 if exists(select 1 from public.families) then raise exception 'The Riehle Family Hub has already been established. Only the main family manager can manage family access.'; end if;
 if char_length(trim(coalesce(p_name,''))) not between 2 and 100 then raise exception 'Family name must be between 2 and 100 characters'; end if;
 if char_length(trim(coalesce(p_display_name,''))) not between 1 and 100 then raise exception 'Display name must be between 1 and 100 characters'; end if;
 insert into public.families(name,owner_user_id,timezone) values(trim(p_name),(select auth.uid()),coalesce(nullif(trim(p_timezone),''),'America/Los_Angeles')) returning id into v_family_id;
 insert into public.family_members(family_id,user_id,display_name,role,status) values(v_family_id,(select auth.uid()),trim(p_display_name),'owner','active');
 insert into public.family_settings(family_id,preferences,updated_by) values(v_family_id,'{}'::jsonb,(select auth.uid()));
 insert into public.family_activity_log(family_id,actor_user_id,activity_type,summary) values(v_family_id,(select auth.uid()),'family_created','Created the family hub');
 return v_family_id;
end; $$;

-- Existing accept_family_invitation_impl matches the generated internal email
-- and copies display_name into family_members, then marks the invitation accepted.
