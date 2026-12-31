from datetime import datetime, timezone

from db import get_db


def now():
    return datetime.now(timezone.utc)


def parse_time(value):
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    text = str(value).replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def still_paid(until):
    dt = parse_time(until)
    return bool(dt and dt > now())


def account_state(claims):
    db = get_db()
    role = claims.get("role")
    if role == "platform_admin":
        return {"role": role, "paid": True, "name": "Admin", "disabled": False}
    if role == "school_admin":
        school = db.one("SELECT * FROM schools WHERE id = %s", (claims.get("sid"),))
        if not school or school["disabled"]:
            return None
        seats = db.one("SELECT COUNT(*) AS n FROM users WHERE school_id = %s AND role = 'student'", (school["id"],))
        used = seats["n"] if seats else 0
        return {
            "role": role, "paid": still_paid(school["paid_until"]), "name": school["name"],
            "schoolId": school["id"], "schoolCode": school["school_code"], "plan": school["plan"],
            "seatLimit": school["seat_limit"], "seatsUsed": used, "paidUntil": str(school["paid_until"] or ""),
            "email": school["email"], "disabled": False,
        }
    user = db.one("SELECT * FROM users WHERE id = %s", (claims.get("uid"),))
    if not user or user["disabled"]:
        return None
    if user["role"] == "student":
        school = db.one("SELECT * FROM schools WHERE id = %s", (user["school_id"],))
        if not school or school["disabled"]:
            return None
        return {
            "role": "student", "paid": still_paid(school["paid_until"]), "name": user["display_name"],
            "schoolId": school["id"], "paidUntil": str(school["paid_until"] or ""), "disabled": False,
        }
    return {
        "role": "individual", "paid": still_paid(user["paid_until"]), "name": user["email"],
        "email": user["email"], "paidUntil": str(user["paid_until"] or ""), "disabled": False,
    }


def can_open_paid(claims):
    state = account_state(claims) if claims else None
    return bool(state and state.get("paid") and not state.get("disabled"))
