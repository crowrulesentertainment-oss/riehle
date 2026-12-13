-- Private short video shoutouts shared within each family.
create table if not exists public.family_video_shoutouts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  message text not null default '' check (char_length(message) <= 280),
  media_path text not null unique,
  duration_seconds integer not null check (duration_seconds between 1 and 30),
  file_size_bytes bigint not null check (file_size_bytes between 1 and 26214400),
  mime_type text not null check (mime_type in ('video/mp4','video/webm','video/quicktime')),
  created_at timestamptz not null default now()
);
alter table public.family_video_shoutouts enable row level security;
grant select, insert, delete on public.family_video_shoutouts to authenticated;
create policy "Active family members view video shoutouts" on public.family_video_shoutouts for select to authenticated using (private.is_family_member(family_id));
create policy "Members publish their own video shoutouts" on public.family_video_shoutouts for insert to authenticated with check (sender_id = (select auth.uid()) and private.is_family_member(family_id) and exists (select 1 from public.family_members m where m.family_id = family_video_shoutouts.family_id and m.user_id = (select auth.uid()) and m.status = 'active'));
create policy "Authors and family admins delete video shoutouts" on public.family_video_shoutouts for delete to authenticated using (private.is_family_member(family_id) and (sender_id = (select auth.uid()) or private.has_family_role(family_id, array['owner','admin']::text[])));
create index if not exists family_video_shoutouts_feed_idx on public.family_video_shoutouts(family_id, created_at desc);

-- Uploaders can remove their own shoutout videos; existing family admin policy remains intact.
create policy "Members delete own shoutout videos" on storage.objects for delete to authenticated using (bucket_id = 'family-memories' and (storage.foldername(name))[3] = 'shoutouts' and (storage.foldername(name))[2] = (select auth.uid())::text and private.is_family_member(((storage.foldername(name))[1])::uuid));
