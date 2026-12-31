-- Optional sample data for local development / testing the FixMyCity feed.
-- Run after 0001_initial_schema.sql in the Supabase SQL Editor.

insert into public.issues (
  title,
  description,
  category,
  status,
  latitude,
  longitude,
  address,
  landmark,
  status_note,
  resolved_at
)
values
  (
    'Large pothole near MG Road junction',
    'Deep pothole on the left lane causing two-wheelers to swerve during rush hour.',
    'pothole',
    'open',
    12.9756,
    77.6066,
    'MG Road, Bengaluru, Karnataka',
    'Near Trinity Metro exit',
    null,
    null
  ),
  (
    'Overflowing garbage bin outside park gate',
    'Waste bin has not been cleared for three days and trash is spilling onto the footpath.',
    'garbage',
    'in_progress',
    12.9352,
    77.6245,
    '80 Feet Road, Koramangala, Bengaluru',
    'Opposite indoor stadium gate',
    'Sanitation vehicle assigned for pickup.',
    null
  ),
  (
    'Broken streetlight on residential lane',
    'Two consecutive poles are completely dark after 7 PM, making the stretch unsafe for pedestrians.',
    'streetlight',
    'resolved',
    12.9698,
    77.7499,
    'Main Road, Whitefield, Bengaluru',
    'Next to community library',
    'LED fixtures replaced and tested.',
    now() - interval '1 day'
  );
