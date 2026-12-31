"""Move backed-up accounts into Neon. Password hashes are not copied into Neon Auth.

Writes one-time move codes to backup/.../move-codes.txt. Keep that file private.
"""
import hashlib
import json
import os
import secrets
from pathlib import Path

import psycopg

BACKUP = Path(__file__).resolve().parents[1] / "backup" / "20261231-131815" / "accounts.json"


def main():
    url = (os.environ.get("DATABASE_URL") or "").strip()
    if not url:
        raise SystemExit("Set DATABASE_URL in this terminal only.")
    data = json.loads(BACKUP.read_text(encoding="utf-8"))
    codes = []
    with psycopg.connect(url) as conn:
        with conn.cursor() as cur:
            for school in data["schools"]:
                cur.execute(
                    """INSERT INTO schools (id, name, address, email, phone, country, password_hash, school_code, plan, seat_limit, paid_until, disabled, created_at)
                       VALUES (%s,%s,%s,%s,%s,%s,'',%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (id) DO NOTHING""",
                    (school["id"], school["name"], school["address"], school["email"], school["phone"], school["country"],
                     school["school_code"], school.get("plan"), school.get("seat_limit"), school.get("paid_until"),
                     bool(school.get("disabled")), school.get("created_at")),
                )
            admin_by_school = {}
            for user in data["users"]:
                cur.execute(
                    """INSERT INTO users (id, role, email, school_id, display_name, student_code, disabled, paid_until, created_at)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (id) DO NOTHING""",
                    (user["id"], user["role"], user.get("email"), user.get("school_id"), user.get("display_name"),
                     user.get("student_code"), bool(user.get("disabled")), user.get("paid_until"), user.get("created_at")),
                )
                if user["role"] == "school_admin":
                    admin_by_school[user.get("school_id")] = user
            for school in data["schools"]:
                admin = admin_by_school.get(school["id"])
                if not admin:
                    admin_id = "u" + secrets.token_hex(8)
                    cur.execute(
                        """INSERT INTO users (id, role, email, school_id, display_name)
                           VALUES (%s, 'school_admin', %s, %s, %s) ON CONFLICT (id) DO NOTHING""",
                        (admin_id, school["email"], school["id"], school["name"]),
                    )
                    admin = {"id": admin_id, "email": school["email"]}
                code = secrets.token_urlsafe(12)
                codes.append(f"{school['email']} {code}")
                cur.execute(
                    """INSERT INTO migration_claims (email, user_id, school_id, claim_hash)
                       VALUES (%s,%s,%s,%s) ON CONFLICT (email) DO NOTHING""",
                    (school["email"].lower(), admin["id"], school["id"], hashlib.sha256(code.encode()).hexdigest()),
                )
            for user in data["users"]:
                if user["role"] != "individual" or not user.get("email"):
                    continue
                code = secrets.token_urlsafe(12)
                codes.append(f"{user['email']} {code}")
                cur.execute(
                    """INSERT INTO migration_claims (email, user_id, school_id, claim_hash)
                       VALUES (%s,%s,NULL,%s) ON CONFLICT (email) DO NOTHING""",
                    (user["email"].lower(), user["id"], hashlib.sha256(code.encode()).hexdigest()),
                )
            for pay in data["payments"]:
                cur.execute(
                    """INSERT INTO payments (id, payer_role, school_id, user_id, plan, provider, currency, amount, status, provider_ref, intent_secret, days, created_at, paid_at)
                       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (id) DO NOTHING""",
                    (pay["id"], pay["payer_role"], pay.get("school_id"), pay.get("user_id"), pay["plan"], pay["provider"],
                     pay["currency"], pay["amount"], pay["status"], pay.get("provider_ref"), pay.get("intent_secret"),
                     pay.get("days") or 30, pay.get("created_at"), pay.get("paid_at")),
                )
        conn.commit()
    out = BACKUP.parent / "move-codes.txt"
    out.write_text("Give each person their own line. Do not publish this file.\n" + "\n".join(codes) + "\n", encoding="utf-8")
    print("moved accounts; move codes written beside the backup")


if __name__ == "__main__":
    main()
