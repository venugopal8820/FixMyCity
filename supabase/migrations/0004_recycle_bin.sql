-- FixMyCity: Soft-Delete Recycle Bin & Undo RPCs
-- Safe, idempotent migration.

-- ============================================================================
-- 1. ADD SOFT-DELETE COLUMNS TO public.issues
-- ============================================================================
alter table public.issues
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by uuid references auth.users(id) on delete set null,
  add column if not exists deleted_by_name text,
  add column if not exists deleted_reason text;

alter table public.issues drop constraint if exists issues_deleted_reason_check;
alter table public.issues
  add constraint issues_deleted_reason_check
  check (deleted_reason is null or char_length(trim(deleted_reason)) <= 500);

create index if not exists idx_issues_deleted_at
  on public.issues (deleted_at)
  where deleted_at is not null;

-- ============================================================================
-- 2. HIDE BINNED ISSUES FROM PUBLIC & CITIZENS (STAFF / MASTER SEE BIN)
-- ============================================================================
drop policy if exists "Anyone can view approved civic issues" on public.issues;
create policy "Anyone can view approved civic issues"
  on public.issues
  for select
  to anon, authenticated
  using (
    (deleted_at is null and verification_status = 'approved')
    or (
      (select auth.uid()) is not null
      and (
        (deleted_at is null and reporter_id = (select auth.uid()))
        or private.is_staff()
      )
    )
  );

-- ============================================================================
-- 3. SOFT-DELETE & RESTORE RPCs (Master Admin, NGO, Govt Official)
-- ============================================================================
create or replace function public.move_issue_to_bin(
  p_issue_id uuid,
  p_reason text default null
)
returns public.issues
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_updated public.issues;
begin
  if not private.is_official_solver() then
    raise exception 'Only Master Admin, NGO, or Govt Officials can move issues to the Recycle Bin.'
      using errcode = '42501';
  end if;

  select coalesce(nullif(trim(full_name), ''), role::text)
    into v_name
  from public.profiles
  where id = (select auth.uid());

  perform set_config('fixmycity.internal_op', 'true', true);

  update public.issues
  set
    deleted_at = now(),
    deleted_by = (select auth.uid()),
    deleted_by_name = coalesce(v_name, 'Admin'),
    deleted_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = p_issue_id
    and deleted_at is null
  returning * into v_updated;

  if not found then
    raise exception 'Issue not found or already in the Recycle Bin.'
      using errcode = 'P0002';
  end if;

  return v_updated;
end;
$$;

create or replace function public.restore_issue_from_bin(
  p_issue_id uuid
)
returns public.issues
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_updated public.issues;
begin
  if not private.is_official_solver() then
    raise exception 'Only Master Admin, NGO, or Govt Officials can restore issues from the Recycle Bin.'
      using errcode = '42501';
  end if;

  perform set_config('fixmycity.internal_op', 'true', true);

  update public.issues
  set
    deleted_at = null,
    deleted_by = null,
    deleted_by_name = null,
    deleted_reason = null
  where id = p_issue_id
    and deleted_at is not null
  returning * into v_updated;

  if not found then
    raise exception 'Issue not found in the Recycle Bin.'
      using errcode = 'P0002';
  end if;

  return v_updated;
end;
$$;

revoke all on function public.move_issue_to_bin(uuid, text) from public, anon;
revoke all on function public.restore_issue_from_bin(uuid) from public, anon;
grant execute on function public.move_issue_to_bin(uuid, text) to authenticated;
grant execute on function public.restore_issue_from_bin(uuid) to authenticated;
