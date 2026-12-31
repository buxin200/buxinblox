import csv
import io
import json
import smtplib
from datetime import timedelta
from email.message import EmailMessage
from functools import wraps
from pathlib import Path

from flask import Flask, Response, g, jsonify, request

from access import account_state, can_open_paid, now, still_paid
from config import FREE_PROJECTS, FRONTEND_URL, GMD, ORIGINS, PLANS, TOKEN_SECRET, env, paid_path
from db import get_db
from payments import (
    capture_paypal, check_modem_signature, create_modem, create_paypal, grant, live_mode,
    live_ready, new_payment, remember_event, set_live_mode, verify_modem, verify_paypal_webhook,
)
from neon_jwt import read_neon_token
from security import (
    ACCESS_SECONDS, REFRESH_SECONDS, check_password, hash_password, make_token, new_id,
    read_token, school_code, student_code, token_hash,
)

HERE = Path(__file__).resolve().parent
CONTENT = HERE / "content"


def create_app():
    app = Flask(__name__)
    app.config["MAX_CONTENT_LENGTH"] = 1_000_000

    @app.before_request
    def cors_and_db():
        g.claims = None
        if request.path in ("/health", "/api/health"):
            return
        get_db()
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return
        token = auth[7:]
        g.claims = read_token(token)
        if g.claims:
            return
        payload = read_neon_token(token)
        if not payload:
            return
        user = get_db().one("SELECT id, role, school_id, disabled FROM users WHERE auth_user_id = %s", (payload["sub"],))
        if user and not user["disabled"]:
            g.claims = {"role": user["role"], "uid": user["id"], "sid": user["school_id"]}

    @app.after_request
    def cors(res):
        origin = request.headers.get("Origin", "").rstrip("/")
        if origin in ORIGINS:
            res.headers["Access-Control-Allow-Origin"] = origin
            res.headers["Vary"] = "Origin"
            res.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
            res.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, DELETE, OPTIONS"
        return res

    @app.route("/api/<path:_any>", methods=["OPTIONS"])
    def options(_any):
        return ("", 204)

    def fail(message, code=400):
        return jsonify({"error": message}), code

    def need(*roles):
        def wrap(fn):
            @wraps(fn)
            def inner(*args, **kwargs):
                if not g.claims or g.claims.get("role") not in roles:
                    return fail("Please sign in.", 401)
                state = account_state(g.claims)
                if not state:
                    return fail("This account is disabled.", 403)
                g.state = state
                return fn(*args, **kwargs)
            return inner
        return wrap

    def limited(bucket, limit=8, minutes=15):
        db = get_db()
        since = (now() - timedelta(minutes=minutes)).isoformat()
        db.q("DELETE FROM login_attempts WHERE attempted_at < %s", (since,))
        row = db.one("SELECT COUNT(*) AS n FROM login_attempts WHERE bucket = %s AND attempted_at >= %s", (bucket, since))
        return (row["n"] if row else 0) >= limit

    def note_attempt(bucket):
        get_db().q("INSERT INTO login_attempts (id, bucket, attempted_at) VALUES (%s, %s, %s)",
                   (new_id("a"), bucket, now().isoformat()))

    def issue(role, uid=None, sid=None):
        access = make_token({"role": role, "uid": uid, "sid": sid, "kind": "access"}, ACCESS_SECONDS)
        refresh = make_token({"role": role, "uid": uid, "sid": sid, "kind": "refresh"}, REFRESH_SECONDS)
        get_db().q(
            "INSERT INTO sessions (id, user_id, role, school_id, refresh_hash, expires_at) VALUES (%s, %s, %s, %s, %s, %s)",
            (new_id("s"), uid, role, sid, token_hash(refresh), (now() + timedelta(seconds=REFRESH_SECONDS)).isoformat()),
        )
        return {"access": access, "refresh": refresh, "expiresIn": ACCESS_SECONDS}

    @app.get("/health")
    @app.get("/api/health")
    def health():
        return jsonify({"ok": True})

    @app.get("/api/plans")
    def plans():
        out = []
        for key, plan in PLANS.items():
            gmd = GMD.get(key) or None
            if gmd:
                import math
                gmd = str(math.ceil(float(gmd)))
            out.append({"id": key, "label": plan["label"], "usd": plan["usd"], "gmd": gmd, "seats": plan["seats"]})
        return jsonify({"plans": out, "live": live_mode()})

    @app.post("/api/auth/register-individual")
    def register_individual():
        data = request.get_json(silent=True) or {}
        email = str(data.get("email") or "").strip().lower()
        password = str(data.get("password") or "")
        if "@" not in email or len(password) < 8:
            return fail("Use an email and a password of at least 8 characters.")
        db = get_db()
        if db.one("SELECT id FROM users WHERE email = %s", (email,)) or db.one("SELECT id FROM schools WHERE email = %s", (email,)):
            return fail("That email is already used.")
        uid = new_id("u")
        db.q("INSERT INTO users (id, role, email, password_hash) VALUES (%s, 'individual', %s, %s)",
             (uid, email, hash_password(password)))
        tokens = issue("individual", uid=uid)
        return jsonify({**tokens, "account": account_state({"role": "individual", "uid": uid})})

    @app.post("/api/auth/register-school")
    def register_school():
        data = request.get_json(silent=True) or {}
        fields = {k: str(data.get(k) or "").strip() for k in ("name", "address", "email", "phone", "country", "password")}
        fields["email"] = fields["email"].lower()
        if not all(fields.values()) or "@" not in fields["email"] or len(fields["password"]) < 8:
            return fail("Fill in the school details and a password of at least 8 characters.")
        db = get_db()
        if db.one("SELECT id FROM schools WHERE email = %s", (fields["email"],)) or db.one("SELECT id FROM users WHERE email = %s", (fields["email"],)):
            return fail("That email is already used.")
        sid = new_id("sc")
        code = school_code()
        while db.one("SELECT id FROM schools WHERE school_code = %s", (code,)):
            code = school_code()
        db.q("""INSERT INTO schools (id, name, address, email, phone, country, password_hash, school_code)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)""",
             (sid, fields["name"], fields["address"], fields["email"], fields["phone"], fields["country"], hash_password(fields["password"]), code))
        tokens = issue("school_admin", sid=sid)
        return jsonify({**tokens, "account": account_state({"role": "school_admin", "sid": sid})})

    @app.post("/api/auth/login")
    def login():
        data = request.get_json(silent=True) or {}
        kind = data.get("kind")
        ip = request.headers.get("X-Forwarded-For", request.remote_addr or "").split(",")[0].strip()
        db = get_db()
        if kind == "admin":
            bucket = "admin:" + ip
            if limited(bucket, 5):
                return fail("Too many tries. Wait 15 minutes.", 429)
            if data.get("username") == env("ADMIN_USERNAME") and data.get("password") == env("ADMIN_PASSWORD") and env("ADMIN_USERNAME"):
                return jsonify({**issue("platform_admin"), "account": {"role": "platform_admin", "paid": True, "name": "Admin"}})
            note_attempt(bucket)
            return fail("Wrong username or password.", 401)
        if kind == "student":
            code = str(data.get("schoolCode") or "").strip().upper()
            name = str(data.get("name") or "").strip()
            student = str(data.get("studentId") or "").strip().upper()
            bucket = f"student:{code}:{name.lower()}:{ip}"
            if limited(bucket, 5):
                return fail("Too many tries. Wait 15 minutes.", 429)
            school = db.one("SELECT * FROM schools WHERE school_code = %s", (code,))
            user = None
            if school and not school["disabled"]:
                user = db.one("SELECT * FROM users WHERE school_id = %s AND role = 'student' AND lower(display_name) = %s AND student_code = %s",
                              (school["id"], name.lower(), student))
            if not user or user["disabled"]:
                note_attempt(bucket)
                return fail("Wrong name, student ID or school code.", 401)
            if not still_paid(school["paid_until"]):
                return fail("This school does not have an active plan yet.", 402)
            return jsonify({**issue("student", uid=user["id"], sid=school["id"]), "account": account_state({"role": "student", "uid": user["id"]})})
        email = str(data.get("email") or "").strip().lower()
        password = str(data.get("password") or "")
        bucket = "email:" + email + ":" + ip
        if limited(bucket):
            return fail("Too many tries. Wait 15 minutes.", 429)
        school = db.one("SELECT * FROM schools WHERE email = %s", (email,))
        if school and check_password(school["password_hash"], password):
            if school["disabled"]:
                return fail("This account is disabled.", 403)
            return jsonify({**issue("school_admin", sid=school["id"]), "account": account_state({"role": "school_admin", "sid": school["id"]})})
        user = db.one("SELECT * FROM users WHERE email = %s AND role = 'individual'", (email,))
        if user and check_password(user["password_hash"], password):
            if user["disabled"]:
                return fail("This account is disabled.", 403)
            return jsonify({**issue("individual", uid=user["id"]), "account": account_state({"role": "individual", "uid": user["id"]})})
        note_attempt(bucket)
        return fail("Wrong email or password.", 401)

    @app.post("/api/auth/refresh")
    def refresh():
        data = request.get_json(silent=True) or {}
        claims = read_token(str(data.get("refresh") or ""))
        if not claims or claims.get("kind") != "refresh":
            return fail("Please sign in again.", 401)
        row = get_db().one("SELECT * FROM sessions WHERE refresh_hash = %s AND revoked = 0", (token_hash(data["refresh"]),))
        if not row:
            return fail("Please sign in again.", 401)
        access = make_token({"role": claims["role"], "uid": claims.get("uid"), "sid": claims.get("sid"), "kind": "access"}, ACCESS_SECONDS)
        return jsonify({"access": access, "expiresIn": ACCESS_SECONDS})

    @app.post("/api/auth/logout")
    def logout():
        data = request.get_json(silent=True) or {}
        if data.get("refresh"):
            get_db().q("UPDATE sessions SET revoked = 1 WHERE refresh_hash = %s", (token_hash(data["refresh"]),))
        return jsonify({"ok": True})

    @app.get("/api/me")
    @need("individual", "school_admin", "student", "platform_admin")
    def me():
        state = dict(g.state)
        until = state.get("paidUntil")
        state["remind"] = False
        if until and state.get("paid"):
            from access import parse_time
            left = parse_time(until) - now()
            state["remind"] = left.days <= 7
        return jsonify(state)

    @app.post("/api/auth/reset-request")
    def reset_request():
        data = request.get_json(silent=True) or {}
        email = str(data.get("email") or "").strip().lower()
        db = get_db()
        school = db.one("SELECT id, email FROM schools WHERE email = %s", (email,))
        user = db.one("SELECT id, email FROM users WHERE email = %s AND role = 'individual'", (email,))
        token = new_id("r") + new_id()
        if school or user:
            db.q("INSERT INTO reset_tokens (id, user_id, school_id, token_hash, expires_at) VALUES (%s, %s, %s, %s, %s)",
                 (new_id("t"), user["id"] if user else None, school["id"] if school else None, token_hash(token), (now() + timedelta(hours=1)).isoformat()))
            send_reset(email, token)
        return jsonify({"ok": True, "message": "If that email has an account, a reset link is on its way."})

    @app.post("/api/auth/reset")
    def reset():
        data = request.get_json(silent=True) or {}
        token = str(data.get("token") or "")
        password = str(data.get("password") or "")
        if len(password) < 8:
            return fail("Use a password of at least 8 characters.")
        db = get_db()
        row = db.one("SELECT * FROM reset_tokens WHERE token_hash = %s AND used = 0", (token_hash(token),))
        if not row or str(row["expires_at"]) < now().isoformat():
            return fail("That reset link is not valid.")
        if row["school_id"]:
            db.q("UPDATE schools SET password_hash = %s WHERE id = %s", (hash_password(password), row["school_id"]))
        else:
            db.q("UPDATE users SET password_hash = %s WHERE id = %s", (hash_password(password), row["user_id"]))
        db.q("UPDATE reset_tokens SET used = 1 WHERE id = %s", (row["id"],))
        return jsonify({"ok": True})

    def send_reset(email, token):
        host = env("SMTP_HOST")
        if not host:
            return
        link = f"{FRONTEND_URL}/index.html?page=reset&token={token}"
        msg = EmailMessage()
        msg["Subject"] = "Reset your BuxinBlox password"
        msg["From"] = env("SMTP_FROM") or env("SMTP_USER")
        msg["To"] = email
        msg.set_content("Open this link to choose a new password:\n" + link)
        with smtplib.SMTP(host, int(env("SMTP_PORT", "587") or 587), timeout=20) as smtp:
            smtp.starttls()
            if env("SMTP_USER"):
                smtp.login(env("SMTP_USER"), env("SMTP_PASSWORD"))
            smtp.send_message(msg)

    @app.get("/api/content")
    def content():
        path = (request.args.get("path") or "").replace("\\", "/")
        if not paid_path(path):
            return fail("Not found.", 404)
        if not can_open_paid(g.claims):
            return fail("This project needs a paid account.", 402)
        target = (CONTENT / path).resolve()
        if CONTENT not in target.parents or not target.is_file():
            return fail("Not found.", 404)
        kind = "text/css" if path.endswith(".css") else "text/javascript"
        return Response(target.read_text(encoding="utf-8"), mimetype=kind)

    @app.get("/api/access")
    def access():
        project = request.args.get("project") or ""
        if project in FREE_PROJECTS or project in ("lab", ""):
            return jsonify({"ok": True, "paid": False})
        if can_open_paid(g.claims):
            return jsonify({"ok": True, "paid": True})
        return jsonify({"ok": False, "paid": False}), 402

    def seat_limit(school):
        return school["seat_limit"]

    def seats_used(sid):
        row = get_db().one("SELECT COUNT(*) AS n FROM users WHERE school_id = %s AND role = 'student'", (sid,))
        return row["n"] if row else 0

    @app.get("/api/school/students")
    @need("school_admin")
    def students():
        rows = get_db().all("SELECT id, display_name, student_code, disabled FROM users WHERE school_id = %s AND role = 'student' ORDER BY display_name", (g.claims["sid"],))
        return jsonify({"students": rows, "account": g.state})

    @app.post("/api/school/students")
    @need("school_admin")
    def add_student():
        name = str((request.get_json(silent=True) or {}).get("name") or "").strip()
        if not name or len(name) > 40:
            return fail("Enter a student name.")
        if not g.state.get("paid"):
            return fail("Pay for the school plan before adding students.", 402)
        db = get_db()
        school = db.one("SELECT * FROM schools WHERE id = %s", (g.claims["sid"],))
        limit = seat_limit(school)
        if limit is not None and seats_used(school["id"]) >= int(limit):
            return fail("This plan has no free seats.")
        code = student_code()
        while db.one("SELECT id FROM users WHERE school_id = %s AND student_code = %s", (school["id"], code)):
            code = student_code()
        uid = new_id("u")
        db.q("INSERT INTO users (id, role, school_id, display_name, student_code) VALUES (%s, 'student', %s, %s, %s)",
             (uid, school["id"], name, code))
        return jsonify({"id": uid, "display_name": name, "student_code": code, "disabled": False})

    @app.patch("/api/school/students/<uid>")
    @need("school_admin")
    def edit_student(uid):
        data = request.get_json(silent=True) or {}
        db = get_db()
        row = db.one("SELECT * FROM users WHERE id = %s AND school_id = %s AND role = 'student'", (uid, g.claims["sid"]))
        if not row:
            return fail("Student not found.", 404)
        if "name" in data:
            name = str(data.get("name") or "").strip()
            if not name:
                return fail("Enter a student name.")
            db.q("UPDATE users SET display_name = %s WHERE id = %s", (name, uid))
        if "disabled" in data:
            db.q("UPDATE users SET disabled = %s WHERE id = %s", (True if data.get("disabled") else False, uid))
        if data.get("resetId"):
            code = student_code()
            db.q("UPDATE users SET student_code = %s WHERE id = %s", (code, uid))
        row = db.one("SELECT id, display_name, student_code, disabled FROM users WHERE id = %s", (uid,))
        return jsonify(row)

    @app.delete("/api/school/students/<uid>")
    @need("school_admin")
    def remove_student(uid):
        get_db().q("DELETE FROM users WHERE id = %s AND school_id = %s AND role = 'student'", (uid, g.claims["sid"]))
        return jsonify({"ok": True})

    @app.post("/api/school/students/csv")
    @need("school_admin")
    def import_csv():
        if not g.state.get("paid"):
            return fail("Pay for the school plan before adding students.", 402)
        text = (request.get_json(silent=True) or {}).get("csv") or ""
        names = []
        for row in csv.reader(io.StringIO(text)):
            if row and row[0].strip() and row[0].strip().lower() != "name":
                names.append(row[0].strip()[:40])
        db = get_db()
        school = db.one("SELECT * FROM schools WHERE id = %s", (g.claims["sid"],))
        limit = seat_limit(school)
        added = []
        for name in names:
            if limit is not None and seats_used(school["id"]) >= int(limit):
                break
            code = student_code()
            uid = new_id("u")
            db.q("INSERT INTO users (id, role, school_id, display_name, student_code) VALUES (%s, 'student', %s, %s, %s)",
                 (uid, school["id"], name, code))
            added.append({"display_name": name, "student_code": code})
        return jsonify({"added": added})

    @app.get("/api/school/payments")
    @need("school_admin", "individual")
    def my_payments():
        db = get_db()
        if g.claims["role"] == "school_admin":
            rows = db.all("SELECT id, plan, provider, currency, amount, status, created_at, paid_at FROM payments WHERE school_id = %s ORDER BY created_at DESC", (g.claims["sid"],))
        else:
            rows = db.all("SELECT id, plan, provider, currency, amount, status, created_at, paid_at FROM payments WHERE user_id = %s ORDER BY created_at DESC", (g.claims["uid"],))
        return jsonify({"payments": rows, "account": g.state})

    @app.post("/api/pay/start")
    @need("school_admin", "individual")
    def pay_start():
        if not TOKEN_SECRET:
            return fail("The server is missing TOKEN_SECRET.", 500)
        data = request.get_json(silent=True) or {}
        provider = data.get("provider")
        plan = data.get("plan")
        checkout = data.get("checkout") or "paypal"
        if provider not in ("modem", "paypal"):
            return fail("Choose Modem Pay, PayPal, or card.")
        if checkout not in ("paypal", "card"):
            checkout = "paypal"
        if g.claims["role"] == "individual":
            plan = "individual"
        elif plan not in ("school20", "school100", "school_ultimate"):
            return fail("Choose a school plan.")
        payment = new_payment(plan, provider, school_id=g.claims.get("sid") if g.claims["role"] == "school_admin" else None,
                              user_id=g.claims.get("uid") if g.claims["role"] == "individual" else None, role=g.claims["role"])
        if not payment:
            return fail("The GMD price for this plan is not set yet.")
        front = FRONTEND_URL
        try:
            if provider == "modem":
                link = create_modem(payment, f"{front}/index.html?page=paid&payment={payment['id']}", f"{front}/index.html?page=pay")
            else:
                link = create_paypal(payment, f"{front}/index.html?page=paid&payment={payment['id']}", f"{front}/index.html?page=pay", checkout)
        except Exception as e:
            return fail(str(e), 502)
        return jsonify({"paymentId": payment["id"], "url": link, "amount": payment["amount"], "currency": payment["currency"]})

    @app.get("/api/pay/status")
    @need("school_admin", "individual")
    def pay_status():
        pid = request.args.get("payment") or ""
        db = get_db()
        payment = db.one("SELECT * FROM payments WHERE id = %s", (pid,))
        if not payment:
            return fail("Payment not found.", 404)
        if g.claims["role"] == "school_admin" and payment["school_id"] != g.claims["sid"]:
            return fail("Payment not found.", 404)
        if g.claims["role"] == "individual" and payment["user_id"] != g.claims["uid"]:
            return fail("Payment not found.", 404)
        if payment["status"] != "paid":
            ok = verify_modem(payment) if payment["provider"] == "modem" else capture_paypal(payment)
            if ok:
                grant(payment)
                payment = db.one("SELECT * FROM payments WHERE id = %s", (pid,))
        return jsonify({"status": payment["status"], "account": account_state(g.claims)})

    @app.post("/api/pay/reconcile")
    @need("school_admin", "individual")
    def reconcile():
        db = get_db()
        if g.claims["role"] == "school_admin":
            rows = db.all("SELECT * FROM payments WHERE school_id = %s AND status <> 'paid'", (g.claims["sid"],))
        else:
            rows = db.all("SELECT * FROM payments WHERE user_id = %s AND status <> 'paid'", (g.claims["uid"],))
        found = 0
        for payment in rows:
            ok = verify_modem(payment) if payment["provider"] == "modem" else (payment.get("provider_ref") and capture_paypal(payment))
            if ok:
                grant(payment)
                found += 1
        return jsonify({"checked": len(rows), "paid": found})

    @app.post("/api/webhooks/modem")
    def modem_hook():
        raw = request.get_data()
        if not check_modem_signature(raw, request.headers.get("x-modem-signature", "")):
            return fail("Invalid signature", 400)
        event = json.loads(raw.decode() or "{}")
        payload = event.get("payload") or {}
        event_id = "modem:" + str(payload.get("id") or event.get("event"))
        if event.get("event") == "charge.succeeded" and remember_event("modem", event_id):
            payment_id = (payload.get("metadata") or {}).get("payment_id")
            payment = get_db().one("SELECT * FROM payments WHERE id = %s", (payment_id,)) if payment_id else None
            if payment and payment["status"] != "paid":
                amount_ok = float(payload.get("amount") or 0) == float(payment["amount"])
                if amount_ok and (payload.get("currency") or "GMD") == "GMD" and LIVE_OK(payload, payment):
                    grant(payment)
        return ("", 200)

    @app.post("/api/webhooks/paypal")
    def paypal_hook():
        raw = request.get_data()
        if not verify_paypal_webhook(request.headers, raw):
            return fail("Invalid signature", 400)
        event = json.loads(raw.decode() or "{}")
        event_id = "paypal:" + str(event.get("id"))
        if not remember_event("paypal", event_id):
            return ("", 200)
        kind = event.get("event_type")
        resource = event.get("resource") or {}
        order_id = ((resource.get("supplementary_data") or {}).get("related_ids") or {}).get("order_id") or resource.get("id")
        payment = get_db().one("SELECT * FROM payments WHERE provider_ref = %s", (order_id,))
        if payment and payment["status"] != "paid" and kind in ("CHECKOUT.ORDER.APPROVED", "PAYMENT.CAPTURE.COMPLETED"):
            if kind == "CHECKOUT.ORDER.APPROVED":
                if capture_paypal(payment):
                    grant(payment)
            else:
                amount = (resource.get("amount") or {})
                if amount.get("currency_code") == "USD" and amount.get("value") == payment["amount"]:
                    grant(payment)
        return ("", 200)

    @app.get("/api/admin/payment-mode")
    @need("platform_admin")
    def admin_payment_mode():
        return jsonify({"live": live_mode(), "liveReady": live_ready()})

    @app.post("/api/admin/payment-mode")
    @need("platform_admin")
    def admin_set_payment_mode():
        data = request.get_json(silent=True) or {}
        try:
            live = set_live_mode(bool(data.get("live")))
        except RuntimeError as err:
            return fail(str(err), 400)
        return jsonify({"live": live, "liveReady": live_ready()})

    @app.get("/api/admin/overview")
    @need("platform_admin")
    def admin_overview():
        db = get_db()
        return jsonify({
            "schools": db.all("SELECT id, name, email, country, plan, seat_limit, paid_until, disabled, school_code FROM schools ORDER BY created_at DESC"),
            "users": db.all("SELECT id, role, email, display_name, school_id, disabled, paid_until FROM users ORDER BY created_at DESC"),
            "payments": db.all("SELECT id, payer_role, school_id, user_id, plan, provider, currency, amount, status, created_at, paid_at FROM payments ORDER BY created_at DESC"),
        })

    @app.post("/api/admin/disable")
    @need("platform_admin")
    def admin_disable():
        data = request.get_json(silent=True) or {}
        disabled = True if data.get("disabled") else False
        db = get_db()
        if data.get("schoolId"):
            db.q("UPDATE schools SET disabled = %s WHERE id = %s", (disabled, data["schoolId"]))
        if data.get("userId"):
            db.q("UPDATE users SET disabled = %s WHERE id = %s", (disabled, data["userId"]))
        return jsonify({"ok": True})

    return app


def LIVE_OK(payload, payment=None):
    from payments import payment_live
    if payment_live(payment):
        return payload.get("test_mode") is False
    return payload.get("test_mode") in (True, None)


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=8020, debug=False)
