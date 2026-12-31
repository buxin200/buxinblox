import hashlib
import hmac
import json
import urllib.error
import urllib.parse
import urllib.request
from datetime import timedelta

from access import now, parse_time
from config import GMD, LIVE, PLANS, env
from db import get_db
from security import new_id


def modem_secret():
    return env("MODEM_LIVE_SECRET") if LIVE else env("MODEM_TEST_SECRET")


def modem_webhook_secret():
    return env("MODEM_WEBHOOK_SECRET") if LIVE else env("MODEM_TEST_WEBHOOK_SECRET")


def paypal_base():
    return "https://api-m.paypal.com" if LIVE else "https://api-m.sandbox.paypal.com"


def paypal_creds():
    if LIVE:
        return env("PAYPAL_LIVE_CLIENT_ID"), env("PAYPAL_LIVE_SECRET")
    return env("PAYPAL_SANDBOX_CLIENT_ID"), env("PAYPAL_SANDBOX_SECRET")


def http_json(url, data=None, headers=None, method=None):
    body = None if data is None else (data if isinstance(data, bytes) else json.dumps(data).encode())
    req = urllib.request.Request(url, data=body, headers=headers or {}, method=method or ("POST" if body else "GET"))
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            raw = res.read().decode()
            return res.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode()
        try:
            return e.code, json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            return e.code, {"error": raw[:300]}


def price_for(plan, provider):
    if plan not in PLANS:
        return None
    if provider == "paypal":
        return {"amount": PLANS[plan]["usd"], "currency": "USD"}
    gmd = GMD.get(plan) or ""
    if not gmd:
        return None
    return {"amount": gmd, "currency": "GMD"}


def grant(payment):
    db = get_db()
    until_base = now()
    plan = PLANS[payment["plan"]]
    if payment["school_id"]:
        school = db.one("SELECT paid_until FROM schools WHERE id = %s", (payment["school_id"],))
        current = parse_time(school["paid_until"]) if school else None
        if current and current > until_base:
            until_base = current
        until = until_base + timedelta(days=30)
        db.q("UPDATE schools SET plan = %s, seat_limit = %s, paid_until = %s WHERE id = %s",
             (payment["plan"], plan["seats"], until.isoformat(), payment["school_id"]))
    elif payment["user_id"]:
        user = db.one("SELECT paid_until FROM users WHERE id = %s", (payment["user_id"],))
        current = parse_time(user["paid_until"]) if user else None
        if current and current > until_base:
            until_base = current
        until = until_base + timedelta(days=30)
        db.q("UPDATE users SET paid_until = %s WHERE id = %s", (until.isoformat(), payment["user_id"]))
    db.q("UPDATE payments SET status = 'paid', paid_at = %s WHERE id = %s AND status <> 'paid'",
         (now().isoformat(), payment["id"]))


def remember_event(provider, event_id):
    db = get_db()
    if db.one("SELECT id FROM webhook_events WHERE id = %s", (event_id,)):
        return False
    db.q("INSERT INTO webhook_events (id, provider) VALUES (%s, %s)", (event_id, provider))
    return True


def create_modem(payment, return_url, cancel_url):
    secret = modem_secret()
    if not secret:
        raise RuntimeError("Modem Pay keys are not set")
    status, data = http_json(
        "https://api.modempay.com/v1/payments",
        {"data": {
            "amount": float(payment["amount"]),
            "currency": "GMD",
            "title": "BuxinBlox " + payment["plan"],
            "return_url": return_url,
            "cancel_url": cancel_url,
            "metadata": {"payment_id": payment["id"]},
        }},
        {"Authorization": "Bearer " + secret, "Content-Type": "application/json"},
    )
    payload = data.get("data") or data
    if status >= 300 or not payload.get("payment_link"):
        raise RuntimeError("Modem Pay could not start the payment")
    get_db().q("UPDATE payments SET provider_ref = %s, intent_secret = %s WHERE id = %s",
               (payload.get("payment_intent_id") or payload.get("id"), payload.get("intent_secret"), payment["id"]))
    return payload["payment_link"]


def verify_modem(payment):
    secret = modem_secret()
    if not secret or not payment.get("intent_secret"):
        return False
    url = "https://api.modempay.com/v1/payments/verify?intent_secret=" + urllib.parse.quote(payment["intent_secret"])
    status, data = http_json(url, headers={"Authorization": "Bearer " + secret})
    payload = data.get("data") or data
    if status >= 300:
        return False
    amount_ok = str(payload.get("amount")) == str(payment["amount"]) or float(payload.get("amount") or 0) == float(payment["amount"])
    currency_ok = (payload.get("currency") or "GMD") == "GMD"
    paid = payload.get("status") in ("successful", "completed", "success")
    test_ok = LIVE or payload.get("test_mode") in (True, None)
    return bool(paid and amount_ok and currency_ok and test_ok)


