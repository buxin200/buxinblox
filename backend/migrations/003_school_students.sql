-- Let school pages read their own students, and give each student the details for an ID card.
-- Safe to run more than once.

GRANT EXECUTE ON FUNCTION app_uid() TO authenticated;
GRANT EXECUTE ON FUNCTION app_user() TO authenticated;
GRANT EXECUTE ON FUNCTION app_role() TO authenticated;
GRANT EXECUTE ON FUNCTION app_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION is_platform_admin() TO authenticated;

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
      'email', school.email, 'disabled', FALSE,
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
    'email', u.email, 'plan', coalesce(u.plan, CASE WHEN paid_until_active(u.paid_until) THEN 'individual' END),
    'paidUntil', u.paid_until, 'disabled', u.disabled,
    'remind', u.paid_until IS NOT NULL AND u.paid_until > NOW() AND u.paid_until < NOW() + INTERVAL '5 days'
  );
END;
$$;

CREATE OR REPLACE FUNCTION school_list_students() RETURNS JSON
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE admin users;
BEGIN
  SELECT * INTO admin FROM users WHERE auth_user_id = auth.user_id() AND role = 'school_admin' AND disabled = FALSE;
  IF admin.id IS NULL THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  RETURN coalesce((
    SELECT json_agg(json_build_object(
      'id', s.id,
      'display_name', s.display_name,
      'student_code', s.student_code,
      'disabled', s.disabled
    ) ORDER BY s.display_name, s.created_at)
    FROM users s
    WHERE s.school_id = admin.school_id AND s.role = 'student'
  ), '[]'::json);
END;
$$;

REVOKE ALL ON FUNCTION school_list_students() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION school_list_students() TO authenticated;

INSERT INTO schema_migrations (id) VALUES ('003_school_students') ON CONFLICT (id) DO NOTHING;
