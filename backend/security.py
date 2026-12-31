import hashlib
import hmac
import json
import secrets
import time
from base64 import urlsafe_b64decode, urlsafe_b64encode

from werkzeug.security import check_password_hash, generate_password_hash

from config import TOKEN_SECRET

ACCESS_SECONDS = 2 * 60 * 60
REFRESH_SECONDS = 14 * 24 * 60 * 60


def hash_password(password):
    return generate_password_hash(password)


def check_password(stored, password):
    return bool(stored) and check_password_hash(stored, password)


def new_id(prefix=""):
    return prefix + secrets.token_hex(8)


def school_code():
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


def student_code():
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(8))


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def _sign(raw):
    if not TOKEN_SECRET:
        raise RuntimeError("TOKEN_SECRET is not set")
    return hmac.new(TOKEN_SECRET.encode(), raw, hashlib.sha256).digest()


def make_token(data, seconds):
    body = dict(data)
    body["exp"] = int(time.time()) + seconds
    raw = urlsafe_b64encode(json.dumps(body, separators=(",", ":")).encode()).rstrip(b"=")
    sig = urlsafe_b64encode(_sign(raw)).rstrip(b"=")
    return (raw + b"." + sig).decode()


def read_token(token):
    try:
        raw, sig = token.encode().split(b".", 1)
        expect = urlsafe_b64encode(_sign(raw)).rstrip(b"=")
        if not hmac.compare_digest(sig, expect):
            return None
        pad = b"=" * (-len(raw) % 4)
        data = json.loads(urlsafe_b64decode(raw + pad))
        if int(data.get("exp", 0)) < time.time():
            return None
        return data
    except Exception:
        return None
