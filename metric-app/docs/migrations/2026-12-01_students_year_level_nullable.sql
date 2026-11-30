-- Allow students to have no year level (for graduate board-exam candidates).
ALTER TABLE public.students
  ALTER COLUMN year_level DROP NOT NULL;

-- Rollback: this fails if any students.year_level values are NULL.
-- ALTER TABLE public.students
--   ALTER COLUMN year_level SET NOT NULL;
