"""Health-check endpoint used by Docker Compose and monitoring."""

from fastapi import APIRouter

from app.config import MODEL, is_configured
from app.schemas import HealthResponse

router = APIRouter(prefix="/api", tags=["system"])


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(model=MODEL, configured=is_configured())
