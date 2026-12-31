-- Neon Auth, Data API, RLS and student sessions.
-- Run this in the Neon SQL editor after 001_init.sql.
-- The browser never receives DATABASE_URL. Table owners (Render, SQL editor) bypass RLS.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

ALTER TABLE schools ADD COLUMN IF NOT EXISTS auth_user_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_user_id TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT;
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS schools_auth_user ON schools (auth_user_id) WHERE auth_user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_auth_user ON users (auth_user_id) WHERE auth_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS student_sessions (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS presence (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  school_id TEXT,
  user_id TEXT,
  guest_id TEXT,
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS progress (
  owner_key TEXT NOT NULL,
  item_key TEXT NOT NULL,
  body TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (owner_key, item_key)
);

CREATE TABLE IF NOT EXISTS paid_files (
  path TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  action TEXT NOT NULL,
  detail TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS migration_claims (
  email TEXT PRIMARY KEY,
  user_id TEXT,
  school_id TEXT,
  claim_hash TEXT NOT NULL,
  claimed BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE OR REPLACE FUNCTION app_uid() RETURNS TEXT
LANGUAGE sql STABLE AS $$
  SELECT auth.user_id()
$$;

CREATE OR REPLACE FUNCTION app_user() RETURNS users
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT * FROM users WHERE auth_user_id = auth.user_id() AND disabled = FALSE LIMIT 1
$$;

CREATE OR REPLACE FUNCTION app_role() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT role FROM users WHERE auth_user_id = auth.user_id() AND disabled = FALSE LIMIT 1
$$;

CREATE OR REPLACE FUNCTION app_school_id() RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT school_id FROM users WHERE auth_user_id = auth.user_id() AND disabled = FALSE LIMIT 1
$$;

CREATE OR REPLACE FUNCTION is_platform_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (
    SELECT 1 FROM users
    WHERE auth_user_id = auth.user_id() AND role = 'platform_admin' AND disabled = FALSE
  )
$$;

CREATE OR REPLACE FUNCTION paid_until_active(until TIMESTAMPTZ) RETURNS BOOLEAN
LANGUAGE sql IMMUTABLE AS $$
  SELECT until IS NOT NULL AND until > NOW()
$$;

CREATE OR REPLACE FUNCTION protect_account_columns() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
  owner_name TEXT;
BEGIN
  SELECT tableowner INTO owner_name FROM pg_tables WHERE schemaname = 'public' AND tablename = TG_TABLE_NAME;
  IF current_user = owner_name OR current_user IN ('postgres', 'neondb_owner') THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'users' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.paid_until IS DISTINCT FROM OLD.paid_until
       OR NEW.disabled IS DISTINCT FROM OLD.disabled
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.school_id IS DISTINCT FROM OLD.school_id
       OR NEW.student_code IS DISTINCT FROM OLD.student_code
       OR NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN
      RAISE EXCEPTION 'This account field can only be changed by the owner.';
    END IF;
  ELSIF TG_TABLE_NAME = 'schools' THEN
    IF NEW.plan IS DISTINCT FROM OLD.plan
       OR NEW.seat_limit IS DISTINCT FROM OLD.seat_limit
       OR NEW.paid_until IS DISTINCT FROM OLD.paid_until
       OR NEW.disabled IS DISTINCT FROM OLD.disabled
       OR NEW.school_code IS DISTINCT FROM OLD.school_code
       OR NEW.auth_user_id IS DISTINCT FROM OLD.auth_user_id
       OR NEW.password_hash IS DISTINCT FROM OLD.password_hash THEN
      RAISE EXCEPTION 'This school field can only be changed by the owner.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS users_protect ON users;
CREATE TRIGGER users_protect BEFORE UPDATE ON users
FOR EACH ROW EXECUTE FUNCTION protect_account_columns();

DROP TRIGGER IF EXISTS schools_protect ON schools;
CREATE TRIGGER schools_protect BEFORE UPDATE ON schools
FOR EACH ROW EXECUTE FUNCTION protect_account_columns();

CREATE OR REPLACE FUNCTION new_code(n INT) RETURNS TEXT
LANGUAGE plpgsql AS $$
DECLARE
  alphabet TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  out TEXT := '';
  i INT;
BEGIN
  FOR i IN 1..n LOOP
    out := out || substr(alphabet, 1 + (get_byte(gen_random_bytes(1), 0) % 32), 1);
  END LOOP;
  RETURN out;
END;
$$;

CREATE OR REPLACE FUNCTION request_ip() RETURNS TEXT
LANGUAGE plpgsql STABLE AS $$
DECLARE
  headers JSON;
BEGIN
  headers := current_setting('request.headers', true)::json;
  RETURN coalesce(headers->>'x-forwarded-for', headers->>'cf-connecting-ip', 'unknown');
EXCEPTION WHEN OTHERS THEN
  RETURN 'unknown';
END;
$$;

CREATE OR REPLACE FUNCTION too_many(bucket TEXT, max_n INT) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE n INT;
BEGIN
  DELETE FROM login_attempts WHERE attempted_at < NOW() - INTERVAL '15 minutes';
  SELECT COUNT(*) INTO n FROM login_attempts WHERE login_attempts.bucket = too_many.bucket AND attempted_at >= NOW() - INTERVAL '15 minutes';
  RETURN n >= max_n;
END;
$$;

CREATE OR REPLACE FUNCTION note_attempt(bucket TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  INSERT INTO login_attempts (id, bucket) VALUES (encode(gen_random_bytes(8), 'hex'), note_attempt.bucket);
END;
$$;

CREATE OR REPLACE FUNCTION student_from_token(token TEXT) RETURNS users
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  row users;
BEGIN
  SELECT u.* INTO row
  FROM student_sessions s
  JOIN users u ON u.id = s.student_id
  WHERE s.token_hash = encode(digest(token, 'sha256'), 'hex')
    AND s.revoked = FALSE
    AND s.expires_at > NOW()
    AND u.role = 'student'
    AND u.disabled = FALSE;
  RETURN row;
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

CREATE OR REPLACE FUNCTION account_state() RETURNS JSON
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  SELECT * INTO u FROM users WHERE auth_user_id = auth.user_id() LIMIT 1;
  IF u.id IS NULL OR u.disabled THEN
    RETURN NULL;
  END IF;
  RETURN account_json(u);
END;
$$;

CREATE OR REPLACE FUNCTION register_individual() RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  uid TEXT := auth.user_id();
  auth_email TEXT;
  existing users;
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
  INSERT INTO users (id, role, email, auth_user_id, display_name)
  VALUES ('u' || encode(gen_random_bytes(8), 'hex'), 'individual', lower(auth_email), uid, lower(auth_email));
  SELECT * INTO existing FROM users WHERE auth_user_id = uid;
  RETURN account_json(existing);
END;
$$;

CREATE OR REPLACE FUNCTION register_school(school_name TEXT, address TEXT, phone TEXT, country TEXT)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  uid TEXT := auth.user_id();
  auth_email TEXT;
  sid TEXT;
  code TEXT;
  existing users;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  SELECT * INTO existing FROM users WHERE auth_user_id = uid;
  IF existing.id IS NOT NULL THEN RETURN account_json(existing); END IF;
  SELECT u.email INTO auth_email FROM neon_auth."user" u WHERE u.id::text = uid;
  IF auth_email IS NULL THEN RAISE EXCEPTION 'The sign-in email was not found.'; END IF;
  IF EXISTS (SELECT 1 FROM schools WHERE lower(schools.email) = lower(auth_email)) THEN
    RAISE EXCEPTION 'This email needs the one-time move code from the site owner.';
  END IF;
  sid := 'sc' || encode(gen_random_bytes(8), 'hex');
  LOOP
    code := new_code(10);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM schools WHERE school_code = code);
  END LOOP;
  INSERT INTO schools (id, name, address, email, phone, country, password_hash, school_code, auth_user_id)
  VALUES (sid, left(trim(school_name), 80), left(trim(address), 120), lower(auth_email), left(trim(phone), 40), left(trim(country), 60), '', code, uid);
  INSERT INTO users (id, role, email, auth_user_id, school_id, display_name)
  VALUES ('u' || encode(gen_random_bytes(8), 'hex'), 'school_admin', lower(auth_email), uid, sid, left(trim(school_name), 80));
  SELECT * INTO existing FROM users WHERE auth_user_id = uid;
  RETURN account_json(existing);
END;
$$;

CREATE OR REPLACE FUNCTION claim_migrated(claim_code TEXT) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  uid TEXT := auth.user_id();
  auth_email TEXT;
  claim migration_claims;
  row users;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  SELECT u.email INTO auth_email FROM neon_auth."user" u WHERE u.id::text = uid;
  SELECT * INTO claim FROM migration_claims WHERE lower(migration_claims.email) = lower(auth_email) AND claimed = FALSE;
  IF claim.email IS NULL OR claim.claim_hash <> encode(digest(claim_code, 'sha256'), 'hex') THEN
    RAISE EXCEPTION 'That move code is not valid.';
  END IF;
  IF claim.school_id IS NOT NULL THEN
    UPDATE schools SET auth_user_id = uid, password_hash = '' WHERE id = claim.school_id AND auth_user_id IS NULL;
    UPDATE users SET auth_user_id = uid WHERE id = claim.user_id AND auth_user_id IS NULL;
  ELSE
    UPDATE users SET auth_user_id = uid, password_hash = NULL WHERE id = claim.user_id AND auth_user_id IS NULL;
  END IF;
  UPDATE migration_claims SET claimed = TRUE WHERE migration_claims.email = claim.email;
  SELECT * INTO row FROM users WHERE auth_user_id = uid;
  IF row.id IS NULL THEN RAISE EXCEPTION 'The account could not be linked.'; END IF;
  RETURN account_json(row);
END;
$$;

CREATE OR REPLACE FUNCTION student_sign_in(school_code TEXT, student_name TEXT, student_id TEXT) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  school schools;
  student users;
  token TEXT;
  bucket TEXT;
  ip_bucket TEXT;
BEGIN
  bucket := 'student:' || upper(trim(school_code)) || ':' || lower(trim(student_name));
  ip_bucket := 'ip:' || request_ip();
  IF too_many(bucket, 8) OR too_many(ip_bucket, 30) THEN
    RAISE EXCEPTION 'Too many tries. Wait 15 minutes and try again.';
  END IF;
  SELECT * INTO school FROM schools WHERE schools.school_code = upper(trim(student_sign_in.school_code));
  SELECT * INTO student FROM users
    WHERE role = 'student' AND school_id = school.id
      AND lower(display_name) = lower(trim(student_name))
      AND student_code = upper(trim(student_id));
  IF school.id IS NULL OR school.disabled OR student.id IS NULL OR student.disabled OR NOT paid_until_active(school.paid_until) THEN
    PERFORM note_attempt(bucket);
    PERFORM note_attempt(ip_bucket);
    RAISE EXCEPTION 'Those student details did not match.';
  END IF;
  token := encode(gen_random_bytes(32), 'hex');
  INSERT INTO student_sessions (id, student_id, token_hash, expires_at)
  VALUES ('ss' || encode(gen_random_bytes(8), 'hex'), student.id, encode(digest(token, 'sha256'), 'hex'), NOW() + INTERVAL '7 days');
  RETURN json_build_object('token', token, 'account', account_json(student));
END;
$$;

CREATE OR REPLACE FUNCTION student_account(token TEXT) RETURNS JSON
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE student users;
BEGIN
  student := student_from_token(token);
  IF student.id IS NULL THEN RETURN NULL; END IF;
  RETURN account_json(student);
END;
$$;

CREATE OR REPLACE FUNCTION student_sign_out(token TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  UPDATE student_sessions SET revoked = TRUE
  WHERE token_hash = encode(digest(student_sign_out.token, 'sha256'), 'hex');
END;
$$;

CREATE OR REPLACE FUNCTION caller_paid(student_token TEXT DEFAULT NULL) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  u users;
  school schools;
BEGIN
  IF student_token IS NOT NULL AND student_token <> '' THEN
    u := student_from_token(student_token);
    IF u.id IS NULL THEN RETURN FALSE; END IF;
    SELECT * INTO school FROM schools WHERE id = u.school_id;
    RETURN school.id IS NOT NULL AND NOT school.disabled AND paid_until_active(school.paid_until);
  END IF;
  SELECT * INTO u FROM users WHERE auth_user_id = auth.user_id() AND disabled = FALSE;
  IF u.id IS NULL THEN RETURN FALSE; END IF;
  IF u.role = 'platform_admin' THEN RETURN TRUE; END IF;
  IF u.role = 'individual' THEN RETURN paid_until_active(u.paid_until); END IF;
  IF u.role = 'school_admin' THEN
    SELECT * INTO school FROM schools WHERE id = u.school_id;
    RETURN school.id IS NOT NULL AND NOT school.disabled AND paid_until_active(school.paid_until);
  END IF;
  RETURN FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION paid_file(path TEXT, student_token TEXT DEFAULT NULL) RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE src TEXT;
BEGIN
  IF NOT caller_paid(student_token) THEN
    RAISE EXCEPTION 'This project needs a paid account.';
  END IF;
  SELECT source INTO src FROM paid_files WHERE paid_files.path = paid_file.path;
  IF src IS NULL THEN RAISE EXCEPTION 'This project file was not found.'; END IF;
  RETURN src;
END;
$$;

CREATE OR REPLACE FUNCTION school_add_student(student_name TEXT) RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  admin users;
  school schools;
  used INT;
  code TEXT;
  sid TEXT;
BEGIN
  SELECT * INTO admin FROM users WHERE auth_user_id = auth.user_id() AND role = 'school_admin' AND disabled = FALSE;
  IF admin.id IS NULL THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  SELECT * INTO school FROM schools WHERE id = admin.school_id;
  IF school.disabled OR NOT paid_until_active(school.paid_until) THEN
    RAISE EXCEPTION 'Pay for the school plan before adding students.';
  END IF;
  SELECT COUNT(*) INTO used FROM users WHERE school_id = school.id AND role = 'student';
  IF school.seat_limit IS NOT NULL AND used >= school.seat_limit THEN
    RAISE EXCEPTION 'This plan has no free seats.';
  END IF;
  IF trim(student_name) = '' OR length(trim(student_name)) > 40 THEN
    RAISE EXCEPTION 'Enter a student name.';
  END IF;
  LOOP
    code := new_code(12);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE school_id = school.id AND student_code = code);
  END LOOP;
  sid := 'u' || encode(gen_random_bytes(8), 'hex');
  INSERT INTO users (id, role, school_id, display_name, student_code)
  VALUES (sid, 'student', school.id, trim(student_name), code);
  RETURN json_build_object('id', sid, 'display_name', trim(student_name), 'student_code', code, 'disabled', FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION school_edit_student(student_id TEXT, new_name TEXT DEFAULT NULL, set_disabled BOOLEAN DEFAULT NULL, reset_id BOOLEAN DEFAULT FALSE)
RETURNS JSON
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  admin users;
  student users;
  code TEXT;
BEGIN
  SELECT * INTO admin FROM users WHERE auth_user_id = auth.user_id() AND role = 'school_admin' AND disabled = FALSE;
  SELECT * INTO student FROM users WHERE id = student_id AND role = 'student' AND school_id = admin.school_id;
  IF admin.id IS NULL OR student.id IS NULL THEN RAISE EXCEPTION 'Student not found.'; END IF;
  IF new_name IS NOT NULL THEN
    IF trim(new_name) = '' THEN RAISE EXCEPTION 'Enter a student name.'; END IF;
    UPDATE users SET display_name = left(trim(new_name), 40) WHERE id = student.id;
  END IF;
  IF set_disabled IS NOT NULL THEN
    UPDATE users SET disabled = set_disabled WHERE id = student.id;
    IF set_disabled THEN UPDATE student_sessions SET revoked = TRUE WHERE student_sessions.student_id = student.id; END IF;
  END IF;
  IF reset_id THEN
    LOOP
      code := new_code(12);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM users WHERE school_id = admin.school_id AND student_code = code);
    END LOOP;
    UPDATE users SET student_code = code WHERE id = student.id;
    UPDATE student_sessions SET revoked = TRUE WHERE student_sessions.student_id = student.id;
  END IF;
  SELECT id, display_name, student_code, disabled INTO student FROM users WHERE id = student.id;
  RETURN json_build_object('id', student.id, 'display_name', student.display_name, 'student_code', student.student_code, 'disabled', student.disabled);
END;
$$;

CREATE OR REPLACE FUNCTION school_remove_student(student_id TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE admin users;
BEGIN
  SELECT * INTO admin FROM users WHERE auth_user_id = auth.user_id() AND role = 'school_admin' AND disabled = FALSE;
  DELETE FROM users WHERE id = student_id AND role = 'student' AND school_id = admin.school_id;
END;
$$;

CREATE OR REPLACE FUNCTION owner_key(student_token TEXT DEFAULT NULL) RETURNS TEXT
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users;
BEGIN
  IF student_token IS NOT NULL AND student_token <> '' THEN
    u := student_from_token(student_token);
    IF u.id IS NULL THEN RETURN NULL; END IF;
    RETURN 'student:' || u.id;
  END IF;
  IF auth.user_id() IS NULL THEN RETURN NULL; END IF;
  RETURN 'user:' || auth.user_id();
END;
$$;

CREATE OR REPLACE FUNCTION save_progress(item_key TEXT, body TEXT, student_token TEXT DEFAULT NULL) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE k TEXT;
BEGIN
  k := owner_key(student_token);
  IF k IS NULL THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  IF length(item_key) > 80 OR length(body) > 400000 THEN RAISE EXCEPTION 'That save is too large.'; END IF;
  INSERT INTO progress (owner_key, item_key, body, updated_at)
  VALUES (k, item_key, body, NOW())
  ON CONFLICT (owner_key, item_key) DO UPDATE SET body = EXCLUDED.body, updated_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION load_progress(student_token TEXT DEFAULT NULL) RETURNS JSON
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE k TEXT;
BEGIN
  k := owner_key(student_token);
  IF k IS NULL THEN RETURN '[]'::json; END IF;
  RETURN coalesce((SELECT json_agg(json_build_object('item_key', item_key, 'body', body)) FROM progress WHERE owner_key = k), '[]'::json);
END;
$$;

CREATE OR REPLACE FUNCTION heartbeat(guest_id TEXT DEFAULT NULL, student_token TEXT DEFAULT NULL) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  u users;
  pid TEXT;
  kind TEXT;
BEGIN
  IF student_token IS NOT NULL AND student_token <> '' THEN
    u := student_from_token(student_token);
    IF u.id IS NULL THEN RETURN; END IF;
    pid := 'student:' || u.id;
    INSERT INTO presence (id, kind, school_id, user_id, last_seen)
    VALUES (pid, 'student', u.school_id, u.id, NOW())
    ON CONFLICT (id) DO UPDATE SET last_seen = NOW();
    RETURN;
  END IF;
  IF auth.user_id() IS NOT NULL THEN
    SELECT * INTO u FROM users WHERE auth_user_id = auth.user_id();
    IF u.id IS NULL THEN RETURN; END IF;
    kind := CASE u.role WHEN 'school_admin' THEN 'school' WHEN 'individual' THEN 'individual' WHEN 'platform_admin' THEN 'admin' ELSE u.role END;
    pid := 'user:' || u.id;
    INSERT INTO presence (id, kind, school_id, user_id, last_seen)
    VALUES (pid, kind, u.school_id, u.id, NOW())
    ON CONFLICT (id) DO UPDATE SET last_seen = NOW();
    RETURN;
  END IF;
  IF guest_id IS NULL OR length(guest_id) < 16 OR length(guest_id) > 64 THEN RETURN; END IF;
  pid := 'guest:' || guest_id;
  INSERT INTO presence (id, kind, guest_id, last_seen)
  VALUES (pid, 'guest', guest_id, NOW())
  ON CONFLICT (id) DO UPDATE SET last_seen = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION admin_overview() RETURNS JSON
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  RETURN json_build_object(
    'online', (SELECT coalesce(json_agg(json_build_object('kind', kind, 'n', n)), '[]'::json)
               FROM (SELECT kind, COUNT(*) AS n FROM presence WHERE last_seen > NOW() - INTERVAL '90 seconds' GROUP BY kind) s),
    'totals', json_build_object(
      'schools', (SELECT COUNT(*) FROM schools),
      'students', (SELECT COUNT(*) FROM users WHERE role = 'student'),
      'individuals', (SELECT COUNT(*) FROM users WHERE role = 'individual'),
      'payments', (SELECT COUNT(*) FROM payments),
      'paid', (SELECT COUNT(*) FROM payments WHERE status = 'paid')
    ),
    'signups', (SELECT coalesce(json_agg(json_build_object('day', day, 'n', n) ORDER BY day DESC), '[]'::json)
                FROM (SELECT created_at::date AS day, COUNT(*) AS n FROM users WHERE created_at > NOW() - INTERVAL '30 days' GROUP BY 1) s),
    'schools', (SELECT coalesce(json_agg(row_to_json(s)), '[]'::json) FROM (
        SELECT id, name, email, country, plan, seat_limit, paid_until, disabled, school_code, created_at FROM schools ORDER BY created_at DESC) s),
    'students', (SELECT coalesce(json_agg(row_to_json(s)), '[]'::json) FROM (
        SELECT id, school_id, display_name, disabled, created_at FROM users WHERE role = 'student' ORDER BY created_at DESC) s),
    'individuals', (SELECT coalesce(json_agg(row_to_json(s)), '[]'::json) FROM (
        SELECT id, email, display_name, plan, paid_until, disabled, created_at FROM users WHERE role = 'individual' ORDER BY created_at DESC) s),
    'payments', (SELECT coalesce(json_agg(row_to_json(s)), '[]'::json) FROM (
        SELECT id, payer_role, school_id, user_id, plan, provider, currency, amount, status, created_at, paid_at FROM payments ORDER BY created_at DESC) s),
    'revenue', (SELECT coalesce(json_agg(json_build_object('currency', currency, 'total', total)), '[]'::json)
                FROM (SELECT currency, SUM(amount::numeric) AS total FROM payments WHERE status = 'paid' GROUP BY currency) s),
    'expiring', (SELECT coalesce(json_agg(row_to_json(s)), '[]'::json) FROM (
        SELECT 'school' AS kind, id, name AS label, paid_until FROM schools WHERE paid_until IS NOT NULL AND paid_until < NOW() + INTERVAL '7 days'
        UNION ALL
        SELECT 'individual', id, email, paid_until FROM users WHERE role = 'individual' AND paid_until IS NOT NULL AND paid_until < NOW() + INTERVAL '7 days'
      ) s),
    'log', (SELECT coalesce(json_agg(row_to_json(s)), '[]'::json) FROM (
        SELECT id, actor_id, action, detail, created_at FROM admin_log ORDER BY created_at DESC LIMIT 100) s)
  );
END;
$$;

CREATE OR REPLACE FUNCTION admin_set_disabled(target TEXT, target_id TEXT, disabled BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT is_platform_admin() THEN RAISE EXCEPTION 'Please sign in.'; END IF;
  IF target = 'school' THEN
    UPDATE schools SET disabled = admin_set_disabled.disabled WHERE id = target_id;
  ELSIF target = 'user' THEN
    UPDATE users SET disabled = admin_set_disabled.disabled WHERE id = target_id AND role <> 'platform_admin';
  ELSE
    RAISE EXCEPTION 'Unknown account.';
  END IF;
  INSERT INTO admin_log (id, actor_id, action, detail)
  VALUES ('al' || encode(gen_random_bytes(8), 'hex'), auth.user_id(), CASE WHEN disabled THEN 'disable' ELSE 'enable' END, target || ':' || target_id);
END;
$$;

-- Privileges. Default PUBLIC execute is removed.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anonymous;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anonymous;
    GRANT USAGE ON SCHEMA public TO anonymous;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM authenticated;
    GRANT USAGE ON SCHEMA public TO authenticated;
    GRANT SELECT (id, name, address, email, phone, country, school_code, plan, seat_limit, paid_until, disabled, created_at) ON schools TO authenticated;
    GRANT SELECT (id, role, email, school_id, display_name, student_code, disabled, paid_until, plan, created_at) ON users TO authenticated;
    GRANT SELECT (id, payer_role, school_id, user_id, plan, provider, currency, amount, status, created_at, paid_at) ON payments TO authenticated;
  END IF;
END $$;

ALTER TABLE schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE presence ENABLE ROW LEVEL SECURITY;
ALTER TABLE progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE paid_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE migration_claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS schools_read ON schools;
CREATE POLICY schools_read ON schools FOR SELECT TO authenticated
USING (is_platform_admin() OR auth_user_id = auth.user_id() OR id = app_school_id());

DROP POLICY IF EXISTS users_read ON users;
CREATE POLICY users_read ON users FOR SELECT TO authenticated
USING (
  is_platform_admin()
  OR auth_user_id = auth.user_id()
  OR (app_role() = 'school_admin' AND school_id = app_school_id() AND role = 'student')
);

DROP POLICY IF EXISTS payments_read ON payments;
CREATE POLICY payments_read ON payments FOR SELECT TO authenticated
USING (
  is_platform_admin()
  OR user_id = (SELECT id FROM users WHERE auth_user_id = auth.user_id())
  OR (app_role() = 'school_admin' AND school_id = app_school_id())
);

-- No direct client access to sessions, attempts, tokens, webhooks, student sessions,
-- presence, progress, paid files, admin log or migration claims. Functions mediate those.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anonymous') THEN
    RAISE NOTICE 'Enable the Neon Data API, then run the GRANT section of this file again.';
    RETURN;
  END IF;
  GRANT EXECUTE ON FUNCTION app_uid() TO authenticated;
  GRANT EXECUTE ON FUNCTION app_user() TO authenticated;
  GRANT EXECUTE ON FUNCTION app_role() TO authenticated;
  GRANT EXECUTE ON FUNCTION app_school_id() TO authenticated;
  GRANT EXECUTE ON FUNCTION is_platform_admin() TO authenticated;
  GRANT EXECUTE ON FUNCTION account_state() TO authenticated;
  GRANT EXECUTE ON FUNCTION register_individual() TO authenticated;
  GRANT EXECUTE ON FUNCTION register_school(TEXT, TEXT, TEXT, TEXT) TO authenticated;
  GRANT EXECUTE ON FUNCTION claim_migrated(TEXT) TO authenticated;
  GRANT EXECUTE ON FUNCTION school_add_student(TEXT) TO authenticated;
  GRANT EXECUTE ON FUNCTION school_edit_student(TEXT, TEXT, BOOLEAN, BOOLEAN) TO authenticated;
  GRANT EXECUTE ON FUNCTION school_remove_student(TEXT) TO authenticated;
  GRANT EXECUTE ON FUNCTION admin_overview() TO authenticated;
  GRANT EXECUTE ON FUNCTION admin_set_disabled(TEXT, TEXT, BOOLEAN) TO authenticated;
  GRANT EXECUTE ON FUNCTION paid_file(TEXT, TEXT) TO authenticated, anonymous;
  GRANT EXECUTE ON FUNCTION save_progress(TEXT, TEXT, TEXT) TO authenticated, anonymous;
  GRANT EXECUTE ON FUNCTION load_progress(TEXT) TO authenticated, anonymous;
  GRANT EXECUTE ON FUNCTION heartbeat(TEXT, TEXT) TO authenticated, anonymous;
  GRANT EXECUTE ON FUNCTION student_sign_in(TEXT, TEXT, TEXT) TO anonymous, authenticated;
  GRANT EXECUTE ON FUNCTION student_account(TEXT) TO anonymous, authenticated;
  GRANT EXECUTE ON FUNCTION student_sign_out(TEXT) TO anonymous, authenticated;
END $$;

INSERT INTO schema_migrations (id) VALUES ('002_neon') ON CONFLICT (id) DO NOTHING;
