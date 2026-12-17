"""Access-key verification endpoint and FastAPI auth dependency."""

from fastapi import APIRouter, Depends, Header, HTTPException

from app.auth import is_auth_configured, verify_auth_key
from app.schemas import AuthVerifyRequest, AuthVerifyResponse

router = APIRouter(prefix="/api/auth", tags=["auth"])


def require_auth(
    x_auth_key: str | None = Header(default=None, alias="X-Auth-Key"),
) -> None:
    """Protect HTTP endpoints with the shared X-Auth-Key header."""
    if not is_auth_configured():
        raise HTTPException(
            status_code=503,
            detail="服务端未配置 AUTH_KEY，已拒绝访问。",
        )
    if not verify_auth_key(x_auth_key):
        raise HTTPException(
            status_code=401,
            detail="访问密钥无效，请重新输入。",
        )


@router.post("/verify", response_model=AuthVerifyResponse)
async def verify(payload: AuthVerifyRequest) -> AuthVerifyResponse:
    if not is_auth_configured():
        raise HTTPException(
            status_code=503,
            detail="服务端未配置 AUTH_KEY，已拒绝访问。",
        )
    if not verify_auth_key(payload.auth_key):
        raise HTTPException(
            status_code=401,
            detail="访问密钥无效，请重新输入。",
        )
    return AuthVerifyResponse()
