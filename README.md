# FixMyCity — Supabase Backend

Minimal, secure Supabase backend for reporting civic issues (potholes, garbage, broken streetlights, etc.) with image uploads, location data, anonymous or logged-in reporting, and admin status management (`open` → `in_progress` → `resolved`).

## Structure

```text
FixMyCity/
├── supabase/
│   ├── migrations/
│   │   └── 0001_initial_schema.sql   # Enums, tables, triggers, RLS, Storage bucket & policies
│   └── seed.sql                      # Optional 3 sample issues for testing
├── src/
│   └── lib/
│       ├── database.types.ts         # TypeScript types matching the SQL schema
│       ├── supabase.ts               # Typed Supabase client factory
│       └── issues.ts                 # Upload, report, list, filter, & admin helpers
├── .env.example
├── package.json
└── tsconfig.json
```

## Setup (Supabase Dashboard)

1. Create a project at https://supabase.com/dashboard.
2. Open **SQL Editor** → **New query**, paste [0001_initial_schema.sql](supabase/migrations/0001_initial_schema.sql), and run it.
   - Creates `issue_category` and `issue_status` enums.
   - Creates `public.profiles` (with automatic citizen profile creation on signup) and `public.issues`.
   - Enables Row Level Security (RLS) on both tables.
   - Creates the public `issue-images` Storage bucket (5 MB limit, `image/jpeg`, `image/png`, `image/webp`) with upload/read/admin-delete policies.
3. *(Optional)* Run [seed.sql](supabase/seed.sql) in the SQL Editor to add 3 sample issues.
4. Go to **Project Settings** → **API Keys** and copy your **Project URL** and **Publishable key** (`sb_publishable_...`).
5. Copy `.env.example` to `.env` (or `.env.local` in Next.js) and paste those values.

> **Live project status:** Already deployed to **civic issue reporting and tracking** (`ufljpncpqdwkjlmispwc`, `eu-west-3`). Local `.env` is pre-configured and gitignored.

## Promote Your First Admin

All new users start as `citizen` and cannot change their own role. To grant admin access after a user signs up:

```sql
update public.profiles
set role = 'admin'
where id = (
  select id from auth.users where email = 'admin@example.com'
);
```

## Quick Usage Example

```ts
import { createFixMyCityClient } from './src/lib/supabase';
import {
  createIssue,
  listIssues,
  updateIssueStatus,
} from './src/lib/issues';

// Pass your frontend env vars (e.g. import.meta.env.VITE_SUPABASE_URL or process.env.NEXT_PUBLIC_SUPABASE_URL)
const supabase = createFixMyCityClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// 1. Report an issue (works for both anonymous and logged-in users)
const issue = await createIssue(supabase, {
  title: 'Deep pothole near bus stop',
  description: 'About 2 feet wide on the left lane.',
  category: 'pothole',
  latitude: 12.9756,
  longitude: 77.6066,
  address: 'MG Road, Bengaluru',
  landmark: 'Opposite Metro Pillar 42',
  image: selectedFile, // File from <input type="file" accept="image/jpeg,image/png,image/webp" />
});

// 2. Public feed (filter by status, category, search text, or map bounds)
const { data: openPotholes, count } = await listIssues(supabase, {
  status: 'open',
  category: 'pothole',
  limit: 20,
});

// 3. Admin status update (RLS blocks non-admins automatically)
await updateIssueStatus(
  supabase,
  issue.id,
  'in_progress',
  'Assigned to road maintenance crew.'
);
```

## Security Notes

- **No PII on `public.issues`**: Because anyone can read the public feed, email/phone fields are intentionally omitted from `issues`. If you later want reporters to receive updates without logging in, store contact details in a separate admin-only table.
- **Role protection**: Column-level privileges restrict `authenticated` updates on `public.profiles` strictly to `full_name`; `role`, `id`, and `created_at` cannot be changed by clients. Admin checks live in `private.is_admin()` (outside the exposed `public` schema).
- **Upload safety**: Storage uploads are restricted to the `issues/` prefix, 5 MB max, and JPEG/PNG/WebP MIME types, with no public overwrite, delete, or bucket-listing policies.
- **Anonymous insert guard**: The `INSERT` policy forces `status = 'open'`, `status_note IS NULL`, `resolved_at IS NULL`, and prevents spoofing another user's `reporter_id`.
- **Before public launch**: Enable CAPTCHA (Cloudflare Turnstile / hCaptcha) in **Supabase Auth → Protection** or front anonymous submissions with an Edge Function for rate limiting to prevent spam.
