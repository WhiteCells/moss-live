"""Browser WebSocket endpoint with same-origin guard and error delivery."""

from contextlib import suppress

from fastapi import APIRouter, WebSocket
from starlette.websockets import WebSocketDisconnect

from app.bridge import run_call
from app.errors import AuthError, describe_error

router = APIRouter()


def is_same_origin(browser: WebSocket) -> bool:
    host = browser.headers.get("host")
    return browser.headers.get("origin") in (
        f"http://{host}",
        f"https://{host}",
    )


@router.websocket("/ws")
async def websocket_endpoint(browser: WebSocket) -> None:
    if not is_same_origin(browser):
        await browser.close()
        return
    await browser.accept()
    error = None
    try:
        await run_call(browser)
    except WebSocketDisconnect:
        return
    except AuthError as exc:
        with suppress(WebSocketDisconnect):
            await browser.send_json({"action": "auth_error", "message": str(exc)})
            await browser.close()
        return
    except Exception as exc:
        error = describe_error(exc)
        if error is None:
            raise
    with suppress(WebSocketDisconnect):
        if error:
            await browser.send_json({"action": "error", "message": error})
        await browser.close()
