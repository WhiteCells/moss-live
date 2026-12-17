"""Shared access-key verification for HTTP and WebSocket clients."""

import secrets

from app.config import get_auth_key
from app.errors import AuthError


def is_auth_configured() -> bool:
    return bool(get_auth_key())


def verify_auth_key(provided: str | None) -> bool:
    expected = get_auth_key()
    if not expected or not isinstance(provided, str):
        return False
    candidate = provided.strip()
    if not candidate:
        return False
    return secrets.compare_digest(candidate.encode("utf-8"), expected.encode("utf-8"))


def require_auth_key(provided: str | None) -> None:
    """Raise AuthError unless the server AUTH_KEY is configured and matched."""
    if not is_auth_configured():
        raise AuthError("服务端未配置 AUTH_KEY，已拒绝访问。")
    if not verify_auth_key(provided):
        raise AuthError("访问密钥无效，请重新输入。")
