-- Riehle Family Hub Phase 2: chores, meal planning and shared groceries.
-- Apply after Phase 1. Existing Phase 1 tables/functions remain unchanged.

create table if not exists public.family_chores (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '',
  category text not null default 'general' check (category in ('cleaning','kitchen','laundry','yard','pets','general')),
  assigned_to uuid references auth.users(id) on delete set null,
  recurrence text not null default 'one_time' check (recurrence in ('one_time','daily','weekly','monthly')),
  due_date date,
  points integer not null default 1 check (points between 0 and 100),
  is_active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_chore_completions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  chore_id uuid not null references public.family_chores(id) on delete cascade,
  completion_date date not null default ((now() at time zone 'UTC')::date),
  completed_by uuid not null references auth.users(id) on delete restrict,
  note text not null default '',
  created_at timestamptz not null default now(),
  unique(chore_id, completion_date)
);

create table if not exists public.family_meal_plans (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  plan_date date not null,
  meal_type text not null check (meal_type in ('breakfast','lunch','dinner','snack')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  notes text not null default '',
  recipe_url text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_grocery_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families(id) on delete cascade,
  item_name text not null check (char_length(trim(item_name)) between 1 and 120),
  quantity text not null default '1',
  category text not null default 'other' check (category in ('produce','dairy','meat','bakery','frozen','pantry','household','other')),
  list_name text not null default 'Family shopping',
  needed_by date,
  is_checked boolean not null default false,
  added_by uuid not null references auth.users(id) on delete restrict,
  checked_by uuid references auth.users(id) on delete set null,
  checked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists family_chores_family_active_idx on public.family_chores(family_id,is_active,due_date);
create index if not exists family_chores_assigned_idx on public.family_chores(assigned_to);
create index if not exists family_chore_completions_family_date_idx on public.family_chore_completions(family_id,completion_date desc);
create index if not exists family_chore_completions_chore_date_idx on public.family_chore_completions(chore_id,completion_date);
create index if not exists family_meal_plans_family_date_idx on public.family_meal_plans(family_id,plan_date,meal_type);
create index if not exists family_grocery_items_family_list_idx on public.family_grocery_items(family_id,list_name,is_checked,category);

alter table public.family_chores enable row level security;
alter table public.family_chore_completions enable row level security;
alter table public.family_meal_plans enable row level security;
alter table public.family_grocery_items enable row level security;

create policy "family members can view chores" on public.family_chores
for select to authenticated using (private.is_family_member(family_id));
create policy "adults can add chores" on public.family_chores
for insert to authenticated with check (
 private.has_family_role(family_id,array['owner','admin','adult'])
 and created_by=(select auth.uid())
);
create policy "adults can update chores" on public.family_chores
for update to authenticated using (private.has_family_role(family_id,array['owner','admin','adult']))
with check (private.has_family_role(family_id,array['owner','admin','adult']));
create policy "admins can delete chores" on public.family_chores
for delete to authenticated using (private.has_family_role(family_id,array['owner','admin']));

create policy "family members can view chore completions" on public.family_chore_completions
for select to authenticated using (private.is_family_member(family_id));
create policy "members can complete eligible chores" on public.family_chore_completions
for insert to authenticated with check (
 completed_by=(select auth.uid())
 and private.is_family_member(family_id)
 and exists (
  select 1 from public.family_chores c
  where c.id=chore_id and c.family_id=family_chore_completions.family_id and c.is_active
  and (c.assigned_to is null or c.assigned_to=(select auth.uid())
       or private.has_family_role(family_id,array['owner','admin','adult']))
 )
);
create policy "completers and admins can remove completion" on public.family_chore_completions
for delete to authenticated using (
 completed_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])
);

create policy "family members can view meal plans" on public.family_meal_plans
for select to authenticated using (private.is_family_member(family_id));
create policy "family members can add meal plans" on public.family_meal_plans
for insert to authenticated with check (private.is_family_member(family_id) and created_by=(select auth.uid()));
create policy "authors and admins can update meal plans" on public.family_meal_plans
for update to authenticated using (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))
with check (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']));
create policy "authors and admins can delete meal plans" on public.family_meal_plans
for delete to authenticated using (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']));

create policy "family members can view grocery items" on public.family_grocery_items
for select to authenticated using (private.is_family_member(family_id));
create policy "family members can add grocery items" on public.family_grocery_items
for insert to authenticated with check (private.is_family_member(family_id) and added_by=(select auth.uid()));
create policy "family members can update grocery items" on public.family_grocery_items
for update to authenticated using (private.is_family_member(family_id))
with check (private.is_family_member(family_id));
create policy "family members can remove grocery items" on public.family_grocery_items
for delete to authenticated using (private.is_family_member(family_id));

grant select,insert,update,delete on public.family_chores to authenticated;
grant select,insert,delete on public.family_chore_completions to authenticated;
grant select,insert,update,delete on public.family_meal_plans to authenticated;
grant select,insert,update,delete on public.family_grocery_items to authenticated;

-- Phase 2 follow-up hardening and foreign-key indexes.
create index if not exists family_chore_completions_completed_by_idx on public.family_chore_completions(completed_by);
create index if not exists family_chores_created_by_idx on public.family_chores(created_by);
create index if not exists family_grocery_items_added_by_idx on public.family_grocery_items(added_by);
create index if not exists family_grocery_items_checked_by_idx on public.family_grocery_items(checked_by);
create index if not exists family_meal_plans_created_by_idx on public.family_meal_plans(created_by);
drop policy if exists "authors and admins can update meal plans" on public.family_meal_plans;
create policy "authors and admins can update meal plans" on public.family_meal_plans
for update to authenticated
using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])))
with check (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])));
drop policy if exists "adults can add chores" on public.family_chores;
create policy "adults can add chores" on public.family_chores
for insert to authenticated with check (
 private.has_family_role(family_id,array['owner','admin','adult'])
 and created_by=(select auth.uid())
 and (assigned_to is null or exists(select 1 from public.family_members m where m.family_id=family_chores.family_id and m.user_id=family_chores.assigned_to and m.status='active'))
);


-- Weekly dinner planner: assign a family member as the cook for each meal.
alter table public.family_meal_plans
  add column if not exists cook_user_id uuid references auth.users(id) on delete set null;
create index if not exists family_meal_plans_cook_user_idx
  on public.family_meal_plans(family_id,cook_user_id,plan_date);
drop policy if exists "family members can add meal plans" on public.family_meal_plans;
create policy "family members can add meal plans" on public.family_meal_plans
for insert to authenticated
with check (
  private.is_family_member(family_id)
  and created_by=(select auth.uid())
  and (cook_user_id is null or exists (
    select 1 from public.family_members m
    where m.family_id=family_meal_plans.family_id
      and m.user_id=family_meal_plans.cook_user_id and m.status='active'
  ))
);
drop policy if exists "authors and admins can update meal plans" on public.family_meal_plans;
create policy "authors and admins can update meal plans" on public.family_meal_plans
for update to authenticated
using (private.is_family_member(family_id) and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult'])))
with check (
  private.is_family_member(family_id)
  and (created_by=(select auth.uid()) or private.has_family_role(family_id,array['owner','admin','adult']))
  and (cook_user_id is null or exists (
    select 1 from public.family_members m
    where m.family_id=family_meal_plans.family_id
      and m.user_id=family_meal_plans.cook_user_id and m.status='active'
  ))
);
