import datetime
import json
import sqlite3
import urllib.request
from pathlib import Path

base = "http://127.0.0.1:8020"


def post(path, data):
    req = urllib.request.Request(base + path, data=json.dumps(data).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))


try:
    reg = post("/api/auth/register-individual", {"email": "paid@example.com", "password": "password1"})
except Exception:
    reg = post("/api/auth/login", {"kind": "email", "email": "paid@example.com", "password": "password1"})
print("before", reg["account"])
db = Path(__file__).resolve().parents[1] / "data.sqlite"
c = sqlite3.connect(db)
uid = c.execute("select id from users where email=?", ("paid@example.com",)).fetchone()[0]
until = (datetime.datetime.utcnow() + datetime.timedelta(days=30)).isoformat()
c.execute("update users set paid_until=? where id=?", (until, uid))
c.commit()
login = post("/api/auth/login", {"kind": "email", "email": "paid@example.com", "password": "password1"})
print("after", login["account"])
req = urllib.request.Request(base + "/api/content?path=projects/lessons/gas-detector.js", headers={"Authorization": "Bearer " + login["access"]})
body = urllib.request.urlopen(req).read().decode()
print("content", body.splitlines()[0])
Path(r"C:\Users\buxin\AppData\Local\Temp\bb-login.json").write_text(json.dumps({
    "access": login["access"], "refresh": login["refresh"], "account": login["account"]
}), encoding="utf-8")
