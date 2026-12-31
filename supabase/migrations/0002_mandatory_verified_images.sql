-- FixMyCity: Mandatory Image Uploads + Gemini AI Verification & Admin Quarantine
-- Safe to re-run (idempotent).

-- ============================================================================
-- 1. ADD VERIFICATION METADATA COLUMNS TO public.issues
-- ============================================================================
alter table public.issues
  add column if not exists verification_status text not null default 'approved',
  add column if not exists ai_confidence real,
  add column if not exists ai_reason text,
  add column if not exists image_sha256 text,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null,
  add column if not exists reviewed_at timestamptz;

-- Ensure constraints exist with expected definitions
alter table public.issues drop constraint if exists issues_verification_status_check;
alter table public.issues
  add constraint issues_verification_status_check
  check (verification_status in ('approved', 'pending_review', 'rejected'));

alter table public.issues drop constraint if exists issues_ai_confidence_check;
alter table public.issues
  add constraint issues_ai_confidence_check
  check (ai_confidence is null or (ai_confidence >= 0 and ai_confidence <= 1));

alter table public.issues drop constraint if exists issues_ai_reason_check;
alter table public.issues
  add constraint issues_ai_reason_check
  check (ai_reason is null or char_length(trim(ai_reason)) <= 500);

alter table public.issues drop constraint if exists issues_image_sha256_check;
alter table public.issues
  add constraint issues_image_sha256_check
  check (image_sha256 is null or image_sha256 ~ '^[0-9a-f]{64}$');

-- Allow image_path to point to either public `issues/...` or private `pending/...`
alter table public.issues drop constraint if exists issues_image_path_check;
alter table public.issues
  add constraint issues_image_path_check
  check (image_path is null or image_path like 'issues/%' or image_path like 'pending/%');

-- ============================================================================
-- 2. ENFORCE MANDATORY IMAGE ON ALL NEW INSERTS (WITHOUT BREAKING LEGACY ROWS)
-- ============================================================================
create or replace function private.enforce_issue_image_required()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.image_path is null then
    raise exception 'An image is required to submit a civic issue report.'
      using errcode = '23514';
  end if;

  if new.verification_status = 'approved' then
    if new.image_url is null or new.image_path not like 'issues/%' then
      raise exception 'Approved issues must have a public image stored under issues/.'
        using errcode = '23514';
    end if;
  elsif new.verification_status = 'pending_review' then
    if new.image_path not like 'pending/%' then
      raise exception 'Pending review issues must store their image in the private pending/ folder.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_issues_require_image on public.issues;
create trigger trg_issues_require_image
  before insert on public.issues
  for each row execute function private.enforce_issue_image_required();

-- Indexes for verification filtering and duplicate image checks
create index if not exists idx_issues_verification_status
  on public.issues (verification_status);

create index if not exists idx_issues_image_sha256
  on public.issues (image_sha256)
  where image_sha256 is not null;

-- ============================================================================
-- 3. LOCK DOWN DIRECT CLIENT INSERTS & UPDATE SELECT RLS FOR QUARANTINE
-- ============================================================================
-- All new reports must go through the `submit-issue` Edge Function (service_role)
-- so every image is scanned by Gemini before entering the database.
revoke insert on table public.issues from anon, authenticated;

drop policy if exists "Anonymous and logged-in users can report issues" on public.issues;

drop policy if exists "Anyone can view civic issues" on public.issues;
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
        or private.is_admin()
      )
    )
  );

-- ============================================================================
-- 4. STORAGE BUCKETS: LOCK DOWN issue-images & CREATE PRIVATE pending-images
-- ============================================================================
-- Block direct anonymous/citizen uploads to the public bucket; only Edge Function
-- (service_role) or admins promoting approved pending issues may upload here.
drop policy if exists "Anyone can upload issue images to issues folder" on storage.objects;
drop policy if exists "Admins can upload approved issue images" on storage.objects;
create policy "Admins can upload approved issue images"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'issue-images'
    and (storage.foldername(name))[1] = 'issues'
    and private.is_admin()
  );

-- Private bucket for borderline/uncertain images awaiting admin review
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pending-images',
  'pending-images',
  false,
  5242880, -- 5 MB max
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins can view pending issue images" on storage.objects;
create policy "Admins can view pending issue images"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'pending-images'
    and private.is_admin()
  );

drop policy if exists "Admins can delete pending issue images" on storage.objects;
create policy "Admins can delete pending issue images"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'pending-images'
    and private.is_admin()
  );
