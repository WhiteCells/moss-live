"""Voice catalog and custom voice cloning endpoints."""

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from app.api.auth import require_auth
from app.config import VOICE_SAMPLE_MAX_BYTES
from app.schemas import VoiceInfo, VoiceListResponse
from app.voices import VoiceError, create_voice, list_available_voices

router = APIRouter(
    prefix="/api/voices",
    tags=["voices"],
    dependencies=[Depends(require_auth)],
)


@router.get("", response_model=VoiceListResponse)
async def get_voices() -> VoiceListResponse:
    return await list_available_voices()


@router.post("", response_model=VoiceInfo, status_code=201)
async def upload_voice(
    audio_sample: UploadFile = File(...),
    name: str | None = Form(None),
) -> VoiceInfo:
    contents = await audio_sample.read(VOICE_SAMPLE_MAX_BYTES + 1)
    await audio_sample.close()
    try:
        return await create_voice(
            contents,
            audio_sample.filename,
            audio_sample.content_type,
            name,
        )
    except VoiceError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
