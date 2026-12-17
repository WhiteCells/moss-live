import {ApiError, detailFromPayload, readJson} from './api';

const AUTH_STORAGE_KEY = 'moss-live-auth-key';

export function loadAuthKey(): string {
  try {
    return window.sessionStorage.getItem(AUTH_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveAuthKey(authKey: string): void {
  try {
    window.sessionStorage.setItem(AUTH_STORAGE_KEY, authKey);
  } catch {
    // Session storage may be unavailable; the in-memory key still works.
  }
}

export function clearAuthKey(): void {
  try {
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}

export async function verifyAuthKey(authKey: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({auth_key: authKey}),
    });
  } catch {
    throw new ApiError('无法连接服务，请检查网络后重试。', 0);
  }
  const payload = await readJson(response);
  if (!response.ok) {
    throw new ApiError(
      detailFromPayload(payload, '访问密钥验证失败，请稍后重试。'),
      response.status,
    );
  }
}
