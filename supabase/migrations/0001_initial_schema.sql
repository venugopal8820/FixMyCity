-- FixMyCity: Initial Supabase Schema (MVP + Admin Status Updates)
-- Safe to re-run: enums, tables, functions, triggers, bucket, and policies are idempotent.

-- ============================================================================
-- 1. ENUMS & PRIVATE HELPER SCHEMA
-- ============================================================================
do $$
begin
  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'issue_category' and n.nspname = 'public'
  ) then
    create type public.issue_category as enum (
      'pothole',
      'garbage',
      'streetlight',
      'water_leak',
      'drainage',
      'road_damage',
      'traffic_signal',
      'other'
    );
  end if;

  if not exists (
    select 1
    from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'issue_status' and n.nspname = 'public'
  ) then
    create type public.issue_status as enum (
      'open',
      'in_progress',
      'resolved'
    );
  end if;
end $$;

-- Keep SECURITY DEFINER helper functions out of the exposed `public` schema
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- ============================================================================
-- 2. PROFILES (User roles: citizen | admin)
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text check (full_name is null or char_length(trim(full_name)) between 1 and 120),
  role text not null default 'citizen' check (role in ('citizen', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Automatically create a citizen profile when a new user signs up
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    left(nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''), 120),
    'citizen'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Keep updated_at current when profiles are modified
create or replace function private.handle_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_before_update on public.profiles;
create trigger trg_profiles_before_update
  before update on public.profiles
  for each row execute function private.handle_profile_update();

-- Helper function used by RLS policies (non-exposed schema, checks auth.uid())
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles
      where id = (select auth.uid())
        and role = 'admin'
    );
$$;

revoke all on function private.is_admin() from public;
grant execute on function private.is_admin() to anon, authenticated;

-- Column-level least privilege: citizens can only update their own full_name, never role
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name) on table public.profiles to authenticated;

-- ============================================================================
-- 3. ISSUES (Public civic issue reports; anonymous or authenticated)
-- ============================================================================
create table if not exists public.issues (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  title text not null check (char_length(trim(title)) between 3 and 120),
  description text not null check (char_length(trim(description)) between 5 and 2000),
  category public.issue_category not null default 'other',
  status public.issue_status not null default 'open',
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  address text not null check (char_length(trim(address)) between 3 and 300),
  landmark text check (landmark is null or char_length(trim(landmark)) <= 200),
  image_path text check (image_path is null or image_path like 'issues/%'),
  image_url text check (image_url is null or image_url ~ '^https?://'),
  status_note text check (status_note is null or char_length(trim(status_note)) <= 500),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Maintain updated_at and resolved_at automatically
create or replace function private.handle_issue_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();

  if new.status = 'resolved' and old.status is distinct from 'resolved' then
    new.resolved_at = coalesce(new.resolved_at, now());
  elsif new.status <> 'resolved' and old.status = 'resolved' then
    new.resolved_at = null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_issues_before_update on public.issues;
create trigger trg_issues_before_update
  before update on public.issues
  for each row execute function private.handle_issue_update();

-- Explicit Data API grants (works regardless of default auto-grant settings)
revoke all on table public.issues from anon, authenticated;
grant select, insert on table public.issues to anon, authenticated;
grant update, delete on table public.issues to authenticated;

-- Indexes for feed filtering, "my reports", and map bounding-box queries
create index if not exists idx_issues_status on public.issues (status);
create index if not exists idx_issues_category on public.issues (category);
create index if not exists idx_issues_created_at on public.issues (created_at desc);
create index if not exists idx_issues_reporter_id on public.issues (reporter_id)
  where reporter_id is not null;
create index if not exists idx_issues_lat_lng on public.issues (latitude, longitude);

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.issues enable row level security;

-- Profiles policies
drop policy if exists "Users can view own profile or admins view all" on public.profiles;
create policy "Users can view own profile or admins view all"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()) or private.is_admin());

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Issues policies
drop policy if exists "Anyone can view civic issues" on public.issues;
create policy "Anyone can view civic issues"
  on public.issues
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Anonymous and logged-in users can report issues" on public.issues;
create policy "Anonymous and logged-in users can report issues"
  on public.issues
  for insert
  to anon, authenticated
  with check (
    status = 'open'
    and status_note is null
    and resolved_at is null
    and (
      ((select auth.uid()) is null and reporter_id is null)
      or ((select auth.uid()) is not null and (reporter_id is null or reporter_id = (select auth.uid())))
    )
  );

drop policy if exists "Admins can update issues" on public.issues;
create policy "Admins can update issues"
  on public.issues
  for update
  to authenticated
  using (private.is_admin())
  with check (private.is_admin());

drop policy if exists "Admins can delete issues" on public.issues;
create policy "Admins can delete issues"
  on public.issues
  for delete
  to authenticated
  using (private.is_admin());

-- ============================================================================
-- 5. STORAGE BUCKET & POLICIES (issue-images)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'issue-images',
  'issue-images',
  true,
  5242880, -- 5 MB max
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Public buckets serve files via /object/public/... without needing a SELECT policy.
-- Omitting a broad SELECT policy prevents anonymous users from listing all bucket files.
drop policy if exists "Public can view issue images" on storage.objects;

drop policy if exists "Anyone can upload issue images to issues folder" on storage.objects;
create policy "Anyone can upload issue images to issues folder"
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'issue-images'
    and (storage.foldername(name))[1] = 'issues'
  );

drop policy if exists "Admins can delete issue images" on storage.objects;
create policy "Admins can delete issue images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'issue-images'
    and private.is_admin()
  );
