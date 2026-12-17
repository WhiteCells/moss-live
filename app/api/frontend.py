"""Serve the production React bundle and SPA fallback routes."""

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.config import DIST

_BUILD_HINT = (
    "<!doctype html><html lang=\"zh-CN\"><meta charset=\"utf-8\">"
    "<title>MOSS Live</title><body style=\"font-family: system-ui; padding: 2rem\">"
    "<h1>MOSS Live</h1><p>前端尚未构建。请在 frontend/ 目录运行 "
    "<code>npm install &amp;&amp; npm run build</code>，或使用 "
    "<code>docker compose up --build</code> 启动。</p></body></html>"
)


def safe_dist_file(base: Path, path: str) -> Path | None:
    """Resolve a request path under the frontend dist directory safely."""
    target = (base / path).resolve()
    if target != base and base not in target.parents:
        return None
    return target if target.is_file() else None


def install_frontend(app: FastAPI, dist: Path = DIST) -> None:
    """Mount built assets and register index/SPA fallback routes."""
    base = dist.resolve()
    assets = base / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    def index_file() -> Path | None:
        return safe_dist_file(base, "index.html")

    async def index():
        file = index_file()
        if file:
            return FileResponse(file)
        return HTMLResponse(_BUILD_HINT)

    async def frontend_asset(path: str):
        if path.startswith("api/") or path == "ws":
            raise HTTPException(status_code=404, detail="Not Found")
        candidate = safe_dist_file(base, path)
        if candidate:
            return FileResponse(candidate)
        file = index_file()
        if file:
            return FileResponse(file)
        raise HTTPException(status_code=404, detail="前端尚未构建。")

    app.add_api_route("/", index, methods=["GET"], include_in_schema=False)
    app.add_api_route(
        "/{path:path}",
        frontend_asset,
        methods=["GET"],
        include_in_schema=False,
    )
