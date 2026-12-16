-- 2026-12-16 (user, on two students of a class list whose MSSV has 14 characters, nine digits, two letters and three
-- digits: "Có nó cũng là một sinh viên và mã đó có tồn tại á"). Such an MSSV (international students, "…IS…") is now read
-- like the 13-digit one: from the Microsoft display name "MSSV - Họ Tên - 71K27CNTT01" (005, 044–045), its digits 3–9
-- are the programme code of the major (052), as in 2374802010145 → 7480201, and a class list may hold it (065). It is
-- stored in upper case, as the K26 codes (207CT12345) are.
CREATE OR REPLACE FUNCTION public.edupath_fill_student_identity(target_user_id UUID, raw_name TEXT)
RETURNS VOID LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  parts TEXT[];
  parsed_code TEXT;
  intake SMALLINT;
BEGIN
  -- K27 on: "2374802010078 - Họ Tên - 71K29CNTT08", the MSSV also of nine digits, two letters and three digits.
  parts := regexp_match(raw_name,
    '^[[:space:]]*([0-9]{8,32}|[0-9]{9}[A-Za-z]{2}[0-9]{3})[[:space:]]+[-–—][[:space:]]+(.+)[[:space:]]+[-–—][[:space:]]+[0-9]*[Kk]([0-9]{2})(([A-Za-z]+)[0-9]+)[[:space:]]*$');
  IF parts IS NULL THEN
    -- K26: "207CT12345 - Họ Tên - K26T-IT11" → cohort K26, class IT11.
    parts := regexp_match(raw_name,
      '^[[:space:]]*([0-9]{3}[A-Za-z]{2}[0-9]{5})[[:space:]]+[-–—][[:space:]]+(.+)[[:space:]]+[-–—][[:space:]]+[Kk]([0-9]{2})[A-Za-z]{1,3}-([A-Za-z]{1,4}[0-9]{1,3})[[:space:]]*$');
  END IF;
  IF parts IS NULL OR btrim(parts[2]) = '' OR parts[3]::INTEGER < 20 THEN
    RETURN;
  END IF;
  intake := parts[3]::INTEGER + 1994;
  -- The student code is globally unique. Keep other parsed fields even if
  -- another Microsoft identity already owns this code; never merge identities.
  PERFORM pg_advisory_xact_lock(hashtext('edupath:student-identity'));
  parsed_code := upper(parts[1]);
  IF EXISTS (SELECT 1 FROM public.student_profiles
             WHERE student_code = parsed_code AND user_id <> target_user_id) THEN
    parsed_code := NULL;
  END IF;

  INSERT INTO public.student_profiles AS profile
    (user_id, student_code, full_name, cohort_code, class_name, cohort_year)
  VALUES (target_user_id, parsed_code, btrim(parts[2]), 'K' || parts[3], upper(parts[4]), intake)
  ON CONFLICT (user_id) DO UPDATE SET
    student_code = COALESCE(profile.student_code, EXCLUDED.student_code),
    full_name = COALESCE(profile.full_name, EXCLUDED.full_name),
    cohort_code = COALESCE(profile.cohort_code, EXCLUDED.cohort_code),
    class_name = COALESCE(profile.class_name, EXCLUDED.class_name),
    cohort_year = COALESCE(profile.cohort_year, EXCLUDED.cohort_year),
    updated_at = CURRENT_TIMESTAMP
  WHERE profile.student_code IS NULL OR profile.full_name IS NULL
     OR profile.cohort_code IS NULL OR profile.class_name IS NULL OR profile.cohort_year IS NULL;
END;
$$;

-- The major: digits 3–9 of a 12–14-digit MSSV or of a nine-digit, two-letter, three-digit one; K26 "207CT…" is CNTT.
CREATE OR REPLACE FUNCTION public.edupath_major_of(code TEXT)
RETURNS CHAR(7) LANGUAGE sql IMMUTABLE SET search_path = pg_catalog AS $$
  SELECT CASE
    WHEN btrim(code) ~ '^[0-9]{12,14}$' THEN substr(btrim(code), 3, 7)
    WHEN upper(btrim(code)) ~ '^[0-9]{9}[A-Z]{2}[0-9]{3}$' THEN substr(btrim(code), 3, 7)
    WHEN upper(btrim(code)) ~ '^[0-9]{3}CT[0-9]{5}$' THEN '7480201'
  END
$$;

REVOKE ALL ON FUNCTION public.edupath_fill_student_identity(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.edupath_major_of(TEXT) FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.edupath_fill_student_identity(UUID, TEXT) FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON FUNCTION public.edupath_major_of(TEXT) FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;

-- A class list may hold such an MSSV (065 took only the 8–32-digit and the K26 forms).
ALTER TABLE public.ad_class_students DROP CONSTRAINT ad_class_students_student_code_check;
ALTER TABLE public.ad_class_students ADD CONSTRAINT ad_class_students_student_code_check
  CHECK (student_code ~ '^([0-9]{8,32}|[0-9]{3}[A-Z]{2}[0-9]{5}|[0-9]{9}[A-Z]{2}[0-9]{3})$');

-- Students with such an MSSV who signed in before get their profile fields now (only missing ones, as in 005 and 044),
-- and their major (052's trigger fills it when the profile is made or its MSSV set).
DO $$
DECLARE account RECORD;
BEGIN
  FOR account IN SELECT id, display_name FROM public.users
                 WHERE display_name ~ '^[[:space:]]*[0-9]{9}[A-Za-z]{2}[0-9]{3}[[:space:]]+[-–—]'
                 ORDER BY created_at, id LOOP
    PERFORM public.edupath_fill_student_identity(account.id, account.display_name);
  END LOOP;
END;
$$;
UPDATE public.student_profiles SET major_code = public.edupath_major_of(student_code)
WHERE major_code IS NULL AND upper(student_code) ~ '^[0-9]{9}[A-Z]{2}[0-9]{3}$';
