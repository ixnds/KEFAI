"""Authenticated encryption helpers for per-user external connector credentials.

Uses Fernet (AES-128-CBC + HMAC-SHA256). Prefers a dedicated `KEFAI_ENCRYPTION_KEY`
environment variable when configured; otherwise derives a deterministic 32-byte key
from Django's `SECRET_KEY` with domain separation so zero plaintext tokens or
passwords ever touch PostgreSQL.
"""

from __future__ import annotations

import base64
import hashlib
import json
from os import environ
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings


def _get_fernet() -> Fernet:
    raw_env = environ.get('KEFAI_ENCRYPTION_KEY', '').strip()
    if raw_env:
        try:
            return Fernet(raw_env.encode('utf-8'))
        except ValueError:
            digest = hashlib.sha256(raw_env.encode('utf-8')).digest()
            return Fernet(base64.urlsafe_b64encode(digest))

    seed = f'kefai-connector-vault-v1:{settings.SECRET_KEY}'.encode('utf-8')
    digest = hashlib.sha256(seed).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_credentials(payload: dict[str, Any]) -> str:
    """Encrypt a credentials dict into an ASCII Fernet token string."""
    serialized = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    return _get_fernet().encrypt(serialized).decode('ascii')


def decrypt_credentials(token: str) -> dict[str, Any]:
    """Decrypt a Fernet token string back into a dict; returns {} on invalid/empty input."""
    if not token:
        return {}
    try:
        raw = _get_fernet().decrypt(token.encode('ascii'))
        data = json.loads(raw.decode('utf-8'))
        return data if isinstance(data, dict) else {}
    except (InvalidToken, ValueError, TypeError, json.JSONDecodeError):
        return {}
