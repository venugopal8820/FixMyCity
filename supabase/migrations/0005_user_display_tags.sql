-- FixMyCity: Master Admin-Controlled Display Tags (GOVT, NGO, TESTER, ADMIN, custom label)
-- Safe, idempotent migration.

-- ============================================================================
-- 1. ADD display_tag COLUMN TO public.profiles (NOT EDITABLE BY REGULAR USERS)
-- ============================================================================
alter table public.profiles
  add column if not exists display_tag text;

alter table public.profiles drop constraint if exists profiles_display_tag_check;
alter table public.profiles
  add constraint profiles_display_tag_check
  check (display_tag is null or char_length(trim(display_tag)) between 1 and 24);

-- Ensure column-level privileges remain strictly locked (display_tag excluded!)
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone, organization, city, bio, avatar_url, show_on_leaderboard)
  on table public.profiles to authenticated;

-- Backfill sensible default tag for existing staff/admin accounts if unset
update public.profiles
set display_tag = case role
  when 'master_admin'::public.user_role then 'ADMIN'
  when 'govt_official'::public.user_role then 'GOVT'
  when 'ngo'::public.user_role then 'NGO'
  when 'tester'::public.user_role then 'TESTER'
  else null
end
where display_tag is null
  and role <> 'citizen'::public.user_role;

-- ============================================================================
-- 2. UPDATE admin_list_users() TO INCLUDE display_tag
-- ============================================================================
drop function if exists public.admin_list_users();

create function public.admin_list_users()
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
  display_tag text,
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
    p.display_tag,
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

revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

-- ============================================================================
-- 3. UPDATE admin_set_user_role() TO RESET DEFAULT TAG & ADD admin_set_user_tag()
-- ============================================================================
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
  v_default_tag text;
begin
  if not private.is_master_admin() then
    raise exception 'Master admin access required.'
      using errcode = '42501';
  end if;

  if target_user_id = (select auth.uid()) and new_role <> 'master_admin'::public.user_role then
    raise exception 'Master admin cannot demote themselves.'
      using errcode = '42501';
  end if;

  v_default_tag := case new_role
    when 'master_admin'::public.user_role then 'ADMIN'
    when 'govt_official'::public.user_role then 'GOVT'
    when 'ngo'::public.user_role then 'NGO'
    when 'tester'::public.user_role then 'TESTER'
    else null
  end;

  update public.profiles
  set
    role = new_role,
    display_tag = v_default_tag
  where id = target_user_id
  returning * into v_updated;

  if not found then
    raise exception 'User profile not found.'
      using errcode = 'P0002';
  end if;

  return v_updated;
end;
$$;

create or replace function public.admin_set_user_tag(
  target_user_id uuid,
  new_tag text
)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text;
  v_updated public.profiles;
begin
  if not private.is_master_admin() then
    raise exception 'Master admin access required.'
      using errcode = '42501';
  end if;

  v_clean := nullif(trim(coalesce(new_tag, '')), '');
  if v_clean is not null and char_length(v_clean) > 24 then
    raise exception 'Display tag must be 24 characters or fewer.'
      using errcode = '22023';
  end if;

  update public.profiles
  set display_tag = v_clean
  where id = target_user_id
  returning * into v_updated;

  if not found then
    raise exception 'User profile not found.'
      using errcode = 'P0002';
  end if;

  return v_updated;
end;
$$;

revoke all on function public.admin_set_user_role(uuid, public.user_role) from public, anon;
revoke all on function public.admin_set_user_tag(uuid, text) from public, anon;
grant execute on function public.admin_set_user_role(uuid, public.user_role) to authenticated;
grant execute on function public.admin_set_user_tag(uuid, text) to authenticated;
