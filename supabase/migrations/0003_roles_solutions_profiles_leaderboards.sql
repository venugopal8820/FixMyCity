-- FixMyCity: Master Admin Hierarchy, Community Solving, Profiles, Accuracy Tagging & Leaderboards
-- Safe, idempotent migration.

-- ============================================================================
-- 1. ENUMS: user_role & accuracy_tag
-- ============================================================================
do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'user_role' and n.nspname = 'public'
  ) then
    create type public.user_role as enum (
      'citizen',
      'tester',
      'ngo',
      'govt_official',
      'master_admin'
    );
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'accuracy_tag' and n.nspname = 'public'
  ) then
    create type public.accuracy_tag as enum (
      'unverified',
      'accurate',
      'needs_review',
      'incorrect'
    );
  end if;
end $$;

-- ============================================================================
-- 2. EXPAND public.profiles & CONVERT role TO public.user_role
-- ============================================================================
alter table public.profiles
  add column if not exists phone text,
  add column if not exists organization text,
  add column if not exists city text,
  add column if not exists bio text,
  add column if not exists avatar_url text,
  add column if not exists show_on_leaderboard boolean not null default true;

alter table public.profiles drop constraint if exists profiles_phone_check;
alter table public.profiles
  add constraint profiles_phone_check
  check (phone is null or char_length(trim(phone)) between 5 and 30);

alter table public.profiles drop constraint if exists profiles_organization_check;
alter table public.profiles
  add constraint profiles_organization_check
  check (organization is null or char_length(trim(organization)) <= 120);

alter table public.profiles drop constraint if exists profiles_city_check;
alter table public.profiles
  add constraint profiles_city_check
  check (city is null or char_length(trim(city)) <= 100);

alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles
  add constraint profiles_bio_check
  check (bio is null or char_length(trim(bio)) <= 300);

alter table public.profiles drop constraint if exists profiles_avatar_url_check;
alter table public.profiles
  add constraint profiles_avatar_url_check
  check (avatar_url is null or avatar_url ~ '^https?://');

-- Convert role column cleanly from text -> public.user_role (if still text)
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'role'
      and data_type = 'text'
  ) then
    alter table public.profiles drop constraint if exists profiles_role_check;
    alter table public.profiles alter column role drop default;
    alter table public.profiles
      alter column role type public.user_role
      using (
        case
          when role = 'admin' then 'master_admin'::public.user_role
          when role in ('citizen', 'tester', 'ngo', 'govt_official', 'master_admin') then role::public.user_role
          else 'citizen'::public.user_role
        end
      );
    alter table public.profiles alter column role set default 'citizen'::public.user_role;
  end if;
end $$;

-- Promote Venu Gopal to Master Admin
update public.profiles
set role = 'master_admin'::public.user_role
where id in (
  select id from auth.users where lower(email) = 'venugopal08820@gmail.com'
);

-- Update signup trigger to use user_role enum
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
    'citizen'::public.user_role
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ============================================================================
-- 3. PRIVATE ROLE HELPER FUNCTIONS (non-exposed `private` schema)
-- ============================================================================
create or replace function private.current_user_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select role
  from public.profiles
  where id = (select auth.uid())
  limit 1;
$$;

create or replace function private.is_master_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid())
        and role = 'master_admin'::public.user_role
    );
$$;

create or replace function private.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid())
        and role in (
          'master_admin'::public.user_role,
          'tester'::public.user_role,
          'ngo'::public.user_role,
          'govt_official'::public.user_role
        )
    );
$$;

create or replace function private.is_official_solver()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1 from public.profiles
      where id = (select auth.uid())
        and role in (
          'master_admin'::public.user_role,
          'ngo'::public.user_role,
          'govt_official'::public.user_role
        )
    );
$$;

-- Keep is_admin() aligned with master_admin for backward compatibility
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_master_admin();
$$;

revoke all on function private.current_user_role() from public;
revoke all on function private.is_master_admin() from public;
revoke all on function private.is_staff() from public;
revoke all on function private.is_official_solver() from public;
revoke all on function private.is_admin() from public;

