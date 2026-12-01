-- Phase 27 — Family Skills, Talents & Knowledge Sharing Center
create table if not exists public.family_member_skills (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 member_id uuid not null references public.family_members(id) on delete cascade,
 skill_name text not null check(length(trim(skill_name)) between 1 and 140),
 category text not null default 'Other', proficiency text not null default 'learning' check(proficiency in ('learning','beginner','intermediate','advanced','expert')),
 willing_to_teach boolean not null default false, description text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
 unique(member_id,skill_name)
);
create table if not exists public.family_knowledge_resources (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 180), category text not null default 'General',
 resource_type text not null default 'guide' check(resource_type in ('guide','how_to','document','video','link','recipe','tip','other')),
 description text not null default '', content text not null default '', resource_url text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.family_skill_sessions (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 180), details text not null default '',
 session_type text not null default 'workshop' check(session_type in ('workshop','mentoring','skill_share','family_learning')),
 teacher_member_id uuid references public.family_members(id) on delete set null,
 learner_member_id uuid references public.family_members(id) on delete set null,
 skill_id uuid references public.family_member_skills(id) on delete set null,
 scheduled_for timestamptz, location text not null default '', status text not null default 'planned' check(status in ('idea','planned','completed','cancelled')),
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now()
);
create index if not exists family_member_skills_idx on public.family_member_skills(family_id,category,skill_name);
create index if not exists family_knowledge_resources_idx on public.family_knowledge_resources(family_id,category,created_at desc);
create index if not exists family_skill_sessions_idx on public.family_skill_sessions(family_id,scheduled_for,status);
alter table public.family_member_skills enable row level security;
alter table public.family_knowledge_resources enable row level security;
alter table public.family_skill_sessions enable row level security;
grant select,insert,update,delete on public.family_member_skills,public.family_knowledge_resources,public.family_skill_sessions to authenticated;
revoke all on public.family_member_skills,public.family_knowledge_resources,public.family_skill_sessions from anon;
drop policy if exists "family skills read" on public.family_member_skills;
create policy "family skills read" on public.family_member_skills for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "family skills insert" on public.family_member_skills;
create policy "family skills insert" on public.family_member_skills for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and exists(select 1 from public.family_members m where m.id=member_id and m.family_id=family_id));
drop policy if exists "family skills update" on public.family_member_skills;
create policy "family skills update" on public.family_member_skills for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])) and exists(select 1 from public.family_members m where m.id=member_id and m.family_id=family_id));
drop policy if exists "family skills delete" on public.family_member_skills;
create policy "family skills delete" on public.family_member_skills for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family knowledge read" on public.family_knowledge_resources;
create policy "family knowledge read" on public.family_knowledge_resources for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "family knowledge insert" on public.family_knowledge_resources;
create policy "family knowledge insert" on public.family_knowledge_resources for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
drop policy if exists "family knowledge update" on public.family_knowledge_resources;
create policy "family knowledge update" on public.family_knowledge_resources for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family knowledge delete" on public.family_knowledge_resources;
create policy "family knowledge delete" on public.family_knowledge_resources for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "family skill sessions read" on public.family_skill_sessions;
create policy "family skill sessions read" on public.family_skill_sessions for select to authenticated using(private.is_family_member(family_id));
drop policy if exists "family skill sessions insert" on public.family_skill_sessions;
create policy "family skill sessions insert" on public.family_skill_sessions for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and (teacher_member_id is null or exists(select 1 from public.family_members m where m.id=teacher_member_id and m.family_id=family_id)) and (learner_member_id is null or exists(select 1 from public.family_members m where m.id=learner_member_id and m.family_id=family_id)) and (skill_id is null or exists(select 1 from public.family_member_skills s where s.id=skill_id and s.family_id=family_id)));
drop policy if exists "family skill sessions update" on public.family_skill_sessions;
create policy "family skill sessions update" on public.family_skill_sessions for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])) and (teacher_member_id is null or exists(select 1 from public.family_members m where m.id=teacher_member_id and m.family_id=family_id)) and (learner_member_id is null or exists(select 1 from public.family_members m where m.id=learner_member_id and m.family_id=family_id)) and (skill_id is null or exists(select 1 from public.family_member_skills s where s.id=skill_id and s.family_id=family_id)));
drop policy if exists "family skill sessions delete" on public.family_skill_sessions;
create policy "family skill sessions delete" on public.family_skill_sessions for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
