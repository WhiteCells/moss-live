"""Domain exceptions and safe, user-facing error messages."""

from websockets.exceptions import ConnectionClosed, InvalidStatus, WebSocketException


class CallError(Exception):
    """A message that is safe to display in the browser."""


class AuthError(Exception):
    """The browser did not provide a valid access key."""


_HTTP_STATUS_MESSAGES = {
    401: "MOSS 鉴权失败，请检查服务端 API Key。",
    402: "MOSS 账户余额不足，请检查可用额度。",
    403: "无权使用 MOSS-Live，请检查密钥和模型权限。",
    429: "MOSS 暂时限流（429），请结束其他通话或稍后重试。",
}


def describe_error(exc: Exception) -> str | None:
    """Translate an exception raised during a call into browser-safe text.

    Returns ``None`` for unexpected exceptions so the API layer can let them
    propagate instead of masking bugs behind a generic message.
    """
    if isinstance(exc, CallError):
        return str(exc)
    if isinstance(exc, InvalidStatus):
        status = exc.response.status_code
        return _HTTP_STATUS_MESSAGES.get(
            status,
            f"MOSS 连接失败（HTTP {status}），请稍后重试。",
        )
    if isinstance(exc, TimeoutError):
        return "连接 MOSS 超时，请检查网络后重试。"
    if isinstance(exc, ConnectionClosed):
        if exc.rcvd and exc.rcvd.code == 1013:
            return "MOSS 当前繁忙，请稍后重试。"
        return "MOSS 已断开连接，请重新开始对话。"
    if isinstance(exc, (OSError, WebSocketException)):
        return "与 MOSS 的连接中断，请检查网络后重试。"
    if isinstance(exc, (ValueError, KeyError, TypeError)):
        return "通话消息格式异常，请重新连接。"
    return None
