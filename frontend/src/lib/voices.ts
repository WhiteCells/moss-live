import type {Voice} from './protocol';
import {AUTH_HEADER, ApiError, detailFromPayload, readJson} from './api';

interface VoiceListPayload {
  voices?: Voice[];
  warning?: string | null;
}

export const VOICE_SAMPLE_MAX_BYTES = 10 * 1024 * 1024;
export const VOICE_SAMPLE_EXTENSIONS = ['.wav', '.mp3', '.m4a', '.flac'];
export const VOICE_NAME_MAX_LENGTH = 40;

export async function fetchVoiceCatalog(authKey: string): Promise<Voice[]> {
  let response: Response;
  try {
    response = await fetch('/api/voices', {
      headers: {Accept: 'application/json', [AUTH_HEADER]: authKey},
    });
  } catch {
    throw new ApiError('无法连接音色服务，请稍后重试。', 0);
  }
  const payload = (await readJson(response)) as VoiceListPayload | null;
  if (!response.ok) {
    throw new ApiError(
      detailFromPayload(payload, '音色列表加载失败，请稍后重试。'),
      response.status,
    );
  }
  const voices = Array.isArray(payload?.voices) ? payload.voices : [];
  return voices.filter(
    voice =>
      voice &&
      typeof voice.id === 'string' &&
      voice.id.length > 0 &&
      typeof voice.name === 'string',
  );
}

export async function cloneVoice(
  file: File,
  name: string,
  authKey: string,
): Promise<Voice> {
  const form = new FormData();
  form.append('audio_sample', file, file.name);
  const trimmed = name.trim();
  if (trimmed) form.append('name', trimmed);
  let response: Response;
  try {
    response = await fetch('/api/voices', {
      method: 'POST',
      headers: {[AUTH_HEADER]: authKey},
      body: form,
    });
  } catch {
    throw new ApiError('无法连接音色服务，请检查网络后重试。', 0);
  }
  const payload = await readJson(response);
  if (!response.ok) {
    throw new ApiError(
      detailFromPayload(payload, '克隆音色失败，请稍后重试。'),
      response.status,
    );
  }
  const voice = payload as Partial<Voice> | null;
  if (!voice || typeof voice.id !== 'string' || !voice.id) {
    throw new ApiError('音色服务返回了无法解析的数据。', 502);
  }
  return {
    id: voice.id,
    name: typeof voice.name === 'string' && voice.name ? voice.name : '自定义音色',
    description:
      typeof voice.description === 'string' && voice.description
        ? voice.description
        : '自定义音色',
    is_builtin: Boolean(voice.is_builtin),
    created_at: typeof voice.created_at === 'number' ? voice.created_at : null,
  };
}
