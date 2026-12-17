export type VoiceId = string;
export type Language = 'auto' | 'zh' | 'en' | 'ja' | 'ko';
export type Preset = 'normal' | 'eager' | 'cautious';

export interface Preferences {
  language: Language;
  preset: Preset;
  instructions: string;
}

export interface CallConfig extends Preferences {
  voice: VoiceId;
  auth_key: string;
}

export const DEFAULT_PREFERENCES: Preferences = {
  language: 'zh',
  preset: 'normal',
  instructions: '',
};

export interface Voice {
  id: string;
  name: string;
  description: string;
  is_builtin: boolean;
  created_at?: number | null;
}

export const FALLBACK_VOICES: ReadonlyArray<Voice> = [
  {
    id: '6c3152b1-1d4f-4e49-ade3-09f447712fec',
    name: '暖暖',
    description: '女声 · 温柔清晰',
    is_builtin: true,
  },
  {
    id: '6cc93520-3207-4f7a-bca9-2d560b9c306b',
    name: '沐沐',
    description: '男声 · 沉稳自然',
    is_builtin: true,
  },
];

export const LANGUAGES: ReadonlyArray<{value: Language; label: string}> = [
  {value: 'zh', label: '中文'},
  {value: 'auto', label: '跟随我的语言'},
  {value: 'en', label: '英语'},
  {value: 'ja', label: '日语'},
  {value: 'ko', label: '韩语'},
];

export const PRESETS: ReadonlyArray<{
  value: Preset;
  label: string;
  description: string;
}> = [
  {value: 'normal', label: '自然接话', description: '自然判断停顿，像日常对话一样接话。'},
  {value: 'eager', label: '积极接话', description: '更早回应，节奏更快，适合轻松闲聊。'},
  {value: 'cautious', label: '谨慎接话', description: '多等一会儿，适合需要完整表达的场景。'},
];

export function findPreset(preset: Preset) {
  return PRESETS.find(item => item.value === preset) ?? PRESETS[0];
}

export interface ResponseRef {
  run_id?: string | number | null;
  turn_id?: string | number | null;
}

export type EventData = ResponseRef & {
  turn?: string | number | null;
  text?: string;
  chunk_id?: string;
  status?: string;
  enabled?: boolean;
  delay?: number;
  usage?: {audio_duration_ms?: number};
  [key: string]: unknown;
};

export interface ServerEvent {
  action: string;
  data?: EventData;
  message?: string;
  delay?: number;
}

export interface ClientEvent {
  action?: string;
  [key: string]: unknown;
}

export const responseKey = ({run_id, turn_id}: ResponseRef): string =>
  JSON.stringify([run_id, turn_id]);
