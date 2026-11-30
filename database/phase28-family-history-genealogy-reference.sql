
create table if not exists public.family_ancestors (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 full_name text not null check(length(trim(full_name)) between 1 and 180), birth_date date, death_date date,
 birth_place text not null default '', death_place text not null default '', generation_label text not null default '',
 biography text not null default '', photo_url text not null default '', is_living boolean not null default false,
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(family_id,id)
);
create table if not exists public.family_ancestor_relationships (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 person_id uuid not null, related_person_id uuid not null,
 relationship_type text not null check(relationship_type in ('parent','child','spouse','sibling','grandparent','grandchild','aunt_uncle','niece_nephew','cousin','other')),
 notes text not null default '', created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
 check(person_id <> related_person_id),
 foreign key(family_id,person_id) references public.family_ancestors(family_id,id) on delete cascade,
 foreign key(family_id,related_person_id) references public.family_ancestors(family_id,id) on delete cascade
);
create table if not exists public.family_history_records (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 ancestor_id uuid, record_type text not null check(record_type in ('photo','document','certificate','census','newspaper','military','immigration','letter','other')),
 title text not null check(length(trim(title)) between 1 and 180), record_date date, source_name text not null default '',
 source_url text not null default '', storage_url text not null default '', notes text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
 foreign key(family_id,ancestor_id) references public.family_ancestors(family_id,id) on delete set null (ancestor_id)
);
create table if not exists public.family_oral_histories (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 storyteller_name text not null check(length(trim(storyteller_name)) between 1 and 140),
 title text not null check(length(trim(title)) between 1 and 180), recorded_on date, story_text text not null default '',
 audio_url text not null default '', related_ancestor_id uuid, created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 foreign key(family_id,related_ancestor_id) references public.family_ancestors(family_id,id) on delete set null (related_ancestor_id)
);
create index if not exists family_ancestors_family_name_idx on public.family_ancestors(family_id,full_name);
create index if not exists family_ancestor_relationships_family_idx on public.family_ancestor_relationships(family_id,person_id);
create index if not exists family_history_records_family_date_idx on public.family_history_records(family_id,record_date desc);
create index if not exists family_oral_histories_family_date_idx on public.family_oral_histories(family_id,recorded_on desc);
alter table public.family_ancestors enable row level security;
alter table public.family_ancestor_relationships enable row level security;
alter table public.family_history_records enable row level security;
alter table public.family_oral_histories enable row level security;
grant select,insert,update,delete on public.family_ancestors,public.family_ancestor_relationships,public.family_history_records,public.family_oral_histories to authenticated;
revoke all on public.family_ancestors,public.family_ancestor_relationships,public.family_history_records,public.family_oral_histories from anon;


create policy "family ancestors read" on public.family_ancestors for select to authenticated using(private.is_family_member(family_id));
create policy "family ancestors insert" on public.family_ancestors for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "family ancestors update" on public.family_ancestors for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family ancestors delete" on public.family_ancestors for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));


create policy "family ancestor relationships read" on public.family_ancestor_relationships for select to authenticated using(private.is_family_member(family_id));
create policy "family ancestor relationships insert" on public.family_ancestor_relationships for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "family ancestor relationships update" on public.family_ancestor_relationships for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family ancestor relationships delete" on public.family_ancestor_relationships for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));


create policy "family history records read" on public.family_history_records for select to authenticated using(private.is_family_member(family_id));
create policy "family history records insert" on public.family_history_records for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "family history records update" on public.family_history_records for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family history records delete" on public.family_history_records for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));


create policy "family oral histories read" on public.family_oral_histories for select to authenticated using(private.is_family_member(family_id));
create policy "family oral histories insert" on public.family_oral_histories for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "family oral histories update" on public.family_oral_histories for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family oral histories delete" on public.family_oral_histories for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));

