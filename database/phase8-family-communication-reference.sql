-- Riehle Family Hub Phase 8 — family communication and connected living.
-- Reference copy of the applied Supabase migration. Existing auth and membership
-- functions are intentionally reused: private.is_family_member and
-- private.has_family_role. Storage files use the existing private family-memories bucket.
create table if not exists public.family_messages (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 sender_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(trim(body)) between 1 and 4000), created_at timestamptz not null default now()
);
create index if not exists family_messages_recent_idx on public.family_messages(family_id,created_at desc);
create index if not exists family_messages_sender_idx on public.family_messages(sender_id);
alter table public.family_messages enable row level security;
create policy "family members read messages" on public.family_messages for select to authenticated using(private.is_family_member(family_id));
create policy "family members send messages" on public.family_messages for insert to authenticated with check(private.is_family_member(family_id) and sender_id=(select auth.uid()));
create policy "authors and admins delete messages" on public.family_messages for delete to authenticated using(sender_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin']));
grant select,insert,delete on public.family_messages to authenticated;

create table if not exists public.family_shared_notes (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160), body text not null default '' check(char_length(body)<=12000),
 created_by uuid not null references auth.users(id), updated_at timestamptz not null default now(), created_at timestamptz not null default now()
);
create index if not exists family_shared_notes_idx on public.family_shared_notes(family_id,updated_at desc);
create index if not exists family_shared_notes_author_idx on public.family_shared_notes(created_by);
alter table public.family_shared_notes enable row level security;
create policy "family members read shared notes" on public.family_shared_notes for select to authenticated using(private.is_family_member(family_id));
create policy "family members create shared notes" on public.family_shared_notes for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "authors and admins update shared notes" on public.family_shared_notes for update to authenticated using(created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin'])) with check((created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin'])) and private.is_family_member(family_id));
create policy "authors and admins delete shared notes" on public.family_shared_notes for delete to authenticated using(created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin']));
grant select,insert,update,delete on public.family_shared_notes to authenticated;

create table if not exists public.family_polls (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 question text not null check(char_length(trim(question)) between 1 and 240), options text[] not null check(cardinality(options) between 2 and 8),
 created_by uuid not null references auth.users(id), closes_at timestamptz, created_at timestamptz not null default now()
);
create index if not exists family_polls_idx on public.family_polls(family_id,created_at desc);
create index if not exists family_polls_author_idx on public.family_polls(created_by);
alter table public.family_polls enable row level security;
create policy "family members read polls" on public.family_polls for select to authenticated using(private.is_family_member(family_id));
create policy "family members create polls" on public.family_polls for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "authors and admins update polls" on public.family_polls for update to authenticated using(created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin'])) with check((created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin'])) and private.is_family_member(family_id));
create policy "authors and admins delete polls" on public.family_polls for delete to authenticated using(created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin']));
grant select,insert,update,delete on public.family_polls to authenticated;

create table if not exists public.family_poll_votes (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 poll_id uuid not null references public.family_polls(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
 option_text text not null, created_at timestamptz not null default now(), unique(poll_id,user_id)
);
create index if not exists family_poll_votes_idx on public.family_poll_votes(poll_id,option_text);
create index if not exists family_poll_votes_family_user_idx on public.family_poll_votes(family_id,user_id);
alter table public.family_poll_votes enable row level security;
create policy "family members read poll votes" on public.family_poll_votes for select to authenticated using(private.is_family_member(family_id));
create policy "members vote in open polls" on public.family_poll_votes for insert to authenticated with check(private.is_family_member(family_id) and user_id=(select auth.uid()) and exists(select 1 from public.family_polls p where p.id=family_poll_votes.poll_id and p.family_id=family_poll_votes.family_id and family_poll_votes.option_text=any(p.options) and (p.closes_at is null or p.closes_at>now())));
create policy "members change own poll vote" on public.family_poll_votes for update to authenticated using(user_id=(select auth.uid()) and private.is_family_member(family_id)) with check(user_id=(select auth.uid()) and private.is_family_member(family_id) and exists(select 1 from public.family_polls p where p.id=family_poll_votes.poll_id and p.family_id=family_poll_votes.family_id and family_poll_votes.option_text=any(p.options) and (p.closes_at is null or p.closes_at>now())));
create policy "members remove own poll vote" on public.family_poll_votes for delete to authenticated using(user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin']));
grant select,insert,update,delete on public.family_poll_votes to authenticated;

create table if not exists public.family_emergency_contacts (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 contact_name text not null check(char_length(trim(contact_name)) between 1 and 140), relationship text not null default '',
 phone text not null default '', email text not null default '', notes text not null default '', is_primary boolean not null default false,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now()
);
create index if not exists family_emergency_contacts_idx on public.family_emergency_contacts(family_id,is_primary desc,contact_name);
create index if not exists family_emergency_contacts_author_idx on public.family_emergency_contacts(created_by);
alter table public.family_emergency_contacts enable row level security;
create policy "family members read emergency contacts" on public.family_emergency_contacts for select to authenticated using(private.is_family_member(family_id));
create policy "adults manage emergency contacts insert" on public.family_emergency_contacts for insert to authenticated with check(private.has_family_role(family_id,array['owner','admin','adult']) and created_by=(select auth.uid()));
create policy "adults manage emergency contacts update" on public.family_emergency_contacts for update to authenticated using(private.has_family_role(family_id,array['owner','admin','adult'])) with check(private.has_family_role(family_id,array['owner','admin','adult']));
create policy "adults manage emergency contacts delete" on public.family_emergency_contacts for delete to authenticated using(private.has_family_role(family_id,array['owner','admin','adult']));
grant select,insert,update,delete on public.family_emergency_contacts to authenticated;

create table if not exists public.family_documents (
 id uuid primary key default gen_random_uuid(), family_id uuid not null references public.families(id) on delete cascade,
 title text not null check(char_length(trim(title)) between 1 and 160), description text not null default '',
 storage_path text not null unique, file_name text not null, mime_type text not null,
 size_bytes bigint not null check(size_bytes between 1 and 10485760), uploaded_by uuid not null references auth.users(id),
 created_at timestamptz not null default now()
);
create index if not exists family_documents_idx on public.family_documents(family_id,created_at desc);
create index if not exists family_documents_uploader_idx on public.family_documents(uploaded_by);
alter table public.family_documents enable row level security;
create policy "family members read documents" on public.family_documents for select to authenticated using(private.is_family_member(family_id));
create policy "family members upload documents" on public.family_documents for insert to authenticated with check(private.is_family_member(family_id) and uploaded_by=(select auth.uid()));
create policy "uploaders and admins delete documents" on public.family_documents for delete to authenticated using(uploaded_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin']));
grant select,insert,delete on public.family_documents to authenticated;

-- Private Storage paths: {family_uuid}/documents/{uploader_uuid}/{file}.
create policy "family members read private family documents" on storage.objects for select to authenticated using(bucket_id='family-memories' and (storage.foldername(name))[2]='documents' and private.is_family_member(((storage.foldername(name))[1])::uuid));
create policy "family members upload private family documents" on storage.objects for insert to authenticated with check(bucket_id='family-memories' and (storage.foldername(name))[2]='documents' and (storage.foldername(name))[3]=(select auth.uid())::text and private.is_family_member(((storage.foldername(name))[1])::uuid));
create policy "uploaders and admins delete private family documents" on storage.objects for delete to authenticated using(bucket_id='family-memories' and (storage.foldername(name))[2]='documents' and ((storage.foldername(name))[3]=(select auth.uid())::text or private.has_family_role(((storage.foldername(name))[1])::uuid,array['owner','admin'])));
-- Keep message inserts flowing to active clients without polling.
do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='family_messages') then
  alter publication supabase_realtime add table public.family_messages;
 end if;
end $$;