grant execute on function private.current_user_role() to anon, authenticated;
grant execute on function private.is_master_admin() to anon, authenticated;
grant execute on function private.is_staff() to anon, authenticated;
grant execute on function private.is_official_solver() to anon, authenticated;
grant execute on function private.is_admin() to anon, authenticated;

-- Column-level least privilege on public.profiles
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone, organization, city, bio, avatar_url, show_on_leaderboard)
  on table public.profiles to authenticated;

drop policy if exists "Users can view own profile or admins view all" on public.profiles;
drop policy if exists "Users can view own profile or master admin views all" on public.profiles;
create policy "Users can view own profile or master admin views all"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()) or private.is_master_admin());

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles
  for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ============================================================================
-- 4. EXTEND public.issues WITH ACCURACY TAGGING & RESOLUTION TRACKING
-- ============================================================================
alter table public.issues
  add column if not exists accuracy_tag public.accuracy_tag not null default 'unverified',
  add column if not exists accuracy_note text,
  add column if not exists tagged_by uuid references auth.users(id) on delete set null,
  add column if not exists tagged_at timestamptz,
  add column if not exists resolved_by uuid references auth.users(id) on delete set null,
  add column if not exists resolved_by_type text,
  add column if not exists resolved_by_name text,
  add column if not exists resolution_note text,
  add column if not exists resolution_proof_path text,
  add column if not exists resolution_proof_url text;

alter table public.issues drop constraint if exists issues_accuracy_note_check;
alter table public.issues
  add constraint issues_accuracy_note_check
  check (accuracy_note is null or char_length(trim(accuracy_note)) <= 500);

alter table public.issues drop constraint if exists issues_resolved_by_type_check;
alter table public.issues
  add constraint issues_resolved_by_type_check
  check (
    resolved_by_type is null
    or resolved_by_type in ('citizen', 'anonymous', 'ngo', 'govt_official', 'master_admin')
  );

alter table public.issues drop constraint if exists issues_resolution_note_check;
alter table public.issues
  add constraint issues_resolution_note_check
  check (resolution_note is null or char_length(trim(resolution_note)) <= 500);

alter table public.issues drop constraint if exists issues_resolution_proof_url_check;
alter table public.issues
  add constraint issues_resolution_proof_url_check
  check (resolution_proof_url is null or resolution_proof_url ~ '^https?://');

create index if not exists idx_issues_accuracy_tag on public.issues (accuracy_tag);
create index if not exists idx_issues_resolved_by on public.issues (resolved_by) where resolved_by is not null;

-- Update SELECT, UPDATE, DELETE RLS policies on public.issues
drop policy if exists "Anyone can view approved civic issues" on public.issues;
create policy "Anyone can view approved civic issues"
  on public.issues
  for select
  to anon, authenticated
  using (
    verification_status = 'approved'
    or (
      (select auth.uid()) is not null
      and (
        reporter_id = (select auth.uid())
        or private.is_staff()
      )
    )
  );

drop policy if exists "Admins can update issues" on public.issues;
drop policy if exists "Staff can update issues" on public.issues;
create policy "Staff can update issues"
  on public.issues
  for update
  to authenticated
  using (private.is_staff())
  with check (private.is_staff());

drop policy if exists "Admins can delete issues" on public.issues;
drop policy if exists "Master admin can delete issues" on public.issues;
create policy "Master admin can delete issues"
  on public.issues
  for delete
  to authenticated
  using (private.is_master_admin());

-- Guard testers from changing status/resolved fields directly (only via official solvers or solution approval RPC)
create or replace function private.enforce_issue_update_role()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role public.user_role;
begin
  -- Allow service_role or internal SECURITY DEFINER operations
  if (select auth.uid()) is null or current_setting('fixmycity.internal_op', true) = 'true' then
    return new;
  end if;

  v_role := private.current_user_role();

  if v_role = 'tester'::public.user_role then
    if new.status is distinct from old.status
       or new.status_note is distinct from old.status_note
       or new.resolved_by is distinct from old.resolved_by
       or new.resolved_by_type is distinct from old.resolved_by_type
       or new.resolution_proof_path is distinct from old.resolution_proof_path then
      raise exception 'Testers can tag accuracy and verify pending items, but cannot change dispatch status directly.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_issues_enforce_update_role on public.issues;
