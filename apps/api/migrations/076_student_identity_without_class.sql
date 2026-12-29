-- 2026-12-29 (user, on new accounts of the student list without MSSV, cohort and intake: "sao không lấy được các thông tin
-- cơ bản đi khác ngành nhưng thông tin cơ bản phải lấy được chứ"). The major was not the cause: Microsoft names the
-- students of a new intake "2673201049999 - Họ Tên", with no class yet, and 005, 044, 045 and 074 read a name only when it
-- ends with a class. Such a name, and one whose class cannot be read, now gives what its MSSV says: the code, the name,
-- the intake (digits 1–2: 26 → 2026), the cohort (26 + 6 → K32, as 21…25 → K27…K31 and 207CT… → K26) and, through 052's
-- trigger, the major (digits 3–9). The class stays empty until the display name has one.
--
-- Only a code of the Faculty's three forms with an undergraduate programme (its third digit is 7: 2374802010078,
-- 237480201IS999, 207CT12345) and an intake that has begun is read this way, so no other number at the head of a name
-- becomes an MSSV. The names 005–074 read give the same fields as before. The fill rules stay: only missing fields are
-- filled, a student code another identity owns is never reassigned. Two refinements for profiles without a class: the
-- first class a display name brings also sets the cohort and the intake (a student who moved to a later cohort keeps the
-- old MSSV), and a sign-in that brings nothing new no longer rewrites the row.
CREATE OR REPLACE FUNCTION public.edupath_fill_student_identity(target_user_id UUID, raw_name TEXT)
RETURNS VOID LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
  parts TEXT[];
  tail TEXT[];
  parsed_code TEXT;
  parsed_name TEXT;
  parsed_class TEXT;
  cohort INTEGER;
BEGIN
  -- K27 on: "2374802010078 - Họ Tên - 71K29CNTT08", the MSSV also of nine digits, two letters and three digits.
  parts := regexp_match(raw_name,
    '^[[:space:]]*([0-9]{8,32}|[0-9]{9}[A-Za-z]{2}[0-9]{3})[[:space:]]+[-–—][[:space:]]+(.+)[[:space:]]+[-–—][[:space:]]+[0-9]*[Kk]([0-9]{2})(([A-Za-z]+)[0-9]+)[[:space:]]*$');
  IF parts IS NULL THEN
    -- K26: "207CT12345 - Họ Tên - K26T-IT11" → cohort K26, class IT11.
    parts := regexp_match(raw_name,
      '^[[:space:]]*([0-9]{3}[A-Za-z]{2}[0-9]{5})[[:space:]]+[-–—][[:space:]]+(.+)[[:space:]]+[-–—][[:space:]]+[Kk]([0-9]{2})[A-Za-z]{1,3}-([A-Za-z]{1,4}[0-9]{1,3})[[:space:]]*$');
  END IF;
  IF parts IS NOT NULL THEN
    parsed_name := btrim(parts[2]);
    cohort := parts[3]::INTEGER;
    parsed_class := upper(parts[4]);
  ELSE
    -- No class yet: "2673201049999 - Họ Tên"; or one that cannot be read: "2673201049999 - Họ Tên - 71K32-ABC".
    parts := regexp_match(raw_name,
      '^[[:space:]]*([0-9]{2}7(?:[0-9]{9,11}|[0-9]{6}[A-Za-z]{2}[0-9]{3}|[A-Za-z]{2}[0-9]{5}))[[:space:]]+[-–—][[:space:]]+(.+)$');
    IF parts IS NULL THEN
      RETURN;
    END IF;
    -- What follows the last hyphen is that class, never a part of the name; its cohort counts when it is written.
    tail := regexp_match(parts[2], '^(.+)[[:space:]]+[-–—][[:space:]]+(.+)$');
    parsed_name := btrim(COALESCE(tail[1], parts[2]), ' -–—');
    cohort := COALESCE(substring(tail[2] FROM '^[0-9]*[Kk]([0-9]{2})'), (left(parts[1], 2)::INTEGER + 6)::TEXT)::INTEGER;
    -- A class where the name should be, or an intake that has not begun: not a student's name.
    IF parsed_name ~ '^[0-9]*[Kk][0-9]{2}' OR cohort + 1994 > extract(YEAR FROM CURRENT_DATE) THEN
      RETURN;
    END IF;
  END IF;
  IF parsed_name = '' OR cohort < 20 THEN
    RETURN;
  END IF;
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
  VALUES (target_user_id, parsed_code, parsed_name, 'K' || cohort, parsed_class, cohort + 1994)
  ON CONFLICT (user_id) DO UPDATE SET
    student_code = COALESCE(profile.student_code, EXCLUDED.student_code),
    full_name = COALESCE(profile.full_name, EXCLUDED.full_name),
    cohort_code = CASE WHEN profile.class_name IS NULL AND EXCLUDED.class_name IS NOT NULL THEN EXCLUDED.cohort_code
      ELSE COALESCE(profile.cohort_code, EXCLUDED.cohort_code) END,
    cohort_year = CASE WHEN profile.class_name IS NULL AND EXCLUDED.class_name IS NOT NULL THEN EXCLUDED.cohort_year
      ELSE COALESCE(profile.cohort_year, EXCLUDED.cohort_year) END,
    class_name = COALESCE(profile.class_name, EXCLUDED.class_name),
    updated_at = CURRENT_TIMESTAMP
  WHERE (profile.student_code IS NULL AND EXCLUDED.student_code IS NOT NULL)
     OR profile.full_name IS NULL OR profile.cohort_code IS NULL OR profile.cohort_year IS NULL
     OR (profile.class_name IS NULL AND EXCLUDED.class_name IS NOT NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.edupath_fill_student_identity(UUID, TEXT) FROM PUBLIC;
DO $$
DECLARE api_role TEXT;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION public.edupath_fill_student_identity(UUID, TEXT) FROM %I', api_role);
    END IF;
  END LOOP;
END;
$$;

-- Students who signed in before with such a name get their profile fields now (only missing ones, as in 005, 044, 074).
DO $$
DECLARE account RECORD;
BEGIN
  FOR account IN SELECT u.id, u.display_name FROM public.users u LEFT JOIN public.student_profiles p ON p.user_id = u.id
                 WHERE p.user_id IS NULL OR p.student_code IS NULL OR p.full_name IS NULL OR p.cohort_code IS NULL
                   OR p.class_name IS NULL OR p.cohort_year IS NULL
                 ORDER BY u.created_at, u.id LOOP
    PERFORM public.edupath_fill_student_identity(account.id, account.display_name);
  END LOOP;
END;
$$;
