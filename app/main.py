"""FastAPI application factory and default ASGI app."""

from pathlib import Path

from fastapi import FastAPI

from app import __version__
from app.api import auth, health, voices, websocket
from app.api.frontend import install_frontend
from app.config import DIST


def create_app(dist: Path = DIST) -> FastAPI:
    app = FastAPI(
        title="MOSS Live",
        version=__version__,
        description="FastAPI 全双工语音对话服务，同源提供 React 前端与 /ws 语音桥接。",
        docs_url="/api/docs",
        redoc_url=None,
        openapi_url="/api/openapi.json",
    )
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(voices.router)
    app.include_router(websocket.router)
    install_frontend(app, dist)
    return app


app = create_app()