create trigger trg_issues_enforce_update_role
  before update on public.issues
  for each row execute function private.enforce_issue_update_role();

-- ============================================================================
-- 5. COMMUNITY SOLUTIONS TABLE (public.issue_solutions)
-- ============================================================================
create table if not exists public.issue_solutions (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.issues(id) on delete cascade,
  solver_id uuid references auth.users(id) on delete set null,
  note text check (note is null or char_length(trim(note)) <= 1000),
  proof_path text not null check (proof_path like 'solutions/%' or proof_path like 'issues/%'),
  proof_url text check (proof_url is null or proof_url ~ '^https?://'),
  proof_sha256 text not null check (proof_sha256 ~ '^[0-9a-f]{64}$'),
  ai_confidence real check (ai_confidence is null or (ai_confidence >= 0 and ai_confidence <= 1)),
  ai_reason text check (ai_reason is null or char_length(trim(ai_reason)) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(trim(review_note)) <= 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_issue_solutions_issue_id on public.issue_solutions (issue_id);
create index if not exists idx_issue_solutions_status on public.issue_solutions (status);
create index if not exists idx_issue_solutions_solver_id on public.issue_solutions (solver_id) where solver_id is not null;
create index if not exists idx_issue_solutions_sha256 on public.issue_solutions (proof_sha256);

alter table public.issue_solutions enable row level security;

-- Revoke direct INSERT (all submissions must pass through `submit-resolution` Edge Function)
revoke all on table public.issue_solutions from anon, authenticated;
grant select, update on table public.issue_solutions to authenticated;
grant delete on table public.issue_solutions to authenticated;

drop policy if exists "Staff and submitter can view solutions" on public.issue_solutions;
create policy "Staff and submitter can view solutions"
  on public.issue_solutions
  for select
  to authenticated
  using (
    private.is_staff()
    or solver_id = (select auth.uid())
  );

drop policy if exists "Staff can review solutions" on public.issue_solutions;
create policy "Staff can review solutions"
  on public.issue_solutions
  for update
  to authenticated
  using (private.is_staff())
  with check (private.is_staff());

drop policy if exists "Master admin can delete solutions" on public.issue_solutions;
create policy "Master admin can delete solutions"
  on public.issue_solutions
  for delete
  to authenticated
  using (private.is_master_admin());

-- ============================================================================
-- 6. PERSISTENT CONTRIBUTION LEDGER (survives deleted solved issues!)
-- ============================================================================
create table if not exists public.contribution_ledger (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid references public.issues(id) on delete set null,
  user_id uuid not null references auth.users(id) on delete cascade,
  contribution_type text not null check (contribution_type in ('report_approved', 'issue_resolved')),
  created_at timestamptz not null default now()
);

create unique index if not exists idx_contribution_ledger_unique
  on public.contribution_ledger (issue_id, user_id, contribution_type)
  where issue_id is not null;

create index if not exists idx_contribution_ledger_user_type
  on public.contribution_ledger (user_id, contribution_type);

alter table public.contribution_ledger enable row level security;
revoke all on table public.contribution_ledger from anon, authenticated;
grant select on table public.contribution_ledger to authenticated;

drop policy if exists "Users view own contributions or master admin views all" on public.contribution_ledger;
create policy "Users view own contributions or master admin views all"
  on public.contribution_ledger
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_master_admin()
  );

-- Automatic credit trigger for approved reports & citizen-resolved issues
create or replace function private.sync_issue_contributions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Credit reporter when issue is approved and not tagged incorrect
  if new.verification_status = 'approved'
     and new.reporter_id is not null
     and new.accuracy_tag <> 'incorrect'::public.accuracy_tag then
    insert into public.contribution_ledger (issue_id, user_id, contribution_type)
    values (new.id, new.reporter_id, 'report_approved')
    on conflict do nothing;
  end if;

  -- Remove report credit if staff marks a live issue as incorrect
  if tg_op = 'UPDATE'
     and new.accuracy_tag = 'incorrect'::public.accuracy_tag
     and old.accuracy_tag is distinct from 'incorrect'::public.accuracy_tag then
    delete from public.contribution_ledger
    where issue_id = new.id
      and contribution_type = 'report_approved';
  end if;

  -- Credit citizen solver when issue is resolved by a citizen
  if new.status = 'resolved'::public.issue_status
     and new.resolved_by is not null
     and new.resolved_by_type = 'citizen' then
    insert into public.contribution_ledger (issue_id, user_id, contribution_type)
    values (new.id, new.resolved_by, 'issue_resolved')
    on conflict do nothing;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_issues_sync_contributions on public.issues;
create trigger trg_issues_sync_contributions
  after insert or update of verification_status, accuracy_tag, status, resolved_by, resolved_by_type
  on public.issues
  for each row execute function private.sync_issue_contributions();

-- Backfill existing approved reports into contribution_ledger
insert into public.contribution_ledger (issue_id, user_id, contribution_type)
select id, reporter_id, 'report_approved'
from public.issues
where verification_status = 'approved'
  and reporter_id is not null
  and accuracy_tag <> 'incorrect'::public.accuracy_tag
on conflict do nothing;

-- ============================================================================
-- 7. PUBLIC LEADERBOARD RPCs (NO EMAIL / NO PHONE EXPOSED)
-- ============================================================================
create or replace function public.get_reporter_leaderboard(limit_count integer default 25)
returns table (
  rank bigint,
  user_id uuid,
  display_name text,
  city text,
  organization text,
  avatar_url text,
  score bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with counts as (
    select cl.user_id, count(*)::bigint as score
    from public.contribution_ledger cl
    where cl.contribution_type = 'report_approved'
    group by cl.user_id
  )
  select
    row_number() over (order by c.score desc, p.created_at asc) as rank,
    p.id as user_id,
    coalesce(nullif(trim(p.full_name), ''), 'Civic Member') as display_name,
    p.city,
    p.organization,
    p.avatar_url,
    c.score
  from counts c
  join public.profiles p on p.id = c.user_id
  where p.show_on_leaderboard = true
    and p.role = 'citizen'::public.user_role
  order by c.score desc, p.created_at asc
  limit least(greatest(coalesce(limit_count, 25), 1), 100);
$$;

create or replace function public.get_solver_leaderboard(limit_count integer default 25)
returns table (
  rank bigint,
  user_id uuid,
  display_name text,
  city text,
  organization text,
  avatar_url text,
  score bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with counts as (
    select cl.user_id, count(*)::bigint as score
    from public.contribution_ledger cl
    where cl.contribution_type = 'issue_resolved'
    group by cl.user_id
  )
  select
    row_number() over (order by c.score desc, p.created_at asc) as rank,
    p.id as user_id,
    coalesce(nullif(trim(p.full_name), ''), 'Civic Volunteer') as display_name,
    p.city,
    p.organization,
    p.avatar_url,
    c.score
  from counts c
  join public.profiles p on p.id = c.user_id
  where p.show_on_leaderboard = true
    and p.role = 'citizen'::public.user_role
  order by c.score desc, p.created_at asc
  limit least(greatest(coalesce(limit_count, 25), 1), 100);
$$;

-- Personal stats for currently signed-in user
create or replace function public.get_my_contribution_stats()
returns table (
  reports_approved bigint,
  issues_resolved bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(case when contribution_type = 'report_approved' then 1 else 0 end), 0)::bigint,
    coalesce(sum(case when contribution_type = 'issue_resolved' then 1 else 0 end), 0)::bigint
  from public.contribution_ledger
  where user_id = (select auth.uid());
$$;

revoke all on function public.get_reporter_leaderboard(integer) from public;
revoke all on function public.get_solver_leaderboard(integer) from public;
revoke all on function public.get_my_contribution_stats() from public, anon;

grant execute on function public.get_reporter_leaderboard(integer) to anon, authenticated;
grant execute on function public.get_solver_leaderboard(integer) to anon, authenticated;
grant execute on function public.get_my_contribution_stats() to authenticated;

-- ============================================================================
-- 8. SOLUTION APPROVAL RPC (atomic transition, safe for Testers & Staff)
-- ============================================================================
create or replace function public.approve_issue_solution(
  p_solution_id uuid,
  p_public_proof_path text,
  p_public_proof_url text,
  p_review_note text default null
)
returns public.issues
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sol public.issue_solutions;
  v_solver_name text;
  v_solver_type text;
  v_updated public.issues;
begin
  if not private.is_staff() then
    raise exception 'Staff access required to approve solutions.'
      using errcode = '42501';
  end if;

  if p_public_proof_path is null or p_public_proof_path not like 'issues/%' then
    raise exception 'Approved proof photo must be stored under issues/.'
      using errcode = '22023';
  end if;

  select * into v_sol
  from public.issue_solutions
  where id = p_solution_id
    and status = 'pending'
  for update;

  if not found then
    raise exception 'Pending solution not found or already reviewed.'
      using errcode = 'P0002';
  end if;

  if v_sol.solver_id is not null then
    select coalesce(nullif(trim(full_name), ''), 'Civic Volunteer')
      into v_solver_name
    from public.profiles
    where id = v_sol.solver_id;

    select case
      when role in ('ngo'::public.user_role, 'govt_official'::public.user_role, 'master_admin'::public.user_role)
        then role::text
      else 'citizen'
    end into v_solver_type
    from public.profiles
    where id = v_sol.solver_id;
  else
    v_solver_name := 'Anonymous Volunteer';
    v_solver_type := 'anonymous';
  end if;

  -- Bypass tester status guard strictly inside this transaction
  perform set_config('fixmycity.internal_op', 'true', true);

  update public.issue_solutions
  set
    status = 'approved',
    proof_path = p_public_proof_path,
    proof_url = p_public_proof_url,
    reviewed_by = (select auth.uid()),
    reviewed_at = now(),
    review_note = nullif(trim(coalesce(p_review_note, '')), '')
  where id = v_sol.id;

  update public.issues
  set
    status = 'resolved'::public.issue_status,
    resolved_at = coalesce(resolved_at, now()),
    resolved_by = v_sol.solver_id,
    resolved_by_type = coalesce(v_solver_type, 'citizen'),
    resolved_by_name = coalesce(v_solver_name, 'Civic Volunteer'),
    resolution_note = coalesce(nullif(trim(coalesce(p_review_note, '')), ''), v_sol.note),
    resolution_proof_path = p_public_proof_path,
    resolution_proof_url = p_public_proof_url,
    status_note = coalesce(nullif(trim(coalesce(p_review_note, '')), ''), v_sol.note, 'Verified resolved with community photo proof.')
  where id = v_sol.issue_id
  returning * into v_updated;

  -- Reject any other pending solutions on the same issue
  update public.issue_solutions
  set
    status = 'rejected',
    reviewed_by = (select auth.uid()),
    reviewed_at = now(),
    review_note = 'Another solution was approved for this issue.'
  where issue_id = v_sol.issue_id
    and id <> v_sol.id
    and status = 'pending';

  return v_updated;
end;
$$;

revoke all on function public.approve_issue_solution(uuid, text, text, text) from public, anon;
grant execute on function public.approve_issue_solution(uuid, text, text, text) to authenticated;

-- ============================================================================
-- 9. MASTER ADMIN USER MANAGEMENT RPCs
-- ============================================================================
create or replace function public.admin_list_users()
returns table (
  id uuid,
  email text,
  full_name text,
  phone text,
  organization text,
  city text,
  bio text,
  avatar_url text,
  role public.user_role,
  show_on_leaderboard boolean,
  reports_approved bigint,
  issues_resolved bigint,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_master_admin() then
    raise exception 'Master admin access required.'
      using errcode = '42501';
  end if;

  return query
  with stats as (
    select
      cl.user_id,
      sum(case when cl.contribution_type = 'report_approved' then 1 else 0 end)::bigint as reports_approved,
      sum(case when cl.contribution_type = 'issue_resolved' then 1 else 0 end)::bigint as issues_resolved
    from public.contribution_ledger cl
    group by cl.user_id
  )
  select
    p.id,
    u.email::text,
    p.full_name,
    p.phone,
    p.organization,
    p.city,
    p.bio,
    p.avatar_url,
    p.role,
    p.show_on_leaderboard,
    coalesce(s.reports_approved, 0)::bigint,
    coalesce(s.issues_resolved, 0)::bigint,
    p.created_at
  from public.profiles p
  join auth.users u on u.id = p.id
  left join stats s on s.user_id = p.id
  order by
    case p.role
      when 'master_admin'::public.user_role then 1
      when 'govt_official'::public.user_role then 2
      when 'ngo'::public.user_role then 3
      when 'tester'::public.user_role then 4
      else 5
    end,
    p.created_at asc;
end;
$$;

create or replace function public.admin_set_user_role(
  target_user_id uuid,
  new_role public.user_role
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated public.profiles;
begin
  if not private.is_master_admin() then
    raise exception 'Master admin access required.'
      using errcode = '42501';
  end if;

  if target_user_id = (select auth.uid()) and new_role <> 'master_admin'::public.user_role then
    raise exception 'Master admin cannot demote themselves.'
      using errcode = '42501';
  end if;

  update public.profiles
  set role = new_role
  where id = target_user_id
  returning * into v_updated;

  if not found then
    raise exception 'User profile not found.'
      using errcode = 'P0002';
  end if;

  return v_updated;
end;
$$;

revoke all on function public.admin_list_users() from public, anon;
revoke all on function public.admin_set_user_role(uuid, public.user_role) from public, anon;
grant execute on function public.admin_list_users() to authenticated;
grant execute on function public.admin_set_user_role(uuid, public.user_role) to authenticated;

-- ============================================================================
-- 10. STORAGE BUCKETS & POLICIES (issue-images, pending-images, solution-images, avatars)
-- ============================================================================
-- Allow all staff roles to publish approved pending/solution images to issue-images
drop policy if exists "Admins can upload approved issue images" on storage.objects;
create policy "Staff can upload approved issue images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'issue-images'
    and (storage.foldername(name))[1] = 'issues'
    and private.is_staff()
  );

-- Only Master Admin may permanently delete public issue images
drop policy if exists "Admins can delete issue images" on storage.objects;
create policy "Master admin can delete issue images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'issue-images'
    and private.is_master_admin()
  );

-- Allow all staff to review & clean up pending AI-quarantined issue images
drop policy if exists "Admins can view pending issue images" on storage.objects;
create policy "Staff can view pending issue images"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'pending-images'
    and private.is_staff()
  );

drop policy if exists "Admins can delete pending issue images" on storage.objects;
create policy "Staff can delete pending issue images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'pending-images'
    and private.is_staff()
  );

-- Private bucket for unverified community solution "after" photos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'solution-images',
  'solution-images',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Staff can view solution images" on storage.objects;
create policy "Staff can view solution images"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'solution-images'
    and private.is_staff()
  );

drop policy if exists "Staff can delete solution images" on storage.objects;
create policy "Staff can delete solution images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'solution-images'
    and private.is_staff()
  );

-- Public-read avatars bucket (2 MB max, user-scoped folder <auth.uid()>/...)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can view own avatar object" on storage.objects;
create policy "Users can view own avatar object"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can upload own avatar" on storage.objects;
create policy "Users can upload own avatar"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can update own avatar" on storage.objects;
create policy "Users can update own avatar"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can delete own avatar" on storage.objects;
create policy "Users can delete own avatar"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