def check_modem_signature(raw, signature):
    secret = modem_webhook_secret()
    if not secret or not signature:
        return False
    expect = hmac.new(secret.encode(), raw, hashlib.sha512).hexdigest()
    return hmac.compare_digest(expect, signature)


def paypal_token():
    client, secret = paypal_creds()
    if not client or not secret:
        raise RuntimeError("PayPal keys are not set")
    auth = urllib.parse.quote(client) + ":" + urllib.parse.quote(secret)
    import base64
    basic = base64.b64encode(f"{client}:{secret}".encode()).decode()
    status, data = http_json(
        paypal_base() + "/v1/oauth2/token",
        b"grant_type=client_credentials",
        {"Authorization": "Basic " + basic, "Content-Type": "application/x-www-form-urlencoded"},
    )
    if status >= 300 or not data.get("access_token"):
        raise RuntimeError("PayPal could not sign in")
    return data["access_token"]


def create_paypal(payment, return_url, cancel_url):
    token = paypal_token()
    status, data = http_json(
        paypal_base() + "/v2/checkout/orders",
        {
            "intent": "CAPTURE",
            "purchase_units": [{
                "reference_id": payment["id"],
                "amount": {"currency_code": "USD", "value": payment["amount"]},
                "description": "BuxinBlox " + payment["plan"],
            }],
            "application_context": {"return_url": return_url, "cancel_url": cancel_url, "user_action": "PAY_NOW"},
        },
        {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
    )
    if status >= 300:
        raise RuntimeError("PayPal could not start the payment")
    get_db().q("UPDATE payments SET provider_ref = %s WHERE id = %s", (data.get("id"), payment["id"]))
    approve = next((l["href"] for l in data.get("links", []) if l.get("rel") == "approve"), None)
    if not approve:
        raise RuntimeError("PayPal did not return a payment page")
    return approve


def capture_paypal(payment):
    token = paypal_token()
    status, data = http_json(
        paypal_base() + f"/v2/checkout/orders/{payment['provider_ref']}/capture",
        {},
        {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
    )
    if status >= 300 and data.get("name") != "ORDER_ALREADY_CAPTURED":
        # Already captured orders can be read back.
        status, data = http_json(
            paypal_base() + f"/v2/checkout/orders/{payment['provider_ref']}",
            headers={"Authorization": "Bearer " + token},
        )
    unit = (data.get("purchase_units") or [{}])[0]
    captures = ((unit.get("payments") or {}).get("captures") or [{}])
    capture = captures[0] if captures else {}
    amount = (capture.get("amount") or unit.get("amount") or {})
    ok = data.get("status") == "COMPLETED" and amount.get("currency_code") == "USD" and amount.get("value") == payment["amount"]
    return ok


def verify_paypal_webhook(headers, raw):
    webhook_id = env("PAYPAL_LIVE_WEBHOOK_ID") if LIVE else env("PAYPAL_SANDBOX_WEBHOOK_ID")
    if not webhook_id:
        return False
    token = paypal_token()
    status, data = http_json(
        paypal_base() + "/v1/notifications/verify-webhook-signature",
        {
            "transmission_id": headers.get("Paypal-Transmission-Id") or headers.get("PAYPAL-TRANSMISSION-ID"),
            "transmission_time": headers.get("Paypal-Transmission-Time") or headers.get("PAYPAL-TRANSMISSION-TIME"),
            "cert_url": headers.get("Paypal-Cert-Url") or headers.get("PAYPAL-CERT-URL"),
            "auth_algo": headers.get("Paypal-Auth-Algo") or headers.get("PAYPAL-AUTH-ALGO"),
            "transmission_sig": headers.get("Paypal-Transmission-Sig") or headers.get("PAYPAL-TRANSMISSION-SIG"),
            "webhook_id": webhook_id,
            "webhook_event": json.loads(raw.decode()),
        },
        {"Authorization": "Bearer " + token, "Content-Type": "application/json"},
    )
    return status < 300 and data.get("verification_status") == "SUCCESS"


def new_payment(plan, provider, school_id=None, user_id=None, role="individual"):
    price = price_for(plan, provider)
    if not price:
        return None
    payment = {
        "id": new_id("p"),
        "payer_role": role,
        "school_id": school_id,
        "user_id": user_id,
        "plan": plan,
        "provider": provider,
        "currency": price["currency"],
        "amount": str(price["amount"]),
        "status": "pending",
    }
    get_db().q(
        """INSERT INTO payments (id, payer_role, school_id, user_id, plan, provider, currency, amount, status)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)""",
        (payment["id"], role, school_id, user_id, plan, provider, price["currency"], payment["amount"], "pending"),
    )
    return payment
