-- Phase 15: Family Memories, Albums & Legacy Center
create table if not exists public.family_memory_albums (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 120), description text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.family_archive_media (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 album_id uuid references public.family_memory_albums(id) on delete set null,
 media_type text not null check(media_type in ('photo','video')), file_path text not null, file_name text not null default '',
 mime_type text not null, file_size bigint not null check(file_size between 1 and 104857600),
 caption text not null default '', taken_on date, created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), unique(file_path)
);
create table if not exists public.family_timeline_events (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160), description text not null default '',
 event_type text not null default 'milestone' check(event_type in ('milestone','anniversary','birthday','family_history','celebration','other')),
 event_date date not null, member_id uuid references auth.users(id) on delete set null,
 repeats_yearly boolean not null default false, created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create table if not exists public.family_stories (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160),
 story text not null check(char_length(trim(story)) between 1 and 12000), storyteller_name text not null default '',
 story_date date, created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists family_memory_albums_family_idx on public.family_memory_albums(family_id,created_at desc);
create index if not exists family_archive_media_album_idx on public.family_archive_media(family_id,album_id,created_at desc);
create index if not exists family_timeline_events_date_idx on public.family_timeline_events(family_id,event_date desc);
create index if not exists family_stories_family_idx on public.family_stories(family_id,created_at desc);
alter table public.family_memory_albums enable row level security;
alter table public.family_archive_media enable row level security;
alter table public.family_timeline_events enable row level security;
alter table public.family_stories enable row level security;
create policy "members view family memory albums" on public.family_memory_albums for select to authenticated using(private.is_family_member(family_id));
create policy "members create family memory albums" on public.family_memory_albums for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "authors and adults update family memory albums" on public.family_memory_albums for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "authors and adults delete family memory albums" on public.family_memory_albums for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "members view family archive media" on public.family_archive_media for select to authenticated using(private.is_family_member(family_id));
create policy "members add family archive media" on public.family_archive_media for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and (album_id is null or exists(select 1 from public.family_memory_albums a where a.id=album_id and a.family_id=family_archive_media.family_id)));
create policy "authors and adults delete family archive media" on public.family_archive_media for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "members view family timeline" on public.family_timeline_events for select to authenticated using(private.is_family_member(family_id));
create policy "members add family timeline events" on public.family_timeline_events for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and (member_id is null or exists(select 1 from public.family_members m where m.family_id=family_timeline_events.family_id and m.user_id=member_id and m.status='active')));
create policy "authors and adults update family timeline" on public.family_timeline_events for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])) and (member_id is null or exists(select 1 from public.family_members m where m.family_id=family_timeline_events.family_id and m.user_id=member_id and m.status='active')));
create policy "authors and adults delete family timeline" on public.family_timeline_events for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "members view family stories" on public.family_stories for select to authenticated using(private.is_family_member(family_id));
create policy "members add family stories" on public.family_stories for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "authors and adults update family stories" on public.family_stories for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "authors and adults delete family stories" on public.family_stories for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
grant select,insert,update,delete on public.family_memory_albums,public.family_archive_media,public.family_timeline_events,public.family_stories to authenticated;
update storage.buckets set file_size_limit=104857600,allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'] where id='family-memories';
