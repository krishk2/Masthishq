"""
Verify "Sign in with Google" ID tokens (Google Identity Services).

The browser gets a signed ID token (a JWT) from Google and posts it to
/auth/google. We check it here against Google's published signing keys, so
the server never sees a Google password and needs no client secret.
"""
import re
import threading
import time
from dataclasses import dataclass
from typing import Optional

import requests
from jose import jwt, JWTError

GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs"
GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


class GoogleTokenError(Exception):
    pass


@dataclass(frozen=True)
class GoogleIdentity:
    sub: str
    email: str
    name: Optional[str]
    given_name: Optional[str]


_keys_lock = threading.Lock()
_keys: Optional[dict] = None
_keys_expire_at = 0.0


def _google_keys(force: bool = False) -> dict:
    """Google's signing keys, cached for as long as Google's Cache-Control allows."""
    global _keys, _keys_expire_at
    with _keys_lock:
        if not force and _keys and time.time() < _keys_expire_at:
            return _keys
        resp = requests.get(GOOGLE_CERTS_URL, timeout=10)
        resp.raise_for_status()
        max_age = 3600
        match = re.search(r"max-age=(\d+)", resp.headers.get("Cache-Control", ""))
        if match:
            max_age = int(match.group(1))
        _keys = resp.json()
        _keys_expire_at = time.time() + max_age
        return _keys


def _decode(token: str, client_id: str, keys: dict) -> dict:
    return jwt.decode(
        token,
        keys,
        algorithms=["RS256"],
        audience=client_id,
        # at_hash only applies when an access token is issued alongside; GIS sign-in issues none.
        options={"verify_at_hash": False},
    )


def verify_google_id_token(token: str, client_id: str) -> GoogleIdentity:
    if not token or not client_id:
        raise GoogleTokenError("Missing Google credential.")
    try:
        try:
            claims = _decode(token, client_id, _google_keys())
        except JWTError:
            # Google rotates keys; retry once with a fresh set before rejecting.
            claims = _decode(token, client_id, _google_keys(force=True))
    except JWTError as e:
        raise GoogleTokenError(f"Invalid Google sign-in token: {e}") from e
    except requests.RequestException as e:
        raise GoogleTokenError("Could not reach Google to verify the sign-in. Please try again.") from e

    if claims.get("iss") not in GOOGLE_ISSUERS:
        raise GoogleTokenError("Google sign-in token has the wrong issuer.")
    if not claims.get("sub") or not claims.get("email"):
        raise GoogleTokenError("Google sign-in token is missing the account id or email.")
    if claims.get("email_verified") not in (True, "true"):
        raise GoogleTokenError("This Google account's email address is not verified.")

    return GoogleIdentity(
        sub=str(claims["sub"]),
        email=str(claims["email"]).lower(),
        name=claims.get("name"),
        given_name=claims.get("given_name"),
    )
