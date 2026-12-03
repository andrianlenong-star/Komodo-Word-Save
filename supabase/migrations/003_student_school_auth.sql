-- Additive migration for simplified email-less & passwordless Student Login/Registration
-- Preserves existing teacher/admin email accounts and links all student scores/progress safely.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS school_name TEXT,
  ADD COLUMN IF NOT EXISTS normalized_name TEXT,
  ADD COLUMN IF NOT EXISTS normalized_school TEXT;

-- Allow student profiles without personal email while keeping unique teacher/admin email constraints
ALTER TABLE public.profiles
  ALTER COLUMN email DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_student_identity
  ON public.profiles(role_id, grade_level, normalized_name, normalized_school);

-- Backfill existing student profiles safely
UPDATE public.profiles
SET
  school_name = COALESCE(NULLIF(trim(school_name), ''), 'SD Negeri Harapan Bangsa'),
  normalized_name = COALESCE(
    normalized_name,
    trim(regexp_replace(lower(full_name), '\s+', ' ', 'g'))
  ),
  normalized_school = COALESCE(
    normalized_school,
    trim(regexp_replace(lower(COALESCE(NULLIF(trim(school_name), ''), 'SD Negeri Harapan Bangsa')), '\s+', ' ', 'g'))
  )
WHERE role_id = 'student';
