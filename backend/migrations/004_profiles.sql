-- Individual profile fields, and a reset that changes only one student ID.

ALTER TABLE users ADD COLUMN IF NOT EXISTS country TEXT;

CREATE OR REPLACE FUNCTION register_individual(display_name TEXT DEFAULT NULL, country TEXT DEFAULT NULL) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  uid TEXT := auth.user_id();
  auth_email TEXT;
  existing users;
  person_name TEXT;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  SELECT * INTO existing FROM users WHERE auth_user_id = uid;
  IF existing.id IS NOT NULL THEN RETURN account_json(existing); END IF;
  SELECT u.email INTO auth_email FROM neon_auth."user" u WHERE u.id::text = uid;
  IF auth_email IS NULL THEN RAISE EXCEPTION 'The sign-in email was not found.'; END IF;
  SELECT * INTO existing FROM users WHERE lower(users.email) = lower(auth_email);
  IF existing.id IS NOT NULL THEN
    RAISE EXCEPTION 'This email needs the one-time move code from the site owner.';
  END IF;
  person_name := left(trim(coalesce(display_name, '')), 80);
  IF person_name = '' THEN person_name := lower(auth_email); END IF;
  INSERT INTO users (id, role, email, auth_user_id, display_name, country)
  VALUES ('u' || encode(gen_random_bytes(8), 'hex'), 'individual', lower(auth_email), uid, person_name, left(trim(coalesce(country, '')), 60));
  SELECT * INTO existing FROM users WHERE auth_user_id = uid;
  RETURN account_json(existing);
END;
$$;

CREATE OR REPLACE FUNCTION account_json(u users) RETURNS JSON
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  school schools;
  used INT;
BEGIN
  IF u.role = 'platform_admin' THEN
    RETURN json_build_object('role', 'platform_admin', 'paid', TRUE, 'name', coalesce(u.display_name, u.email, 'Admin'), 'email', u.email, 'disabled', FALSE);
  END IF;
  IF u.role = 'school_admin' THEN
    SELECT * INTO school FROM schools WHERE id = u.school_id;
    IF school.id IS NULL OR school.disabled THEN
      RETURN NULL;
    END IF;
    SELECT COUNT(*) INTO used FROM users WHERE school_id = school.id AND role = 'student';
    RETURN json_build_object(
      'role', 'school_admin', 'paid', paid_until_active(school.paid_until), 'name', school.name,
      'schoolId', school.id, 'schoolCode', school.school_code, 'plan', school.plan,
      'seatLimit', school.seat_limit, 'seatsUsed', used, 'paidUntil', school.paid_until,
      'email', school.email, 'country', school.country, 'disabled', FALSE,
      'remind', school.paid_until IS NOT NULL AND school.paid_until > NOW() AND school.paid_until < NOW() + INTERVAL '5 days'
    );
  END IF;
  IF u.role = 'student' THEN
    SELECT * INTO school FROM schools WHERE id = u.school_id;
    IF school.id IS NULL OR school.disabled OR u.disabled THEN
      RETURN NULL;
    END IF;
    RETURN json_build_object(
      'role', 'student', 'paid', paid_until_active(school.paid_until), 'name', u.display_name,
      'schoolId', school.id, 'schoolName', school.name, 'schoolCode', school.school_code,
      'studentCode', u.student_code, 'paidUntil', school.paid_until, 'disabled', FALSE,
      'remind', school.paid_until IS NOT NULL AND school.paid_until > NOW() AND school.paid_until < NOW() + INTERVAL '5 days'
    );
  END IF;
  RETURN json_build_object(
    'role', 'individual', 'paid', paid_until_active(u.paid_until), 'name', coalesce(u.display_name, u.email),
    'email', u.email, 'country', u.country, 'plan', coalesce(u.plan, CASE WHEN paid_until_active(u.paid_until) THEN 'individual' END),
    'paidUntil', u.paid_until, 'disabled', u.disabled,
    'remind', u.paid_until IS NOT NULL AND u.paid_until > NOW() AND u.paid_until < NOW() + INTERVAL '5 days'
  );
END;
$$;

CREATE OR REPLACE FUNCTION school_reset_student_id(student_id TEXT) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  admin users;
  student users;
  code TEXT;
BEGIN
  SELECT * INTO admin FROM users WHERE auth_user_id = auth.user_id() AND role = 'school_admin' AND disabled = FALSE;
  IF admin.id IS NULL THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  SELECT * INTO student FROM users WHERE id = school_reset_student_id.student_id AND role = 'student' AND school_id = admin.school_id;
  IF student.id IS NULL THEN RAISE EXCEPTION 'Student not found.'; END IF;
  LOOP
    code := new_code(12);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE school_id = admin.school_id AND users.student_code = code);
  END LOOP;
  UPDATE users SET student_code = code WHERE id = student.id;
  UPDATE student_sessions SET revoked = TRUE WHERE student_sessions.student_id = student.id;
  RETURN json_build_object('id', student.id, 'display_name', student.display_name, 'student_code', code, 'disabled', student.disabled);
END;
$$;

CREATE OR REPLACE FUNCTION register_individual() RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  RETURN register_individual(NULL, NULL);
END;
$$;

REVOKE ALL ON FUNCTION register_individual() FROM PUBLIC;
REVOKE ALL ON FUNCTION register_individual(TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION school_reset_student_id(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION register_individual() TO authenticated;
GRANT EXECUTE ON FUNCTION register_individual(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION school_reset_student_id(TEXT) TO authenticated;

INSERT INTO schema_migrations (id) VALUES ('004_profiles') ON CONFLICT (id) DO NOTHING;
