import base64
import json
import urllib.request
from urllib.parse import urlparse

from config import env

_jwks = None


def auth_url():
    return env("NEON_AUTH_URL").rstrip("/")


def _jwks_keys():
    global _jwks
    if _jwks is None:
        with urllib.request.urlopen(auth_url() + "/.well-known/jwks.json", timeout=15) as res:
            _jwks = json.loads(res.read().decode())
    return _jwks


def read_neon_token(token):
    if not auth_url() or token.count(".") != 2:
        return None
    try:
        import jwt
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
    except ImportError:
        return None
    try:
        header = jwt.get_unverified_header(token)
        key = next(k for k in _jwks_keys().get("keys", []) if k.get("kid") == header.get("kid"))
        raw = base64.urlsafe_b64decode(key["x"] + "==")
        public = Ed25519PublicKey.from_public_bytes(raw)
        parsed = urlparse(auth_url())
        origin = f"{parsed.scheme}://{parsed.netloc}"
        payload = jwt.decode(token, key=public, algorithms=["EdDSA"], issuer=origin, audience=origin)
    except Exception:
        return None
    if payload.get("role") != "authenticated" or not payload.get("sub"):
        return None
    return payload
