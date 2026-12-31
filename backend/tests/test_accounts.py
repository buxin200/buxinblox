import hashlib
import hmac
import json
import os
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
os.environ["TOKEN_SECRET"] = "test-secret-not-for-production"
os.environ["ADMIN_USERNAME"] = "admin"
os.environ["ADMIN_PASSWORD"] = "admin-pass"
os.environ["FRONTEND_ORIGINS"] = "http://127.0.0.1:8000"
os.environ["MODEM_TEST_WEBHOOK_SECRET"] = "whsec"
os.environ.pop("DATABASE_URL", None)

import tempfile
import db as dbmod
dbmod.db = None
sqlite = Path(tempfile.mkdtemp()) / "test.sqlite"
os.environ["BUXIN_SQLITE"] = str(sqlite)

from app import app
from db import get_db


class Accounts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = app.test_client()

    def post(self, path, data, token=None):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        return self.client.post(path, data=json.dumps(data), headers=headers)

    def get(self, path, token=None):
        headers = {}
        if token:
            headers["Authorization"] = "Bearer " + token
        return self.client.get(path, headers=headers)

    def test_health_and_guest_lock(self):
        self.assertEqual(self.get("/api/health").status_code, 200)
        self.assertEqual(self.get("/api/access?project=traffic-light").status_code, 200)
        self.assertEqual(self.get("/api/access?project=gas-detector").status_code, 402)
        self.assertEqual(self.get("/api/content?path=projects/lessons/gas-detector.js").status_code, 402)

    def test_individual_and_school_flow(self):
        r = self.post("/api/auth/register-individual", {"email": "one@example.com", "password": "password1"})
        self.assertEqual(r.status_code, 200, r.get_json())
        token = r.get_json()["access"]
        self.assertEqual(self.get("/api/access?project=line-follower", token).status_code, 402)

        s = self.post("/api/auth/register-school", {
            "name": "Test School", "address": "1 Road", "email": "school@example.com",
            "phone": "123", "country": "Gambia", "password": "password1",
        })
        self.assertEqual(s.status_code, 200, s.get_json())
        school = s.get_json()
        admin = school["access"]
        self.assertTrue(school["account"]["schoolCode"])
        blocked = self.post("/api/school/students", {"name": "Awa"}, admin)
        self.assertEqual(blocked.status_code, 402)
        get_db().q("UPDATE schools SET paid_until = %s, plan = 'school20', seat_limit = 20 WHERE email = 'school@example.com'", ("2099-01-01T00:00:00+00:00",))
        added = self.post("/api/school/students", {"name": "Awa"}, admin)
        self.assertEqual(added.status_code, 200, added.get_json())
        student = added.get_json()
        bad = self.post("/api/auth/login", {"kind": "student", "schoolCode": school["account"]["schoolCode"], "name": "Awa", "studentId": "WRONG"})
        self.assertEqual(bad.status_code, 401)
        get_db().q("UPDATE schools SET paid_until = %s WHERE email = 'school@example.com'", ("2000-01-01T00:00:00+00:00",))
        unpaid = self.post("/api/auth/login", {"kind": "student", "schoolCode": school["account"]["schoolCode"], "name": "Awa", "studentId": student["student_code"]})
        self.assertEqual(unpaid.status_code, 402)
        get_db().q("UPDATE schools SET paid_until = %s WHERE email = 'school@example.com'", ("2099-01-01T00:00:00+00:00",))

        other = self.post("/api/auth/register-school", {
            "name": "Other", "address": "2 Road", "email": "other@example.com",
            "phone": "9", "country": "Gambia", "password": "password1",
        }).get_json()["access"]
        listed = self.get("/api/school/students", other).get_json()["students"]
        self.assertEqual(listed, [])

        admin_login = self.post("/api/auth/login", {"kind": "admin", "username": "admin", "password": "admin-pass"})
        self.assertEqual(admin_login.status_code, 200)
        overview = self.get("/api/admin/overview", admin_login.get_json()["access"])
        self.assertEqual(overview.status_code, 200)
        self.assertGreaterEqual(len(overview.get_json()["schools"]), 2)

    def test_modem_webhook_once(self):
        db = get_db()
        db.q("INSERT INTO payments (id, payer_role, user_id, plan, provider, currency, amount, status) VALUES ('pay1','individual',NULL,'individual','modem','GMD','350','pending')")
        body = json.dumps({"event": "charge.succeeded", "payload": {"id": "chg1", "amount": 350, "currency": "GMD", "test_mode": True, "metadata": {"payment_id": "pay1"}}}).encode()
        sig = hmac.new(b"whsec", body, hashlib.sha512).hexdigest()
        first = self.client.post("/api/webhooks/modem", data=body, headers={"x-modem-signature": sig, "Content-Type": "application/json"})
        second = self.client.post("/api/webhooks/modem", data=body, headers={"x-modem-signature": sig, "Content-Type": "application/json"})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        row = db.one("SELECT status FROM payments WHERE id = 'pay1'")
        self.assertEqual(row["status"], "paid")
        bad = self.client.post("/api/webhooks/modem", data=body, headers={"x-modem-signature": "nope"})
        self.assertEqual(bad.status_code, 400)


if __name__ == "__main__":
    unittest.main()
