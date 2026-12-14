-- -------------------------------------------------------------------
-- Step count on cardio segments.
-- -------------------------------------------------------------------
--
-- The device already records this: a segment captured with the step recorder
-- stores the steps Health Connect (or the pedometer) accounted for over that
-- segment's window. Until this column existed the value stayed local, because
-- the push payload is every column of the local row and naming a column
-- Postgres does not have fails the whole upsert.
--
-- Nullable on purpose, exactly as in SQLite: null means "this segment predates
-- step capture, or was entered by hand", which is a different fact from a
-- recorded zero. A recorded zero is a real reading and must stay distinguishable
-- from no reading at all.
--
-- `if not exists` keeps the migration idempotent, so applying it twice — once
-- through the dashboard SQL editor and once through `supabase db push` — is
-- harmless.

alter table public.cardio_segments
  add column if not exists steps integer check (steps >= 0);

comment on column public.cardio_segments.steps is
  'Steps attributed to this segment, from Health Connect or the on-device '
  'pedometer. Null means not recorded (hand-entered or pre-capture segment); '
  '0 is a real reading.';
