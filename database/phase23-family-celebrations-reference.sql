-- Phase 23 — Family Traditions, Celebrations & Special Occasions
create table if not exists public.family_celebrations (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 occasion_type text not null check(occasion_type in ('birthday','anniversary','holiday','reunion','annual_event','tradition','recipe','special_occasion')),
 title text not null check(length(trim(title)) between 1 and 180),
 details text not null default '',
 occasion_date date,
 recurrence text not null default 'none' check(recurrence in ('none','yearly')),
 member_user_id uuid references auth.users(id) on delete set null,
 location text not null default '',
 ingredients text not null default '',
 instructions text not null default '',
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.family_gift_plans (
 id uuid primary key default gen_random_uuid(),
 family_id uuid not null references public.families(id) on delete cascade,
 occasion_id uuid references public.family_celebrations(id) on delete set null,
 recipient_user_id uuid references auth.users(id) on delete set null,
 gift_idea text not null check(length(trim(gift_idea)) between 1 and 240),
 notes text not null default '',
 budget numeric(10,2) check(budget is null or budget>=0),
 status text not null default 'idea' check(status in ('idea','considering','purchased','wrapped','given')),
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now()
);
create index if not exists family_celebrations_family_date_idx on public.family_celebrations(family_id,occasion_date);
create index if not exists family_gift_plans_family_idx on public.family_gift_plans(family_id,created_at desc);
alter table public.family_celebrations enable row level security;
alter table public.family_gift_plans enable row level security;
grant select,insert,update,delete on public.family_celebrations,public.family_gift_plans to authenticated;
revoke all on public.family_celebrations,public.family_gift_plans from anon;
create policy "family celebrations read" on public.family_celebrations for select to authenticated using(private.is_family_member(family_id));
create policy "family celebrations insert" on public.family_celebrations for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and (member_user_id is null or member_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family celebrations update" on public.family_celebrations for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or member_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (member_user_id is null or member_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family celebrations delete" on public.family_celebrations for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
create policy "family gift plans read" on public.family_gift_plans for select to authenticated using(private.is_family_member(family_id));
create policy "family gift plans insert" on public.family_gift_plans for insert to authenticated with check(private.is_family_member(family_id) and created_by=(select auth.uid()) and (recipient_user_id is null or recipient_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])) and (occasion_id is null or exists(select 1 from public.family_celebrations c where c.id=occasion_id and c.family_id=family_gift_plans.family_id)));
create policy "family gift plans update" on public.family_gift_plans for update to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or recipient_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))) with check(private.is_family_member(family_id) and (recipient_user_id is null or recipient_user_id=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])) and (occasion_id is null or exists(select 1 from public.family_celebrations c where c.id=occasion_id and c.family_id=family_gift_plans.family_id)));
create policy "family gift plans delete" on public.family_gift_plans for delete to authenticated using(private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
