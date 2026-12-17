"""ASGI entry point for ``uvicorn main:app`` and ``uv run main.py``."""

import uvicorn

from app.config import WS_MAX_SIZE, get_port
from app.main import app, create_app

__all__ = ["app", "create_app"]


if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=get_port(), ws_max_size=WS_MAX_SIZE)
